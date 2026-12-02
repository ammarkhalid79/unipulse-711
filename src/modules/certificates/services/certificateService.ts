import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../../../shared/firebase';
import { formatKarachiDate, formatKarachiDateTime } from '../../../shared/utils';
import type {
  CertificateDocument,
  EventDocument,
  FeedbackDocument,
  RegistrationDocument,
  SocietyDocument,
  UserDocument,
  VenueDocument,
} from '../../../shared/types';
import { createUserNotification } from '../../notifications';
import type {
  AttendedEventItem,
  RatingSummaryStats,
  SubmitFeedbackInput,
} from '../types';

const EVENTS_COLLECTION = 'events';
const REGISTRATIONS_SUBCOLLECTION = 'registrations';
const FEEDBACK_SUBCOLLECTION = 'feedback';
const CERTIFICATES_COLLECTION = 'certificates';
const VENUES_COLLECTION = 'venues';
const SOCIETIES_COLLECTION = 'societies';
const AUDIT_LOGS_COLLECTION = 'auditLogs';

const VERIFY_CODE_REGEX = /^[a-zA-Z0-9_-]{4,64}$/;

async function logCertificateAudit(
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
    console.warn('Certificate/feedback audit log skipped:', err);
  }
}

export function isEventEndedForFeedback(event: EventDocument, nowMs = Date.now()): boolean {
  if (event.status === 'completed') return true;
  if (event.status === 'cancelled' || event.status === 'draft' || event.status === 'submitted') {
    return false;
  }
  const endMs = event.endTime?.toMillis?.() ?? Number.MAX_SAFE_INTEGER;
  return nowMs >= endMs;
}

export function computeRatingSummary(feedbackList: FeedbackDocument[]): RatingSummaryStats {
  const distribution: Record<1 | 2 | 3 | 4 | 5, number> = {
    1: 0,
    2: 0,
    3: 0,
    4: 0,
    5: 0,
  };

  if (feedbackList.length === 0) {
    return { totalResponses: 0, averageRating: 0, distribution };
  }

  let sum = 0;
  for (const item of feedbackList) {
    const clamped = Math.min(5, Math.max(1, Math.round(item.rating))) as 1 | 2 | 3 | 4 | 5;
    distribution[clamped] += 1;
    sum += clamped;
  }

  return {
    totalResponses: feedbackList.length,
    averageRating: Number((sum / feedbackList.length).toFixed(2)),
    distribution,
  };
}

export function generateVerifyCode(eventId: string, uid: string): string {
  const cleanEvt = eventId.replace(/[^a-zA-Z0-9]/g, '').slice(0, 5).toUpperCase() || 'EVT';
  const cleanUid = uid.replace(/[^a-zA-Z0-9]/g, '').slice(0, 5).toUpperCase() || 'USR';
  const bytes = new Uint8Array(5);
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
  return `CERT-${cleanEvt}-${cleanUid}-${randHex}`;
}

export function getPublicVerificationUrl(verifyCode: string): string {
  const clean = encodeURIComponent(verifyCode.trim());
  if (typeof window !== 'undefined' && window.location?.origin) {
    return `${window.location.origin}/verify/${clean}`;
  }
  return `/verify/${clean}`;
}

/**
 * Subscribes to the signed-in user's feedback submission for a single event.
 */
export function subscribeToMyEventFeedback(
  eventId: string,
  uid: string,
  onData: (feedback: FeedbackDocument | null) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = `${EVENTS_COLLECTION}/${eventId}/${FEEDBACK_SUBCOLLECTION}/${uid}`;
  return onSnapshot(
    doc(db, EVENTS_COLLECTION, eventId, FEEDBACK_SUBCOLLECTION, uid),
    (snapshot) => {
      onData(snapshot.exists() ? (snapshot.data() as FeedbackDocument) : null);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error('Failed to load your feedback.'));
      }
    }
  );
}

/**
 * Subscribes to all feedback responses for an event (Organizer / Advisor / Admin).
 */
