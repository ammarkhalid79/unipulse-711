import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { db, storage, OperationType, handleFirestoreError } from '../../../shared/firebase';
import { formatKarachiDateTime, karachiInputToUtcDate } from '../../../shared/utils';
import type {
  EventDocument,
  EventStatus,
  SocietyDocument,
  UserDocument,
  VenueDocument,
} from '../../../shared/types';
import {
  checkVenueAvailability,
  commitVenueSlotsInTransaction,
  getSlotIdsForEvent,
  prepareVenueSlotsInTransaction,
  releaseVenueSlotsForEvent,
  VenueSlotConflictError,
} from '../../venues';
import { createUserNotification, notifyEventParticipants } from '../../notifications';
import {
  canTransitionEventStatus,
  type EventFormInput,
  type RescheduleEventInput,
} from '../types';

const EVENTS_COLLECTION = 'events';
const VENUES_COLLECTION = 'venues';
const SOCIETIES_COLLECTION = 'societies';
const AUDIT_LOGS_COLLECTION = 'auditLogs';

const ALLOWED_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'];
const MAX_POSTER_BYTES = 5 * 1024 * 1024;

function sortEventsByStartDesc(events: EventDocument[]): EventDocument[] {
  return [...events].sort((a, b) => {
    const aMs = a.startTime?.toMillis?.() ?? 0;
    const bMs = b.startTime?.toMillis?.() ?? 0;
    return bMs - aMs;
  });
}

async function logEventAudit(actorUid: string, action: string, target: string): Promise<void> {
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

async function resolveVenueName(venueId: string): Promise<string> {
  try {
    const snap = await getDoc(doc(db, VENUES_COLLECTION, venueId));
    if (snap.exists()) {
      const data = snap.data() as VenueDocument;
      return data.name || venueId;
    }
    return venueId;
  } catch {
    return venueId;
  }
}

/**
 * Uploads an event poster image to Firebase Storage under events/{eventId}/posters/.
 */
export async function uploadEventPoster(eventId: string, file: File): Promise<string> {
  if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
    throw new Error('Poster must be a PNG, JPG, or WebP image.');
  }
  if (file.size > MAX_POSTER_BYTES) {
    throw new Error('Poster image must be smaller than 5 MB.');
  }

  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-64);
  const storageRef = ref(storage, `events/${eventId}/posters/${Date.now()}_${safeName}`);
  await uploadBytes(storageRef, file, { contentType: file.type });
  return getDownloadURL(storageRef);
}

/**
 * Fetches venues directory for event venue selection.
 */
export async function listVenues(): Promise<VenueDocument[]> {
  try {
    const snap = await getDocs(collection(db, VENUES_COLLECTION));
    return snap.docs
      .map((d) => ({ ...(d.data() as Omit<VenueDocument, 'id'>), id: d.id }))
      .sort((a, b) => a.name.localeCompare(b.name));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, VENUES_COLLECTION);
  }
}

/**
 * Creates a venue (Advisor/Admin only per firestore.rules).
 */
