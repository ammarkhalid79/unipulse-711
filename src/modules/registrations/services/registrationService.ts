import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  Timestamp,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../../../shared/firebase';
import { formatKarachiDateTime } from '../../../shared/utils';
import type {
  EventDocument,
  PaymentStatus,
  RegistrationDocument,
  SocietyDocument,
  TeamMemberInfo,
  UserDocument,
  VenueDocument,
  WaitlistEntryDocument,
} from '../../../shared/types';
import { createUserNotification } from '../../notifications';
import type {
  EligibilityCheckResult,
  MyRegistrationItem,
  OverlappingEventConflict,
  RegisterForEventInput,
} from '../types';

const EVENTS_COLLECTION = 'events';
const REGISTRATIONS_SUBCOLLECTION = 'registrations';
const WAITLIST_SUBCOLLECTION = 'waitlist';
const VENUES_COLLECTION = 'venues';
const SOCIETIES_COLLECTION = 'societies';
const AUDIT_LOGS_COLLECTION = 'auditLogs';

function generateTicketToken(eventId: string, uid: string): string {
  const cleanEvt = eventId.replace(/[^a-zA-Z0-9]/g, '').slice(0, 6).toUpperCase() || 'EVT';
  const cleanUid = uid.replace(/[^a-zA-Z0-9]/g, '').slice(0, 6).toUpperCase() || 'USR';
  const bytes = new Uint8Array(6);
  if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
    window.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  const randHex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
  return `TKT-${cleanEvt}-${cleanUid}-${randHex}`;
}