export function subscribeToEventFeedbackList(
  eventId: string,
  onData: (items: FeedbackDocument[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = `${EVENTS_COLLECTION}/${eventId}/${FEEDBACK_SUBCOLLECTION}`;
  return onSnapshot(
    collection(db, EVENTS_COLLECTION, eventId, FEEDBACK_SUBCOLLECTION),
    (snapshot) => {
      const list = snapshot.docs
        .map((d) => d.data() as FeedbackDocument)
        .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(
          wrapped instanceof Error ? wrapped : new Error('Failed to load event feedback summary.')
        );
      }
    }
  );
}

/**
 * Submits or updates feedback from a checked-in participant after the event has ended or completed.
 */
export async function submitOrUpdateFeedback(
  actor: UserDocument,
  event: EventDocument,
  input: SubmitFeedbackInput
): Promise<void> {
  const rating = Math.round(input.rating);
  if (rating < 1 || rating > 5) {
    throw new Error('Please choose a rating between 1 and 5 stars.');
  }
  const comment = input.comment.trim().slice(0, 1500);
  if (comment.length < 3) {
    throw new Error('Please write at least 3 characters of feedback.');
  }

  if (!isEventEndedForFeedback(event)) {
    throw new Error('Feedback opens once the event has ended or been marked completed.');
  }

  const fbRef = doc(db, EVENTS_COLLECTION, event.id, FEEDBACK_SUBCOLLECTION, actor.uid);
  const path = `${EVENTS_COLLECTION}/${event.id}/${FEEDBACK_SUBCOLLECTION}/${actor.uid}`;

  try {
    const existingSnap = await getDoc(fbRef);
    const displayName = input.isAnonymous
      ? 'Anonymous Participant'
      : actor.name.trim().slice(0, 100) || 'Campus Participant';

    if (existingSnap.exists()) {
      await updateDoc(fbRef, {
        rating,
        comment,
        isAnonymous: input.isAnonymous,
        attendeeName: displayName,
        updatedAt: serverTimestamp(),
      });
      await logCertificateAudit(actor.uid, 'UPDATE_EVENT_FEEDBACK', path);
    } else {
      await setDoc(fbRef, {
        uid: actor.uid,
        eventId: event.id,
        societyId: event.societyId,
        attendeeName: displayName,
        attendeeDepartment: actor.department.trim().slice(0, 100),
        isAnonymous: input.isAnonymous,
        rating,
        comment,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await logCertificateAudit(actor.uid, 'SUBMIT_EVENT_FEEDBACK', path);
    }
  } catch (error) {
    if (error instanceof Error && !error.message.includes('Missing or insufficient permissions')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Subscribes to certificates issued for a given event (scoped to user role rules).
 */
export function subscribeToEventCertificates(
  user: UserDocument,
  event: EventDocument,
  onData: (certs: CertificateDocument[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const isAdvisorOrAdmin = user.role === 'advisor' || user.role === 'admin';
  const q = isAdvisorOrAdmin
    ? query(collection(db, CERTIFICATES_COLLECTION), where('eventId', '==', event.id))
    : query(collection(db, CERTIFICATES_COLLECTION), where('societyId', '==', event.societyId));

  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs
        .map((d) => ({ ...(d.data() as Omit<CertificateDocument, 'id'>), id: d.id }))
        .filter((c) => c.eventId === event.id)
        .sort((a, b) => (b.issuedAt?.toMillis?.() ?? 0) - (a.issuedAt?.toMillis?.() ?? 0));
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(
          error,
          OperationType.LIST,
          `${CERTIFICATES_COLLECTION}?eventId=${event.id}`
        );
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error('Failed to load event certificates.'));
      }
    }
  );
}

/**
 * Subscribes to the signed-in user's certificate for a single event.
 */
export function subscribeToMyEventCertificate(
  eventId: string,
  uid: string,
  onData: (cert: CertificateDocument | null) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const q = query(collection(db, CERTIFICATES_COLLECTION), where('uid', '==', uid));
  return onSnapshot(
    q,
    (snapshot) => {
      const match = snapshot.docs
        .map((d) => ({ ...(d.data() as Omit<CertificateDocument, 'id'>), id: d.id }))
        .find((c) => c.eventId === eventId);
      onData(match ?? null);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, `${CERTIFICATES_COLLECTION}?uid=${uid}`);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error('Failed to load certificate.'));
      }
    }
  );
}

/**
 * Loads all events the user checked into, along with their feedback and issued certificates.
 */
export async function listMyAttendedEventsAndCerts(uid: string): Promise<AttendedEventItem[]> {
  try {
    const [eventsSnap, certSnap, venuesSnap, societiesSnap] = await Promise.all([
      getDocs(
        query(
          collection(db, EVENTS_COLLECTION),
          where('status', 'in', ['published', 'ongoing', 'completed'])
        )
      ),
      getDocs(query(collection(db, CERTIFICATES_COLLECTION), where('uid', '==', uid))),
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

    const certByEventId = new Map<string, CertificateDocument>();
    certSnap.docs.forEach((d) => {
      const cert = { ...(d.data() as Omit<CertificateDocument, 'id'>), id: d.id };
      certByEventId.set(cert.eventId, cert);
    });

    const events = eventsSnap.docs.map((d) => ({
      ...(d.data() as Omit<EventDocument, 'id'>),
      id: d.id,
    }));

    const regSnaps = await Promise.all(
      events.map((ev) =>
        getDoc(doc(db, EVENTS_COLLECTION, ev.id, REGISTRATIONS_SUBCOLLECTION, uid)).catch(() => null)
      )
    );

    const attendedPairs: Array<{ event: EventDocument; registration: RegistrationDocument }> = [];
    regSnaps.forEach((regSnap, idx) => {
      if (!regSnap || !regSnap.exists()) return;
      const registration = regSnap.data() as RegistrationDocument;
      if (registration.checkedIn !== true) return;
      attendedPairs.push({ event: events[idx], registration });
    });

    const feedbackSnaps = await Promise.all(
      attendedPairs.map(({ event }) =>
        getDoc(doc(db, EVENTS_COLLECTION, event.id, FEEDBACK_SUBCOLLECTION, uid)).catch(() => null)
      )
    );

    const items: AttendedEventItem[] = attendedPairs.map(({ event, registration }, idx) => {
      const fbSnap = feedbackSnaps[idx];
      const feedback =
        fbSnap && fbSnap.exists() ? (fbSnap.data() as FeedbackDocument) : null;

      return {
        eventId: event.id,
        event,
        registration,
        venueName: venueMap.get(event.venueId) ?? event.venueId,
        societyName: societyMap.get(event.societyId) ?? event.societyId,
        feedback,
        certificate: certByEventId.get(event.id) ?? null,
        isEventEnded: isEventEndedForFeedback(event),
      };
    });

    return items.sort(
      (a, b) => (b.event.startTime?.toMillis?.() ?? 0) - (a.event.startTime?.toMillis?.() ?? 0)
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `certificates-attended/${uid}`);
  }
}

/**
 * Fetches events manageable by an organizer, advisor, or admin for feedback & certificate issuance.
 */
export async function listManagedFeedbackEvents(user: UserDocument): Promise<EventDocument[]> {
  try {
    const statusPriority: Record<string, number> = {
      completed: 0,
      ongoing: 1,
      published: 2,
    };

    const filterAndSort = (list: EventDocument[]) =>
      list
        .filter((e) => e.status === 'completed' || e.status === 'ongoing' || e.status === 'published')
        .sort((a, b) => {
          const pDiff = (statusPriority[a.status] ?? 9) - (statusPriority[b.status] ?? 9);
          if (pDiff !== 0) return pDiff;
          return (b.startTime?.toMillis?.() ?? 0) - (a.startTime?.toMillis?.() ?? 0);
        });

    if (user.role === 'admin' || user.role === 'advisor') {
      const snap = await getDocs(collection(db, EVENTS_COLLECTION));
      return filterAndSort(
        snap.docs.map((d) => ({ ...(d.data() as Omit<EventDocument, 'id'>), id: d.id }))
      );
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
          map.set(d.id, { ...(d.data() as Omit<EventDocument, 'id'>), id: d.id });
        })
      );
      return filterAndSort(Array.from(map.values()));
    }

    return [];
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, EVENTS_COLLECTION);
  }
}