export async function createQuickVenue(
  actorUid: string,
  input: { name: string; capacity: number; location: string; facilities: string[] }
): Promise<VenueDocument> {
  const refDoc = doc(collection(db, VENUES_COLLECTION));
  const path = `${VENUES_COLLECTION}/${refDoc.id}`;
  try {
    await setDoc(refDoc, {
      name: input.name.trim().slice(0, 120),
      capacity: Math.max(1, Math.trunc(input.capacity)),
      location: input.location.trim().slice(0, 160),
      facilities: input.facilities.slice(0, 30),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logEventAudit(actorUid, 'CREATE_VENUE', path);
    const created = await getDoc(refDoc);
    return { ...(created.data() as Omit<VenueDocument, 'id'>), id: created.id };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

/**
 * Fetches societies directory.
 */
export async function listSocieties(): Promise<SocietyDocument[]> {
  try {
    const snap = await getDocs(collection(db, SOCIETIES_COLLECTION));
    return snap.docs
      .map((d) => ({ ...(d.data() as Omit<SocietyDocument, 'id'>), id: d.id }))
      .sort((a, b) => a.name.localeCompare(b.name));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, SOCIETIES_COLLECTION);
  }
}

/**
 * Creates a society (Advisor/Admin only per firestore.rules).
 */
export async function createQuickSociety(
  actorUid: string,
  input: { name: string; description: string; headUid?: string; advisorUid?: string }
): Promise<SocietyDocument> {
  const refDoc = doc(collection(db, SOCIETIES_COLLECTION));
  const path = `${SOCIETIES_COLLECTION}/${refDoc.id}`;
  try {
    await setDoc(refDoc, {
      name: input.name.trim().slice(0, 120),
      description: input.description.trim().slice(0, 600),
      advisorUid: input.advisorUid || actorUid,
      headUid: input.headUid || actorUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logEventAudit(actorUid, 'CREATE_SOCIETY', path);
    const created = await getDoc(refDoc);
    return { ...(created.data() as Omit<SocietyDocument, 'id'>), id: created.id };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

/**
 * Fetches events scoped strictly to the user's Firestore security rules permissions.
 */
export async function listAccessibleEvents(user: UserDocument): Promise<EventDocument[]> {
  try {
    if (user.role === 'admin' || user.role === 'advisor') {
      const snap = await getDocs(collection(db, EVENTS_COLLECTION));
      const all = snap.docs.map((d) => ({ ...(d.data() as Omit<EventDocument, 'id'>), id: d.id }));
      return sortEventsByStartDesc(all);
    }

    const queries = [
      getDocs(
        query(
          collection(db, EVENTS_COLLECTION),
          where('status', 'in', ['published', 'ongoing', 'completed'])
        )
      ),
    ];

    if (user.role === 'organizer') {
      queries.push(
        getDocs(query(collection(db, EVENTS_COLLECTION), where('createdBy', '==', user.uid)))
      );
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
    }

    const snapshots = await Promise.all(queries);
    const merged = new Map<string, EventDocument>();
    snapshots.forEach((snap) => {
      snap.docs.forEach((d) => {
        merged.set(d.id, { ...(d.data() as Omit<EventDocument, 'id'>), id: d.id });
      });
    });

    return sortEventsByStartDesc(Array.from(merged.values()));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, EVENTS_COLLECTION);
  }
}

/**
 * Subscribes to submitted events awaiting advisor/admin approval.
 */
export function subscribeToSubmittedEvents(
  onData: (events: EventDocument[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const q = query(collection(db, EVENTS_COLLECTION), where('status', '==', 'submitted'));
  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs.map((d) => ({
        ...(d.data() as Omit<EventDocument, 'id'>),
        id: d.id,
      }));
      onData(sortEventsByStartDesc(list));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, `${EVENTS_COLLECTION}?status=submitted`);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error('Failed to load approval queue'));
      }
    }
  );
}

/**
 * Subscribes to a single event document in real time.
 */
export function subscribeToEventById(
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
        onError(wrapped instanceof Error ? wrapped : new Error('Failed to load event details'));
      }
    }
  );
}

function parseAndValidateEventDates(startLocal: string, endLocal: string): {
  startTs: Timestamp;
  endTs: Timestamp;
} {
  const startDate = karachiInputToUtcDate(startLocal);
  const endDate = karachiInputToUtcDate(endLocal);
  if (!startDate || !endDate) {
    throw new Error('Please provide valid start and end date/times.');
  }
  if (endDate.getTime() <= startDate.getTime()) {
    throw new Error('Event end time must be after the start time.');
  }
  return {
    startTs: Timestamp.fromDate(startDate),
    endTs: Timestamp.fromDate(endDate),
  };
}

function buildOptionalRegistrationFields(
  input: EventFormInput,
  startTs: Timestamp
): Record<string, unknown> {
  const fields: Record<string, unknown> = {};
  const mode = input.registrationMode ?? 'both';
  fields.registrationMode = mode;

  if (mode === 'team' || mode === 'both') {
    const minSize = Math.max(1, Math.min(20, Math.trunc(input.minTeamSize ?? 2)));
    const maxSize = Math.max(minSize, Math.min(20, Math.trunc(input.maxTeamSize ?? 4)));
    fields.minTeamSize = minSize;
    fields.maxTeamSize = maxSize;
  } else {
    fields.minTeamSize = 1;
    fields.maxTeamSize = 1;
  }

  if (input.registrationDeadlineLocal?.trim()) {
    const regDate = karachiInputToUtcDate(input.registrationDeadlineLocal);
    if (!regDate) throw new Error('Invalid registration deadline format.');
    if (regDate.getTime() > startTs.toMillis()) {
      throw new Error('Registration deadline must be on or before the event start time.');
    }
    fields.registrationDeadline = Timestamp.fromDate(regDate);
  }

  if (input.cancellationDeadlineLocal?.trim()) {
    const cancelDate = karachiInputToUtcDate(input.cancellationDeadlineLocal);
    if (!cancelDate) throw new Error('Invalid cancellation deadline format.');
    if (cancelDate.getTime() > startTs.toMillis()) {
      throw new Error('Cancellation deadline must be on or before the event start time.');
    }
    fields.cancellationDeadline = Timestamp.fromDate(cancelDate);
  }

  const note = input.customEligibilityNote?.trim().slice(0, 500) ?? '';
  if (note) {
    fields.customEligibilityNote = note;
  }

  return fields;
}