async function logRegistrationAudit(
  actorUid: string,
  action: string,
  target: string
): Promise<void> {
  try {
    await addDoc(collection(db, AUDIT_LOGS_COLLECTION), {
      actorUid,
      action: action.slice(0, 100),
      target: target.slice(0, 200),
      timestamp: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Audit log write skipped:', err);
  }
}

export function getEffectiveDeadlines(event: EventDocument): {
  registrationDeadlineMs: number;
  cancellationDeadlineMs: number;
} {
  const startMs = event.startTime?.toMillis?.() ?? 0;
  const registrationDeadlineMs = event.registrationDeadline?.toMillis?.() ?? startMs;
  const cancellationDeadlineMs = event.cancellationDeadline?.toMillis?.() ?? startMs;
  return { registrationDeadlineMs, cancellationDeadlineMs };
}

/**
 * Evaluates academic, custom, and deadline eligibility for a user and event.
 */
export function evaluateEventEligibility(
  user: UserDocument,
  event: EventDocument,
  nowMs: number = Date.now()
): EligibilityCheckResult {
  const reasons: string[] = [];

  if (
    event.eligibility.departments.length > 0 &&
    !event.eligibility.departments.includes(user.department)
  ) {
    reasons.push(
      `Open only to: ${event.eligibility.departments.join(', ')} (your department: ${user.department}).`
    );
  }

  if (
    event.eligibility.semesters.length > 0 &&
    user.semester > 0 &&
    !event.eligibility.semesters.includes(user.semester)
  ) {
    reasons.push(
      `Restricted to Semesters ${event.eligibility.semesters.join(', ')} (your semester: ${user.semester}).`
    );
  }

  const { registrationDeadlineMs, cancellationDeadlineMs } = getEffectiveDeadlines(event);

  let registrationOpen = true;
  let registrationClosedReason: string | null = null;

  if (event.status !== 'published') {
    registrationOpen = false;
    registrationClosedReason =
      event.status === 'ongoing'
        ? 'This event is already underway and registration is closed.'
        : `Registration is closed because event status is "${event.status}".`;
  } else if (nowMs > registrationDeadlineMs) {
    registrationOpen = false;
    registrationClosedReason = 'The registration deadline for this event has passed.';
  }

  return {
    eligible: reasons.length === 0,
    reasons,
    requiresCustomConfirmation: Boolean(event.customEligibilityNote?.trim()),
    registrationOpen,
    registrationClosedReason,
    cancellationAllowed: nowMs <= cancellationDeadlineMs,
    registrationDeadlineMs,
    cancellationDeadlineMs,
  };
}

function eventsOverlap(a: EventDocument, b: EventDocument): boolean {
  const aStart = a.startTime?.toMillis?.() ?? 0;
  const aEnd = a.endTime?.toMillis?.() ?? 0;
  const bStart = b.startTime?.toMillis?.() ?? 0;
  const bEnd = b.endTime?.toMillis?.() ?? 0;
  return aStart < bEnd && aEnd > bStart;
}

/**
 * Checks whether the user has other active (confirmed/waitlisted) registrations overlapping targetEvent.
 */
export async function findOverlappingRegistrations(
  uid: string,
  targetEvent: EventDocument
): Promise<OverlappingEventConflict[]> {
  try {
    const eventsSnap = await getDocs(
      query(
        collection(db, EVENTS_COLLECTION),
        where('status', 'in', ['published', 'ongoing'])
      )
    );

    const candidateEvents = eventsSnap.docs
      .map((d) => ({
        ...(d.data() as Omit<EventDocument, 'id'>),
        id: d.id,
      }))
      .filter((otherEvent) => otherEvent.id !== targetEvent.id && eventsOverlap(targetEvent, otherEvent));

    if (candidateEvents.length === 0) return [];

    const regSnaps = await Promise.all(
      candidateEvents.map((ev) =>
        getDoc(doc(db, EVENTS_COLLECTION, ev.id, REGISTRATIONS_SUBCOLLECTION, uid)).catch(() => null)
      )
    );

    const conflicts: OverlappingEventConflict[] = [];
    regSnaps.forEach((regSnap, idx) => {
      if (!regSnap || !regSnap.exists()) return;
      const reg = regSnap.data() as RegistrationDocument;
      if (reg.status === 'cancelled') return;
      const otherEvent = candidateEvents[idx];
      conflicts.push({
        eventId: otherEvent.id,
        title: otherEvent.title,
        startTime: otherEvent.startTime,
        endTime: otherEvent.endTime,
        registrationStatus: reg.status,
      });
    });

    return conflicts;
  } catch (error) {
    // Non-blocking warning check
    console.warn('Overlap check skipped:', error);
    return [];
  }
}

/**
 * Subscribes to the signed-in user's registration record for a single event.
 */
export function subscribeToMyEventRegistration(
  eventId: string,
  uid: string,
  onData: (registration: RegistrationDocument | null) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = `${EVENTS_COLLECTION}/${eventId}/${REGISTRATIONS_SUBCOLLECTION}/${uid}`;
  return onSnapshot(
    doc(db, EVENTS_COLLECTION, eventId, REGISTRATIONS_SUBCOLLECTION, uid),
    (snapshot) => {
      if (!snapshot.exists()) {
        onData(null);
        return;
      }
      onData(snapshot.data() as RegistrationDocument);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error('Failed to load registration status.'));
      }
    }
  );
}

/**
 * Subscribes to the FIFO waitlist queue for an event.
 */
export function subscribeToWaitlistQueue(
  eventId: string,
  onData: (entries: WaitlistEntryDocument[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = `${EVENTS_COLLECTION}/${eventId}/${WAITLIST_SUBCOLLECTION}`;
  const q = query(
    collection(db, EVENTS_COLLECTION, eventId, WAITLIST_SUBCOLLECTION),
    orderBy('createdAt', 'asc')
  );
  return onSnapshot(
    q,
    (snapshot) => {
      onData(snapshot.docs.map((d) => d.data() as WaitlistEntryDocument));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error('Failed to load waitlist queue.'));
      }
    }
  );
}

/**
 * Subscribes to all registrations for an event (Organizer / Advisor / Admin roster).
 */
export function subscribeToEventRegistrations(
  eventId: string,
  onData: (registrations: RegistrationDocument[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = `${EVENTS_COLLECTION}/${eventId}/${REGISTRATIONS_SUBCOLLECTION}`;
  return onSnapshot(
    collection(db, EVENTS_COLLECTION, eventId, REGISTRATIONS_SUBCOLLECTION),
    (snapshot) => {
      const list = snapshot.docs
        .map((d) => d.data() as RegistrationDocument)
        .sort((a, b) => {
          const order = { confirmed: 0, waitlisted: 1, cancelled: 2 };
          if (order[a.status] !== order[b.status]) {
            return order[a.status] - order[b.status];
          }
          return (a.createdAt?.toMillis?.() ?? 0) - (b.createdAt?.toMillis?.() ?? 0);
        });
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error('Failed to load event registrants.'));
      }
    }
  );
}