async function resolveVenueAndSocietyNames(event: EventDocument): Promise<{
  venueName: string;
  societyName: string;
}> {
  const [vSnap, sSnap] = await Promise.all([
    getDoc(doc(db, VENUES_COLLECTION, event.venueId)).catch(() => null),
    getDoc(doc(db, SOCIETIES_COLLECTION, event.societyId)).catch(() => null),
  ]);
  return {
    venueName:
      vSnap && vSnap.exists() ? (vSnap.data() as VenueDocument).name || event.venueId : event.venueId,
    societyName:
      sSnap && sSnap.exists()
        ? (sSnap.data() as SocietyDocument).name || event.societyId
        : event.societyId,
  };
}

/**
 * Claims (as a checked-in student) or issues (as organizer/advisor/admin) a verifiable certificate.
 * Reuses any existing certificate for the (eventId, uid) pair to prevent duplicates.
 */
export async function claimOrIssueCertificate(
  actor: UserDocument,
  params: {
    event: EventDocument;
    registration: RegistrationDocument;
    venueName?: string;
    societyName?: string;
    notifyRecipient?: boolean;
  }
): Promise<CertificateDocument> {
  const { event, registration, notifyRecipient } = params;

  if (!registration.checkedIn) {
    throw new Error('Only checked-in attendees are eligible for a participation certificate.');
  }

  const isSelfClaim = actor.uid === registration.uid;
  const isStaffIssuer =
    actor.role === 'admin' ||
    actor.role === 'advisor' ||
    (actor.role === 'organizer' &&
      (actor.societyIds.includes(event.societyId) || event.createdBy === actor.uid));

  if (isSelfClaim && !isStaffIssuer && !isEventEndedForFeedback(event)) {
    throw new Error('Certificates become available for download once the event has ended.');
  }

  // Check for existing certificate first (single-field index query only)
  const existingQuery =
    actor.role === 'advisor' || actor.role === 'admin'
      ? query(collection(db, CERTIFICATES_COLLECTION), where('eventId', '==', event.id))
      : isStaffIssuer
        ? query(collection(db, CERTIFICATES_COLLECTION), where('societyId', '==', event.societyId))
        : query(collection(db, CERTIFICATES_COLLECTION), where('uid', '==', registration.uid));

  const existingSnap = await getDocs(existingQuery);
  const existingCert = existingSnap.docs
    .map((d) => ({ ...(d.data() as Omit<CertificateDocument, 'id'>), id: d.id }))
    .find((c) => c.eventId === event.id && c.uid === registration.uid);

  if (existingCert) {
    return existingCert;
  }

  const names =
    params.venueName && params.societyName
      ? { venueName: params.venueName, societyName: params.societyName }
      : await resolveVenueAndSocietyNames(event);

  const verifyCode = generateVerifyCode(event.id, registration.uid);
  const certRef = doc(db, CERTIFICATES_COLLECTION, verifyCode);
  const path = `${CERTIFICATES_COLLECTION}/${verifyCode}`;

  const recipientName = (registration.attendeeName || actor.name || 'Campus Participant')
    .trim()
    .slice(0, 100);
  const recipientDepartment = (registration.attendeeDepartment || actor.department || 'Campus')
    .trim()
    .slice(0, 100);
  const eventDateLabel = `${formatKarachiDate(event.startTime)} (PKT)`;

  try {
    await setDoc(certRef, {
      eventId: event.id,
      societyId: event.societyId,
      uid: registration.uid,
      verifyCode,
      recipientName: recipientName.length >= 2 ? recipientName : 'Campus Participant',
      recipientDepartment,
      eventTitle: event.title.trim().slice(0, 160),
      societyName: names.societyName.trim().slice(0, 120),
      venueName: names.venueName.trim().slice(0, 120),
      eventDateLabel: eventDateLabel.slice(0, 120),
      issuedBy: actor.uid,
      revoked: false,
      issuedAt: serverTimestamp(),
    });

    const createdSnap = await getDoc(certRef);
    const createdCert = {
      ...(createdSnap.data() as Omit<CertificateDocument, 'id'>),
      id: createdSnap.id,
    };

    await logCertificateAudit(actor.uid, 'ISSUE_CERTIFICATE', `${path} (${registration.uid})`);

    if (notifyRecipient && registration.uid !== actor.uid) {
      await createUserNotification({
        uid: registration.uid,
        title: `Certificate Ready: ${event.title}`,
        message: `Your participation certificate for "${event.title}" has been issued (Code: ${verifyCode}). Download your PDF from Feedback & Certificates.`,
        type: 'certificate',
        eventId: event.id,
        link: '/certificates',
        senderUid: actor.uid,
        senderName: actor.name,
      });
    }

    return createdCert;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

/**
 * Batch-issues missing certificates to all checked-in attendees for an event.
 */
export async function issueMissingCertificatesForEvent(
  actor: UserDocument,
  params: {
    event: EventDocument;
    checkedInRegs: RegistrationDocument[];
    existingCerts: CertificateDocument[];
    venueName: string;
    societyName: string;
  }
): Promise<number> {
  const issuedUids = new Set(params.existingCerts.map((c) => c.uid));
  const pending = params.checkedInRegs.filter((r) => r.checkedIn && !issuedUids.has(r.uid));
  let issuedCount = 0;

  for (const reg of pending) {
    await claimOrIssueCertificate(actor, {
      event: params.event,
      registration: reg,
      venueName: params.venueName,
      societyName: params.societyName,
      notifyRecipient: true,
    });
    issuedCount += 1;
  }

  return issuedCount;
}

/**
 * Publicly verifies a certificate by its unique verification code without requiring login.
 */
export async function verifyCertificateByCode(
  verifyCode: string
): Promise<CertificateDocument | null> {
  const cleanCode = verifyCode.trim();
  if (!VERIFY_CODE_REGEX.test(cleanCode)) {
    throw new Error('Verification codes must be 4–64 letters, numbers, hyphens, or underscores.');
  }

  const path = `${CERTIFICATES_COLLECTION}/${cleanCode}`;
  try {
    const snap = await getDoc(doc(db, CERTIFICATES_COLLECTION, cleanCode));
    if (!snap.exists()) return null;
    return { ...(snap.data() as Omit<CertificateDocument, 'id'>), id: snap.id };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

/**
 * Generates and downloads a formal A4 Landscape PDF participation certificate with embedded QR code.
 */
export async function downloadCertificatePdf(cert: CertificateDocument): Promise<void> {
  const verifyUrl = getPublicVerificationUrl(cert.verifyCode);
  const qrDataUrl = await QRCode.toDataURL(verifyUrl, {
    width: 320,
    margin: 1,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#0f172a',
      light: '#ffffff',
    },
  });

  const pdf = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const pageW = pdf.internal.pageSize.getWidth(); // 297mm
  const pageH = pdf.internal.pageSize.getHeight(); // 210mm

  // Clean cream-white paper background
  pdf.setFillColor(255, 255, 255);
  pdf.rect(0, 0, pageW, pageH, 'F');

  // Top deep emerald institutional accent band
  pdf.setFillColor(6, 78, 59); // #064e3b
  pdf.rect(10, 10, pageW - 20, 6, 'F');

  // Outer emerald frame & inner thin slate frame
  pdf.setDrawColor(6, 78, 59);
  pdf.setLineWidth(1.2);
  pdf.rect(10, 10, pageW - 20, pageH - 20);

  pdf.setDrawColor(203, 213, 225); // #cbd5e1
  pdf.setLineWidth(0.4);
  pdf.rect(14, 19, pageW - 28, pageH - 33);

  // Header & Society Eyebrow
  const centerX = pageW / 2;
  pdf.setTextColor(4, 120, 87); // #047857
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(10);
  pdf.text(
    `UNIPULSE CAMPUS  ·  ${(cert.societyName || 'UNIVERSITY EVENT PORTAL').toUpperCase()}`,
    centerX,
    34,
    { align: 'center' }
  );

  // Main Title
  pdf.setTextColor(15, 23, 42); // #0f172a
  pdf.setFont('times', 'bold');
  pdf.setFontSize(30);
  pdf.text('Certificate of Participation', centerX, 50, { align: 'center' });

  // Subtle divider line
  pdf.setDrawColor(16, 185, 129);
  pdf.setLineWidth(0.7);
  pdf.line(centerX - 38, 56, centerX + 38, 56);

  // Preamble
  pdf.setTextColor(71, 85, 105);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(12);
  pdf.text('This is to certify that', centerX, 70, { align: 'center' });

  // Recipient Name
  const recipient = (cert.recipientName || 'Campus Participant').trim();
  pdf.setTextColor(15, 23, 42);
  pdf.setFont('times', 'bold');
  pdf.setFontSize(recipient.length > 30 ? 22 : 26);
  pdf.text(recipient, centerX, 85, { align: 'center' });

  if (cert.recipientDepartment) {
    pdf.setTextColor(71, 85, 105);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(11);
    pdf.text(`Department of ${cert.recipientDepartment}`, centerX, 94, { align: 'center' });
  }

  // Event Participation Statement
  pdf.setTextColor(71, 85, 105);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(12);
  pdf.text('actively participated in and completed verified attendance for', centerX, 108, {
    align: 'center',
  });

  // Event Title (wrapped safely)
  const eventTitle = (cert.eventTitle || cert.eventId).trim();
  pdf.setTextColor(6, 78, 59);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(18);
  const titleLines = pdf.splitTextToSize(eventTitle, 210) as string[];
  pdf.text(titleLines.slice(0, 2), centerX, 121, { align: 'center' });

  // Schedule & Venue Metadata
  const metaY = titleLines.length > 1 ? 137 : 132;
  pdf.setTextColor(51, 65, 85);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(11);
  const datePart = cert.eventDateLabel ? `Held on ${cert.eventDateLabel}` : 'Campus Event';
  const venuePart = cert.venueName ? ` at ${cert.venueName}` : '';
  pdf.text(`${datePart}${venuePart}`, centerX, metaY, { align: 'center' });

  // Footer Row: Left Signature Block, Center Issue Metadata, Right QR Verification Block
  const footerLineY = 168;

  // Left: Authorized Issuer Sign-off
  pdf.setDrawColor(148, 163, 184);
  pdf.setLineWidth(0.4);
  pdf.line(28, footerLineY, 96, footerLineY);
  pdf.setTextColor(15, 23, 42);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(10);
  pdf.text(cert.societyName || 'Host Society & Faculty Advisor', 62, footerLineY + 6, {
    align: 'center',
  });
  pdf.setTextColor(100, 116, 139);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8.5);
  pdf.text('Authorized Campus Verification', 62, footerLineY + 11, { align: 'center' });

  // Center: Issue Date & Verification Code
  pdf.setTextColor(100, 116, 139);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8.5);
  pdf.text('VERIFICATION CODE', centerX, 157, { align: 'center' });

  pdf.setTextColor(15, 23, 42);
  pdf.setFont('courier', 'bold');
  pdf.setFontSize(11);
  pdf.text(cert.verifyCode, centerX, 163, { align: 'center' });

  const issuedLabel = cert.issuedAt ? `${formatKarachiDate(cert.issuedAt)} PKT` : 'Issued';
  pdf.setTextColor(100, 116, 139);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8.5);
  pdf.text(`Issued: ${issuedLabel}`, centerX, 170, { align: 'center' });
  pdf.text('Scan QR or visit /verify to confirm authenticity', centerX, 176, {
    align: 'center',
  });

  // Right: QR Code
  const qrSize = 31;
  const qrX = pageW - 26 - qrSize;
  const qrY = 148;
  pdf.setDrawColor(226, 232, 240);
  pdf.setLineWidth(0.3);
  pdf.rect(qrX - 1.5, qrY - 1.5, qrSize + 3, qrSize + 3);
  pdf.addImage(qrDataUrl, 'PNG', qrX, qrY, qrSize, qrSize);

  pdf.setTextColor(100, 116, 139);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7.5);
  pdf.text('Scan to Verify', qrX + qrSize / 2, qrY + qrSize + 5.5, { align: 'center' });

  const slug = eventTitle
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 36);

  pdf.save(`${slug || 'campus-event'}-${cert.verifyCode}.pdf`);
}

function escapeCsvCell(value: unknown): string {
  const raw = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function exportFeedbackCsv(
  eventTitle: string,
  feedbackList: FeedbackDocument[]
): void {
  const headers = [
    'Respondent',
    'Anonymous',
    'Department',
    'Rating (1-5)',
    'Comment',
    'Submitted At (PKT)',
  ];

  const rows = feedbackList.map((fb) =>
    [
      fb.isAnonymous ? 'Anonymous Participant' : fb.attendeeName ?? fb.uid,
      fb.isAnonymous ? 'Yes' : 'No',
      fb.attendeeDepartment ?? '',
      fb.rating,
      fb.comment,
      fb.createdAt ? formatKarachiDateTime(fb.createdAt) : '',
    ]
      .map(escapeCsvCell)
      .join(',')
  );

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
  link.download = `${slug || 'event'}-feedback.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