/**
 * Creates a new event in draft or submitted status, uploading poster to Storage if provided.
 */
export async function createEvent(
  actor: UserDocument,
  input: EventFormInput,
  posterFile?: File | null
): Promise<string> {
  const eventRef = doc(collection(db, EVENTS_COLLECTION));
  const path = `${EVENTS_COLLECTION}/${eventRef.id}`;

  const { startTs, endTs } = parseAndValidateEventDates(input.startTimeLocal, input.endTimeLocal);

  if (!input.venueId) throw new Error('Please select a campus venue.');
  if (!input.societyId) throw new Error('Please select a host society.');
  if (input.capacity < 1) throw new Error('Capacity must be at least 1.');
  if (input.fee < 0) throw new Error('Fee cannot be negative.');

  const registrationFields = buildOptionalRegistrationFields(input, startTs);
  const startDate = startTs.toDate();
  const endDate = endTs.toDate();
  const venueName = await resolveVenueName(input.venueId);

  // Pre-check venue slots before uploading poster to Storage to avoid orphaned uploads
  const preConflicts = await checkVenueAvailability(input.venueId, venueName, startDate, endDate);
  if (preConflicts.length > 0) {
    throw new VenueSlotConflictError(venueName, preConflicts);
  }

  let finalPosterUrl = input.posterUrl.trim().slice(0, 1000);
  if (posterFile) {
    finalPosterUrl = await uploadEventPoster(eventRef.id, posterFile);
  }

  try {
    await runTransaction(db, async (tx) => {
      const slotPlan = await prepareVenueSlotsInTransaction(tx, {
        venueId: input.venueId,
        venueName,
        startDate,
        endDate,
      });

      tx.set(eventRef, {
        title: input.title.trim().slice(0, 160),
        description: input.description.trim().slice(0, 4000),
        category: input.category.trim().slice(0, 60),
        startTime: startTs,
        endTime: endTs,
        venueId: input.venueId,
        societyId: input.societyId,
        capacity: Math.trunc(input.capacity),
        registeredCount: 0,
        fee: Number(input.fee),
        status: input.status,
        eligibility: {
          departments: input.eligibility.departments.slice(0, 30),
          semesters: input.eligibility.semesters.slice(0, 12),
        },
        posterUrl: finalPosterUrl,
        createdBy: actor.uid,
        ...registrationFields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      commitVenueSlotsInTransaction(tx, {
        actorUid: actor.uid,
        eventId: eventRef.id,
        eventTitle: input.title,
        venueId: input.venueId,
        ...slotPlan,
      });
    });

    await logEventAudit(actor.uid, `CREATE_EVENT_${input.status.toUpperCase()}`, path);
    return eventRef.id;
  } catch (error) {
    if (error instanceof VenueSlotConflictError) {
      throw error;
    }
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

/**
 * Updates an editable event (draft/submitted, or admin override) and updates venue slot locks atomically.
 */
export async function updateEvent(
  actor: UserDocument,
  existingEvent: EventDocument,
  input: EventFormInput,
  posterFile?: File | null
): Promise<void> {
  const path = `${EVENTS_COLLECTION}/${existingEvent.id}`;
  if (existingEvent.status === 'cancelled' || existingEvent.status === 'completed') {
    throw new Error('Cancelled or completed events cannot be edited.');
  }

  const { startTs, endTs } = parseAndValidateEventDates(input.startTimeLocal, input.endTimeLocal);
  if (!input.venueId) throw new Error('Please select a campus venue.');

  if (input.capacity < existingEvent.registeredCount) {
    throw new Error(
      `Capacity cannot be less than currently registered attendees (${existingEvent.registeredCount}).`
    );
  }

  const registrationFields = buildOptionalRegistrationFields(input, startTs);
  const startDate = startTs.toDate();
  const endDate = endTs.toDate();
  const [venueName, existingSlotIds] = await Promise.all([
    resolveVenueName(input.venueId),
    getSlotIdsForEvent(existingEvent.id),
  ]);

  const preConflicts = await checkVenueAvailability(
    input.venueId,
    venueName,
    startDate,
    endDate,
    existingEvent.id
  );
  if (preConflicts.length > 0) {
    throw new VenueSlotConflictError(venueName, preConflicts);
  }

  let finalPosterUrl = input.posterUrl.trim().slice(0, 1000);
  if (posterFile) {
    finalPosterUrl = await uploadEventPoster(existingEvent.id, posterFile);
  }

  try {
    await runTransaction(db, async (tx) => {
      const eventRef = doc(db, EVENTS_COLLECTION, existingEvent.id);
      const [eventSnap, slotPlan] = await Promise.all([
        tx.get(eventRef),
        prepareVenueSlotsInTransaction(tx, {
          venueId: input.venueId,
          venueName,
          startDate,
          endDate,
          existingEventId: existingEvent.id,
          existingSlotIds,
        }),
      ]);

      if (!eventSnap.exists()) {
        throw new Error('Event document no longer exists.');
      }

      tx.update(eventRef, {
        title: input.title.trim().slice(0, 160),
        description: input.description.trim().slice(0, 4000),
        category: input.category.trim().slice(0, 60),
        startTime: startTs,
        endTime: endTs,
        venueId: input.venueId,
        capacity: Math.trunc(input.capacity),
        fee: Number(input.fee),
        status: input.status,
        eligibility: {
          departments: input.eligibility.departments.slice(0, 30),
          semesters: input.eligibility.semesters.slice(0, 12),
        },
        posterUrl: finalPosterUrl,
        ...registrationFields,
        updatedAt: serverTimestamp(),
      });

      commitVenueSlotsInTransaction(tx, {
        actorUid: actor.uid,
        eventId: existingEvent.id,
        eventTitle: input.title,
        venueId: input.venueId,
        ...slotPlan,
      });
    });
    await logEventAudit(actor.uid, 'UPDATE_EVENT', path);
  } catch (error) {
    if (error instanceof VenueSlotConflictError) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Reschedules an approved or published event (date/time and venue) atomically with venue slot locks.
 */
export async function rescheduleEvent(
  actor: UserDocument,
  existingEvent: EventDocument,
  input: RescheduleEventInput
): Promise<void> {
  const path = `${EVENTS_COLLECTION}/${existingEvent.id}`;
  if (existingEvent.status !== 'approved' && existingEvent.status !== 'published') {
    throw new Error('Only approved or published events can be rescheduled.');
  }

  const { startTs, endTs } = parseAndValidateEventDates(input.startTimeLocal, input.endTimeLocal);
  if (!input.venueId) throw new Error('Select a venue for the rescheduled time.');

  const startDate = startTs.toDate();
  const endDate = endTs.toDate();
  const [venueName, existingSlotIds] = await Promise.all([
    resolveVenueName(input.venueId),
    getSlotIdsForEvent(existingEvent.id),
  ]);

  try {
    await runTransaction(db, async (tx) => {
      const eventRef = doc(db, EVENTS_COLLECTION, existingEvent.id);
      const [eventSnap, slotPlan] = await Promise.all([
        tx.get(eventRef),
        prepareVenueSlotsInTransaction(tx, {
          venueId: input.venueId,
          venueName,
          startDate,
          endDate,
          existingEventId: existingEvent.id,
          existingSlotIds,
        }),
      ]);

      if (!eventSnap.exists()) {
        throw new Error('Event document no longer exists.');
      }

      tx.update(eventRef, {
        startTime: startTs,
        endTime: endTs,
        venueId: input.venueId,
        updatedAt: serverTimestamp(),
      });

      commitVenueSlotsInTransaction(tx, {
        actorUid: actor.uid,
        eventId: existingEvent.id,
        eventTitle: existingEvent.title,
        venueId: input.venueId,
        ...slotPlan,
      });
    });
    await logEventAudit(actor.uid, 'RESCHEDULE_EVENT', path);

    const newScheduleLabel = formatKarachiDateTime(startTs);
    await notifyEventParticipants({
      eventId: existingEvent.id,
      title: `Event Rescheduled: ${existingEvent.title}`,
      message: `"${existingEvent.title}" has been rescheduled to ${newScheduleLabel} PKT at ${venueName}.`,
      type: 'reschedule',
      link: `/events/${existingEvent.id}`,
      excludeUid: actor.uid,
      senderUid: actor.uid,
      senderName: actor.name,
    });

    if (existingEvent.createdBy && existingEvent.createdBy !== actor.uid) {
      await createUserNotification({
        uid: existingEvent.createdBy,
        title: `Event Rescheduled: ${existingEvent.title}`,
        message: `${actor.name} rescheduled "${existingEvent.title}" to ${newScheduleLabel} PKT at ${venueName}.`,
        type: 'reschedule',
        eventId: existingEvent.id,
        link: `/events/${existingEvent.id}`,
        senderUid: actor.uid,
        senderName: actor.name,
      });
    }
  } catch (error) {
    if (error instanceof VenueSlotConflictError) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Executes a validated status transition and releases venue slot locks when an event is cancelled.
 */
export async function transitionEventStatus(
  actor: UserDocument,
  existingEvent: EventDocument,
  nextStatus: EventStatus,
  reviewComment?: string
): Promise<void> {
  const path = `${EVENTS_COLLECTION}/${existingEvent.id}`;

  if (!canTransitionEventStatus(existingEvent.status, nextStatus, actor.role)) {
    throw new Error(
      `Role "${actor.role}" cannot transition event from "${existingEvent.status}" to "${nextStatus}".`
    );
  }

  const isReviewAction =
    existingEvent.status === 'submitted' &&
    (actor.role === 'advisor' || actor.role === 'admin') &&
    (nextStatus === 'approved' || nextStatus === 'draft' || nextStatus === 'cancelled');

  if (isReviewAction && nextStatus === 'draft' && (!reviewComment || !reviewComment.trim())) {
    throw new Error('Please provide a review comment explaining why the event is returned for revision.');
  }

  try {
    const payload: Record<string, unknown> = {
      status: nextStatus,
      updatedAt: serverTimestamp(),
    };

    if (isReviewAction) {
      payload.reviewComment = (reviewComment ?? '').trim().slice(0, 1000);
      payload.reviewedBy = actor.uid;
      payload.reviewedAt = serverTimestamp();
    }

    await updateDoc(doc(db, EVENTS_COLLECTION, existingEvent.id), payload);

    if (nextStatus === 'cancelled') {
      await releaseVenueSlotsForEvent(existingEvent.id);
    }

    await logEventAudit(
      actor.uid,
      `EVENT_STATUS_${nextStatus.toUpperCase()}`,
      `${path}${reviewComment ? ` (${reviewComment.trim().slice(0, 80)})` : ''}`
    );

    const trimmedNote = reviewComment?.trim() ?? '';

    if (isReviewAction) {
      if (nextStatus === 'approved') {
        await createUserNotification({
          uid: existingEvent.createdBy,
          title: `Event Approved: ${existingEvent.title}`,
          message: `Your event proposal "${existingEvent.title}" has been approved by ${actor.name}.${
            trimmedNote ? ` Note: ${trimmedNote}` : ' You can now publish it to campus.'
          }`,
          type: 'event_status',
          eventId: existingEvent.id,
          link: `/events/${existingEvent.id}`,
          senderUid: actor.uid,
          senderName: actor.name,
        });
      } else if (nextStatus === 'draft') {
        await createUserNotification({
          uid: existingEvent.createdBy,
          title: `Revision Requested: ${existingEvent.title}`,
          message: `"${existingEvent.title}" was returned to draft by ${actor.name}. Reason: ${trimmedNote}`,
          type: 'event_status',
          eventId: existingEvent.id,
          link: `/events/${existingEvent.id}/edit`,
          senderUid: actor.uid,
          senderName: actor.name,
        });
      } else if (nextStatus === 'cancelled') {
        await createUserNotification({
          uid: existingEvent.createdBy,
          title: `Event Proposal Rejected: ${existingEvent.title}`,
          message: `Your event proposal "${existingEvent.title}" was rejected by ${actor.name}.${
            trimmedNote ? ` Reason: ${trimmedNote}` : ''
          }`,
          type: 'cancellation',
          eventId: existingEvent.id,
          link: `/events/${existingEvent.id}`,
          senderUid: actor.uid,
          senderName: actor.name,
        });
      }
    }

    if (nextStatus === 'cancelled') {
      await notifyEventParticipants({
        eventId: existingEvent.id,
        title: `Event Cancelled: ${existingEvent.title}`,
        message: `"${existingEvent.title}" has been cancelled.${
          trimmedNote ? ` Note: ${trimmedNote}` : ''
        }`,
        type: 'cancellation',
        link: `/events/${existingEvent.id}`,
        excludeUid: actor.uid,
        senderUid: actor.uid,
        senderName: actor.name,
      });

      if (!isReviewAction && existingEvent.createdBy && existingEvent.createdBy !== actor.uid) {
        await createUserNotification({
          uid: existingEvent.createdBy,
          title: `Event Cancelled: ${existingEvent.title}`,
          message: `${actor.name} cancelled "${existingEvent.title}".`,
          type: 'cancellation',
          eventId: existingEvent.id,
          link: `/events/${existingEvent.id}`,
          senderUid: actor.uid,
          senderName: actor.name,
        });
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}