/**
 * Validates team/individual payload and executes an atomic Firestore transaction
 * for capacity-controlled registration (confirmed vs waitlisted).
 */
export async function registerForEvent(
  actor: UserDocument,
  event: EventDocument,
  input: RegisterForEventInput
): Promise<{ status: 'confirmed' | 'waitlisted'; ticketToken: string }> {
  const eligibility = evaluateEventEligibility(actor, event);
  if (!eligibility.eligible) {
    throw new Error(eligibility.reasons[0] || 'You are not eligible for this event.');
  }
  if (!eligibility.registrationOpen) {
    throw new Error(eligibility.registrationClosedReason || 'Registration is closed.');
  }
  if (eligibility.requiresCustomConfirmation && !input.eligibilityConfirmed) {
    throw new Error('Please confirm that you meet the custom eligibility requirement.');
  }

  const allowedMode = event.registrationMode ?? 'both';
  if (allowedMode !== 'both' && input.registrationType !== allowedMode) {
    throw new Error(`This event accepts ${allowedMode} registrations only.`);
  }

  let sanitizedTeamName: string | undefined;
  let sanitizedMembers: TeamMemberInfo[] = [];

  if (input.registrationType === 'team') {
    const cleanName = (input.teamName ?? '').trim().slice(0, 100);
    if (cleanName.length < 2) {
      throw new Error('Please provide a team name (at least 2 characters).');
    }
    sanitizedTeamName = cleanName;

    const minSize = event.minTeamSize ?? 2;
    const maxSize = event.maxTeamSize ?? 4;
    const rawMembers = input.teamMembers ?? [];
    const totalSize = 1 + rawMembers.length;

    if (totalSize < minSize || totalSize > maxSize) {
      throw new Error(
        `Team size (including you as leader) must be between ${minSize} and ${maxSize} members.`
      );
    }

    const seenEmails = new Set<string>([actor.email.toLowerCase()]);
    sanitizedMembers = rawMembers.map((m, idx) => {
      const mName = m.name.trim().slice(0, 100);
      const mEmail = m.email.trim().toLowerCase().slice(0, 160);
      const mDept = m.department?.trim().slice(0, 100) ?? '';
      if (mName.length < 2) {
        throw new Error(`Teammate #${idx + 1} name must be at least 2 characters.`);
      }
      if (!mEmail.includes('@') || mEmail.length < 5) {
        throw new Error(`Teammate #${idx + 1} email address is invalid.`);
      }
      if (seenEmails.has(mEmail)) {
        throw new Error(`Duplicate email "${mEmail}" detected in team roster.`);
      }
      seenEmails.add(mEmail);
      return mDept ? { name: mName, email: mEmail, department: mDept } : { name: mName, email: mEmail };
    });
  }

  const eventRef = doc(db, EVENTS_COLLECTION, event.id);
  const regRef = doc(db, EVENTS_COLLECTION, event.id, REGISTRATIONS_SUBCOLLECTION, actor.uid);
  const waitlistRef = doc(db, EVENTS_COLLECTION, event.id, WAITLIST_SUBCOLLECTION, actor.uid);
  const ticketToken = generateTicketToken(event.id, actor.uid);
  const regPath = `${EVENTS_COLLECTION}/${event.id}/${REGISTRATIONS_SUBCOLLECTION}/${actor.uid}`;

  try {
    const result = await runTransaction(db, async (tx) => {
      const [eventSnap, regSnap] = await Promise.all([tx.get(eventRef), tx.get(regRef)]);
      if (!eventSnap.exists()) {
        throw new Error('This event no longer exists.');
      }

      const latestEvent = {
        ...(eventSnap.data() as Omit<EventDocument, 'id'>),
        id: eventSnap.id,
      };
      const latestCheck = evaluateEventEligibility(actor, latestEvent);
      if (!latestCheck.registrationOpen) {
        throw new Error(latestCheck.registrationClosedReason || 'Registration is closed.');
      }

      if (regSnap.exists()) {
        const existingReg = regSnap.data() as RegistrationDocument;
        if (existingReg.status !== 'cancelled') {
          throw new Error(`You already have an active (${existingReg.status}) registration.`);
        }
      }

      const isFull = latestEvent.registeredCount >= latestEvent.capacity;
      const nextStatus: 'confirmed' | 'waitlisted' = isFull ? 'waitlisted' : 'confirmed';
      const paymentStatus: PaymentStatus = latestEvent.fee > 0 ? 'pending' : 'free';

      const baseFields: Record<string, unknown> = {
        uid: actor.uid,
        eventId: latestEvent.id,
        societyId: latestEvent.societyId,
        attendeeName: actor.name.trim().slice(0, 100),
        attendeeEmail: actor.email.trim().slice(0, 160),
        attendeeDepartment: actor.department.trim().slice(0, 100),
        attendeeSemester: actor.semester,
        registrationType: input.registrationType,
        teamMembers: sanitizedMembers,
        eligibilityConfirmed: Boolean(input.eligibilityConfirmed),
        status: nextStatus,
        ticketToken,
        checkedIn: false,
        paymentStatus,
        cancelledAt: null,
        promotedAt: null,
        updatedAt: serverTimestamp(),
      };

      if (sanitizedTeamName) {
        baseFields.teamName = sanitizedTeamName;
      }

      if (regSnap.exists()) {
        tx.update(regRef, baseFields);
      } else {
        tx.set(regRef, {
          ...baseFields,
          createdAt: serverTimestamp(),
        });
      }

      if (nextStatus === 'confirmed') {
        tx.update(eventRef, {
          registeredCount: latestEvent.registeredCount + 1,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(waitlistRef, {
          uid: actor.uid,
          createdAt: serverTimestamp(),
        });
      }

      return { status: nextStatus, ticketToken };
    });

    await logRegistrationAudit(
      actor.uid,
      result.status === 'confirmed' ? 'REGISTER_CONFIRMED' : 'REGISTER_WAITLISTED',
      regPath
    );
    await createUserNotification({
      uid: actor.uid,
      title:
        result.status === 'confirmed'
          ? `Registration Confirmed: ${event.title}`
          : `Added to Waitlist: ${event.title}`,
      message:
        result.status === 'confirmed'
          ? `Your seat for "${event.title}" is confirmed. Ticket token: ${result.ticketToken}.`
          : `You have been added to the waitlist for "${event.title}". We will notify you automatically if a spot opens.`,
      type: result.status === 'confirmed' ? 'registration' : 'waitlist',
      eventId: event.id,
      link:
        result.status === 'confirmed' ? `/events/${event.id}/ticket` : `/events/${event.id}`,
    });

    return result;
  } catch (error) {
    if (error instanceof Error && !error.message.includes('Missing or insufficient permissions')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, regPath);
  }
}

/**
 * Cancels the current user's registration before the cancellation deadline
 * and atomically promotes the oldest waitlisted user if a confirmed spot opens.
 */
export async function cancelRegistration(
  actor: UserDocument,
  event: EventDocument
): Promise<{ promotedUid: string | null }> {
  const { cancellationDeadlineMs } = getEffectiveDeadlines(event);
  if (Date.now() > cancellationDeadlineMs) {
    throw new Error('The cancellation deadline for this event has passed.');
  }

  const eventRef = doc(db, EVENTS_COLLECTION, event.id);
  const myRegRef = doc(db, EVENTS_COLLECTION, event.id, REGISTRATIONS_SUBCOLLECTION, actor.uid);
  const myWaitlistRef = doc(db, EVENTS_COLLECTION, event.id, WAITLIST_SUBCOLLECTION, actor.uid);
  const regPath = `${EVENTS_COLLECTION}/${event.id}/${REGISTRATIONS_SUBCOLLECTION}/${actor.uid}`;

  // Pre-query oldest waitlist entries outside transaction (Firestore client transactions require doc refs)
  let waitlistCandidates: WaitlistEntryDocument[] = [];
  try {
    const wlSnap = await getDocs(
      query(
        collection(db, EVENTS_COLLECTION, event.id, WAITLIST_SUBCOLLECTION),
        orderBy('createdAt', 'asc'),
        limit(5)
      )
    );
    waitlistCandidates = wlSnap.docs
      .map((d) => d.data() as WaitlistEntryDocument)
      .filter((w) => w.uid !== actor.uid);
  } catch {
    waitlistCandidates = [];
  }

  try {
    const outcome = await runTransaction(db, async (tx) => {
      const eventSnap = await tx.get(eventRef);
      const myRegSnap = await tx.get(myRegRef);

      if (!eventSnap.exists()) {
        throw new Error('Event no longer exists.');
      }
      if (!myRegSnap.exists()) {
        throw new Error('No registration record found for your account.');
      }

      const latestEvent = {
        ...(eventSnap.data() as Omit<EventDocument, 'id'>),
        id: eventSnap.id,
      };
      const myReg = myRegSnap.data() as RegistrationDocument;

      if (myReg.checkedIn) {
        throw new Error('Cannot cancel after checking in at the event.');
      }
      if (myReg.status === 'cancelled') {
        throw new Error('Your registration is already cancelled.');
      }

      const latestDeadlines = getEffectiveDeadlines(latestEvent);
      if (Date.now() > latestDeadlines.cancellationDeadlineMs) {
        throw new Error('The cancellation deadline has passed.');
      }

      if (myReg.status === 'waitlisted') {
        const wlCheck = await tx.get(myWaitlistRef);
        tx.update(myRegRef, {
          status: 'cancelled',
          cancelledAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        if (wlCheck.exists()) {
          tx.delete(myWaitlistRef);
        }
        return { promotedUid: null };
      }

      // myReg.status === 'confirmed' -> check candidates BEFORE any writes
      let chosenCandidateUid: string | null = null;
      for (const candidate of waitlistCandidates) {
        const wlRef = doc(db, EVENTS_COLLECTION, event.id, WAITLIST_SUBCOLLECTION, candidate.uid);
        const candRegRef = doc(
          db,
          EVENTS_COLLECTION,
          event.id,
          REGISTRATIONS_SUBCOLLECTION,
          candidate.uid
        );
        const [wlSnap, candRegSnap] = await Promise.all([tx.get(wlRef), tx.get(candRegRef)]);
        if (wlSnap.exists() && candRegSnap.exists()) {
          const candReg = candRegSnap.data() as RegistrationDocument;
          if (candReg.status === 'waitlisted') {
            chosenCandidateUid = candidate.uid;
            break;
          }
        }
      }

      tx.update(myRegRef, {
        status: 'cancelled',
        cancelledAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (chosenCandidateUid) {
        const promotedRegRef = doc(
          db,
          EVENTS_COLLECTION,
          event.id,
          REGISTRATIONS_SUBCOLLECTION,
          chosenCandidateUid
        );
        const promotedWaitlistRef = doc(
          db,
          EVENTS_COLLECTION,
          event.id,
          WAITLIST_SUBCOLLECTION,
          chosenCandidateUid
        );
        tx.update(promotedRegRef, {
          status: 'confirmed',
          promotedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        tx.delete(promotedWaitlistRef);
        tx.update(eventRef, {
          updatedAt: serverTimestamp(),
        });
        return { promotedUid: chosenCandidateUid };
      }

      tx.update(eventRef, {
        registeredCount: Math.max(0, latestEvent.registeredCount - 1),
        updatedAt: serverTimestamp(),
      });
      return { promotedUid: null };
    });

    await logRegistrationAudit(actor.uid, 'CANCEL_REGISTRATION', regPath);
    if (outcome.promotedUid) {
      await logRegistrationAudit(
        actor.uid,
        'AUTO_PROMOTE_WAITLIST',
        `${EVENTS_COLLECTION}/${event.id}/${REGISTRATIONS_SUBCOLLECTION}/${outcome.promotedUid}`
      );
      await createUserNotification({
        uid: outcome.promotedUid,
        title: `Waitlist Spot Confirmed: ${event.title}`,
        message: `A confirmed seat opened up for "${event.title}" and your waitlist registration has been automatically promoted! Your QR ticket is now active.`,
        type: 'waitlist',
        eventId: event.id,
        link: `/events/${event.id}/ticket`,
      });
    }
    await createUserNotification({
      uid: actor.uid,
      title: `Registration Cancelled: ${event.title}`,
      message: `Your registration for "${event.title}" has been cancelled.`,
      type: 'cancellation',
      eventId: event.id,
      link: `/events/${event.id}`,
    });

    return outcome;
  } catch (error) {
    if (error instanceof Error && !error.message.includes('Missing or insufficient permissions')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, regPath);
  }
}

/**
 * Organizer / Advisor / Admin manual promotion of a waitlisted registration when capacity permits.
 */
export async function promoteWaitlistedAttendee(
  actor: UserDocument,
  eventId: string,
  targetUid: string
): Promise<void> {
  const eventRef = doc(db, EVENTS_COLLECTION, eventId);
  const regRef = doc(db, EVENTS_COLLECTION, eventId, REGISTRATIONS_SUBCOLLECTION, targetUid);
  const wlRef = doc(db, EVENTS_COLLECTION, eventId, WAITLIST_SUBCOLLECTION, targetUid);
  const regPath = `${EVENTS_COLLECTION}/${eventId}/${REGISTRATIONS_SUBCOLLECTION}/${targetUid}`;

  let eventTitle = eventId;

  try {
    await runTransaction(db, async (tx) => {
      const [eventSnap, regSnap, wlSnap] = await Promise.all([
        tx.get(eventRef),
        tx.get(regRef),
        tx.get(wlRef),
      ]);

      if (!eventSnap.exists()) throw new Error('Event does not exist.');
      if (!regSnap.exists()) throw new Error('Registration record not found.');

      const latestEvent = eventSnap.data() as EventDocument;
      const latestReg = regSnap.data() as RegistrationDocument;
      eventTitle = latestEvent.title;

      if (latestReg.status !== 'waitlisted') {
        throw new Error('Only waitlisted attendees can be promoted.');
      }
      if (latestEvent.registeredCount >= latestEvent.capacity) {
        throw new Error('Event is already at maximum capacity.');
      }

      tx.update(regRef, {
        status: 'confirmed',
        promotedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      tx.update(eventRef, {
        registeredCount: latestEvent.registeredCount + 1,
        updatedAt: serverTimestamp(),
      });
      if (wlSnap.exists()) {
        tx.delete(wlRef);
      }
    });

    await logRegistrationAudit(actor.uid, 'MANUAL_PROMOTE_WAITLIST', regPath);
    await createUserNotification({
      uid: targetUid,
      title: `Waitlist Spot Confirmed: ${eventTitle}`,
      message: `Good news! Your waitlist spot for "${eventTitle}" has been confirmed by the organizer. Your QR ticket is ready.`,
      type: 'waitlist',
      eventId,
      link: `/events/${eventId}/ticket`,
      senderUid: actor.uid,
      senderName: actor.name,
    });
  } catch (error) {
    if (error instanceof Error && !error.message.includes('Missing or insufficient permissions')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, regPath);
  }
}

/**
 * Organizer / Advisor / Admin payment status update (pending -> paid / refunded).
 */
export async function updateRegistrationPaymentStatus(
  actor: UserDocument,
  eventId: string,
  targetUid: string,
  paymentStatus: PaymentStatus
): Promise<void> {
  const regPath = `${EVENTS_COLLECTION}/${eventId}/${REGISTRATIONS_SUBCOLLECTION}/${targetUid}`;
  try {
    await updateDoc(doc(db, EVENTS_COLLECTION, eventId, REGISTRATIONS_SUBCOLLECTION, targetUid), {
      paymentStatus,
      updatedAt: serverTimestamp(),
    });
    await logRegistrationAudit(actor.uid, `UPDATE_PAYMENT_${paymentStatus.toUpperCase()}`, regPath);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, regPath);
  }
}

/**
 * Loads the student's "My Events" dashboard items across all events,
 * enriched with venue/society names, waitlist queue positions, and schedule overlaps.
 */
export async function listMyRegistrations(uid: string): Promise<MyRegistrationItem[]> {
  try {
    const [publicEventsSnap, ownEventsSnap, venuesSnap, societiesSnap] = await Promise.all([
      getDocs(
        query(
          collection(db, EVENTS_COLLECTION),
          where('status', 'in', ['published', 'ongoing', 'completed'])
        )
      ),
      getDocs(query(collection(db, EVENTS_COLLECTION), where('createdBy', '==', uid))),
      getDocs(collection(db, VENUES_COLLECTION)),
      getDocs(collection(db, SOCIETIES_COLLECTION)),
    ]);

    const venueMap = new Map<string, string>();
    venuesSnap.docs.forEach((d) => {
      venueMap.set(d.id, (d.data() as VenueDocument).name);
    });

    const societyMap = new Map<string, string>();
    societiesSnap.docs.forEach((d) => {
      societyMap.set(d.id, (d.data() as SocietyDocument).name);
    });

    const eventMap = new Map<string, EventDocument>();
    [...publicEventsSnap.docs, ...ownEventsSnap.docs].forEach((d) => {
      eventMap.set(d.id, { ...(d.data() as Omit<EventDocument, 'id'>), id: d.id });
    });

    const candidateEvents = Array.from(eventMap.values());
    const regSnaps = await Promise.all(
      candidateEvents.map((ev) =>
        getDoc(doc(db, EVENTS_COLLECTION, ev.id, REGISTRATIONS_SUBCOLLECTION, uid)).catch(() => null)
      )
    );

    const matchedPairs: Array<{ event: EventDocument; registration: RegistrationDocument }> = [];
    regSnaps.forEach((regSnap, idx) => {
      if (!regSnap || !regSnap.exists()) return;
      matchedPairs.push({
        event: candidateEvents[idx],
        registration: regSnap.data() as RegistrationDocument,
      });
    });

    matchedPairs.sort(
      (a, b) =>
        (b.registration.createdAt?.toMillis?.() ?? 0) -
        (a.registration.createdAt?.toMillis?.() ?? 0)
    );

    const rawItems: Array<{
      eventId: string;
      event: EventDocument;
      registration: RegistrationDocument;
      waitlistPosition: number | null;
    }> = [];

    for (const { event, registration } of matchedPairs) {
      let waitlistPosition: number | null = null;
      if (registration.status === 'waitlisted') {
        try {
          const wlSnap = await getDocs(
            query(
              collection(db, EVENTS_COLLECTION, event.id, WAITLIST_SUBCOLLECTION),
              orderBy('createdAt', 'asc')
            )
          );
          const idx = wlSnap.docs.findIndex((d) => d.id === uid);
          waitlistPosition = idx >= 0 ? idx + 1 : null;
        } catch {
          waitlistPosition = null;
        }
      }

      rawItems.push({ eventId: event.id, event, registration, waitlistPosition });
    }

    // Compute overlapping active registrations
    const activeItems = rawItems.filter(
      (item) =>
        item.registration.status !== 'cancelled' &&
        item.event.status !== 'cancelled' &&
        item.event.status !== 'completed'
    );

    return rawItems.map((item) => {
      const overlappingWith: OverlappingEventConflict[] =
        item.registration.status === 'cancelled' ||
        item.event.status === 'cancelled' ||
        item.event.status === 'completed'
          ? []
          : activeItems
              .filter(
                (other) =>
                  other.eventId !== item.eventId && eventsOverlap(item.event, other.event)
              )
              .map((other) => ({
                eventId: other.eventId,
                title: other.event.title,
                startTime: other.event.startTime,
                endTime: other.event.endTime,
                registrationStatus: other.registration.status,
              }));

      return {
        eventId: item.eventId,
        event: item.event,
        registration: item.registration,
        venueName: venueMap.get(item.event.venueId) ?? item.event.venueId,
        societyName: societyMap.get(item.event.societyId) ?? item.event.societyId,
        waitlistPosition: item.waitlistPosition,
        overlappingWith,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, EVENTS_COLLECTION);
  }
}

/**
 * Subscribes to a single event document for the Organizer Registrants view.
 */
export function subscribeToEventSummary(
  eventId: string,
  onData: (event: EventDocument | null) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = `${EVENTS_COLLECTION}/${eventId}`;
  return onSnapshot(
    doc(db, EVENTS_COLLECTION, eventId),
    (snapshot) => {
      if (!snapshot.exists()) {
        onData(null);
        return;
      }
      onData({ ...(snapshot.data() as Omit<EventDocument, 'id'>), id: snapshot.id });
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error('Failed to load event details.'));
      }
    }
  );
}

/**
 * Lists events managed by an organizer, advisor, or admin for quick roster navigation.
 */
export async function listManagedEventsForRoster(user: UserDocument): Promise<EventDocument[]> {
  try {
    if (user.role === 'admin' || user.role === 'advisor') {
      const snap = await getDocs(collection(db, EVENTS_COLLECTION));
      return snap.docs
        .map((d) => ({ ...(d.data() as Omit<EventDocument, 'id'>), id: d.id }))
        .filter((e) => e.status === 'published' || e.status === 'ongoing' || e.status === 'completed')
        .sort((a, b) => (b.startTime?.toMillis?.() ?? 0) - (a.startTime?.toMillis?.() ?? 0));
    }

    if (user.role === 'organizer') {
      const queries = [
        getDocs(query(collection(db, EVENTS_COLLECTION), where('createdBy', '==', user.uid))),
      ];
      if (user.societyIds.length > 0) {
        queries.push(
          getDocs(
            query(
              collection(db, EVENTS_COLLECTION),
              where('societyId', 'in', user.societyIds.slice(0, 10))
            )
          )
        );
      }
      const snaps = await Promise.all(queries);
      const map = new Map<string, EventDocument>();
      snaps.forEach((s) =>
        s.docs.forEach((d) => {
          const ev = { ...(d.data() as Omit<EventDocument, 'id'>), id: d.id };
          if (ev.status === 'published' || ev.status === 'ongoing' || ev.status === 'completed') {
            map.set(d.id, ev);
          }
        })
      );
      return Array.from(map.values()).sort(
        (a, b) => (b.startTime?.toMillis?.() ?? 0) - (a.startTime?.toMillis?.() ?? 0)
      );
    }

    return [];
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, EVENTS_COLLECTION);
  }
}

function escapeCsvCell(value: unknown): string {
  const raw = String(value ?? '');
  // Neutralize spreadsheet formula triggers while preserving normal text
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

/**
 * Downloads an RFC-4180 CSV export of event registrants (Excel-safe UTF-8 BOM).
 */
export function exportRegistrationsCsv(
  eventTitle: string,
  registrations: RegistrationDocument[]
): void {
  const headers = [
    'UID',
    'Attendee Name',
    'Email',
    'Department',
    'Semester',
    'Registration Type',
    'Team Name',
    'Team Members',
    'Status',
    'Payment Status',
    'Checked In',
    'Ticket Token',
    'Registered At (PKT)',
  ];

  const rows = registrations.map((r) => {
    const membersSummary = (r.teamMembers ?? [])
      .map((m) => `${m.name} (${m.email}${m.department ? `, ${m.department}` : ''})`)
      .join('; ');
    return [
      r.uid,
      r.attendeeName ?? 'Campus User',
      r.attendeeEmail ?? '',
      r.attendeeDepartment ?? '',
      r.attendeeSemester ?? '',
      r.registrationType ?? 'individual',
      r.teamName ?? '',
      membersSummary,
      r.status,
      r.paymentStatus,
      r.checkedIn ? 'Yes' : 'No',
      r.ticketToken,
      r.createdAt ? formatKarachiDateTime(r.createdAt) : '',
    ]
      .map(escapeCsvCell)
      .join(',');
  });

  const csvContent = `\uFEFF${[headers.map(escapeCsvCell).join(','), ...rows].join('\n')}`;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const slug = eventTitle
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);

  const link = document.createElement('a');
  link.href = url;
  link.download = `${slug || 'event'}-registrants.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
