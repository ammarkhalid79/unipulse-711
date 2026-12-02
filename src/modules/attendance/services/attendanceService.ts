import QRCode from 'qrcode';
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
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../../../shared/firebase';
import { formatKarachiDateTime, getCurrentKarachiTimeLabel } from '../../../shared/utils';
import type {
  CheckInMethod,
  CheckInResult,
  EventDocument,
  QrTicketPayload,
  RegistrationDocument,
  SocietyDocument,
  StudentTicketBundle,
  UserDocument,
  VenueDocument,
} from '../types';

const EVENTS_COLLECTION = 'events';
const REGISTRATIONS_SUBCOLLECTION = 'registrations';
const VENUES_COLLECTION = 'venues';
const SOCIETIES_COLLECTION = 'societies';
const AUDIT_LOGS_COLLECTION = 'auditLogs';

async function logAttendanceAudit(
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
    console.warn('Attendance audit log skipped:', err);
  }
}

export function encodeTicketQrPayload(eventId: string, uid: string, token: string): string {
  const payload: QrTicketPayload = {
    v: 1,
    eventId,
    uid,
    token,
  };
  return JSON.stringify(payload);
}

export type ParsedTicketScan =
  | { kind: 'qr'; eventId: string; uid: string; token: string }
  | { kind: 'token'; token: string }
  | { kind: 'invalid'; reason: string };

export function parseScannedTicketInput(rawInput: string): ParsedTicketScan {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { kind: 'invalid', reason: 'Enter or scan a valid QR ticket or token.' };
  }

  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as Partial<QrTicketPayload>;
      if (
        parsed &&
        parsed.v === 1 &&
        typeof parsed.eventId === 'string' &&
        parsed.eventId.length > 0 &&
        typeof parsed.uid === 'string' &&
        parsed.uid.length > 0 &&
        typeof parsed.token === 'string' &&
        /^[a-zA-Z0-9_-]{4,128}$/.test(parsed.token)
      ) {
        return {
          kind: 'qr',
          eventId: parsed.eventId,
          uid: parsed.uid,
          token: parsed.token,
        };
      }
      return { kind: 'invalid', reason: 'Unrecognized QR ticket format.' };
    } catch {
      return { kind: 'invalid', reason: 'Malformed QR ticket payload.' };
    }
  }

  if (!/^[a-zA-Z0-9_-]{4,128}$/.test(trimmed)) {
    return {
      kind: 'invalid',
      reason: 'Ticket tokens must contain only letters, numbers, hyphens, or underscores.',
    };
  }

  return { kind: 'token', token: trimmed };
}

/**
 * Subscribes in real time to an event and the signed-in student's registration ticket.
 */
export function subscribeToStudentTicket(
  eventId: string,
  uid: string,
  onData: (bundle: StudentTicketBundle | null) => void,
  onError: (err: Error) => void
): Unsubscribe {
  let latestEvent: EventDocument | null = null;
  let latestReg: RegistrationDocument | null = null;
  let eventLoaded = false;
  let regLoaded = false;
  let venueName = '';
  let venueLocation: string | undefined;
  let societyName = '';
  let lastVenueId = '';
  let lastSocietyId = '';

  const emitIfReady = () => {
    if (!eventLoaded || !regLoaded) return;
    if (!latestEvent) {
      onData(null);
      return;
    }
    onData({
      event: latestEvent,
      registration: latestReg,
      venueName: venueName || latestEvent.venueId,
      venueLocation,
      societyName: societyName || latestEvent.societyId,
    });
  };

  const unsubEvent = onSnapshot(
    doc(db, EVENTS_COLLECTION, eventId),
    (snapshot) => {
      eventLoaded = true;
      if (!snapshot.exists()) {
        latestEvent = null;
        emitIfReady();
        return;
      }
      const ev = { ...(snapshot.data() as Omit<EventDocument, 'id'>), id: snapshot.id };
      latestEvent = ev;

      const fetches: Promise<void>[] = [];
      if (ev.venueId && ev.venueId !== lastVenueId) {
        lastVenueId = ev.venueId;
        fetches.push(
          getDoc(doc(db, VENUES_COLLECTION, ev.venueId))
            .then((vSnap) => {
              if (vSnap.exists()) {
                const vData = vSnap.data() as VenueDocument;
                venueName = vData.name;
                venueLocation = vData.location;
              }
            })
            .catch(() => {
              venueName = ev.venueId;
            })
        );
      }

      if (ev.societyId && ev.societyId !== lastSocietyId) {
        lastSocietyId = ev.societyId;
        fetches.push(
          getDoc(doc(db, SOCIETIES_COLLECTION, ev.societyId))
            .then((sSnap) => {
              if (sSnap.exists()) {
                societyName = (sSnap.data() as SocietyDocument).name;
              }
            })
            .catch(() => {
              societyName = ev.societyId;
            })
        );
      }

      if (fetches.length > 0) {
        void Promise.all(fetches).finally(emitIfReady);
      } else {
        emitIfReady();
      }
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, `${EVENTS_COLLECTION}/${eventId}`);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error('Failed to load event ticket.'));
      }
    }
  );

  const regPath = `${EVENTS_COLLECTION}/${eventId}/${REGISTRATIONS_SUBCOLLECTION}/${uid}`;
  const unsubReg = onSnapshot(
    doc(db, EVENTS_COLLECTION, eventId, REGISTRATIONS_SUBCOLLECTION, uid),
    (snapshot) => {
      regLoaded = true;
      latestReg = snapshot.exists() ? (snapshot.data() as RegistrationDocument) : null;
      emitIfReady();
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, regPath);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error('Failed to load registration record.'));
      }
    }
  );

  return () => {
    unsubEvent();
    unsubReg();
  };
}

/**
 * Fetches events manageable by an organizer, advisor, or admin for attendance scanning.
 */
export async function listManagedAttendanceEvents(user: UserDocument): Promise<EventDocument[]> {
  try {
    const statusPriority: Record<string, number> = {
      ongoing: 0,
      published: 1,
      completed: 2,
    };

    const sortEvents = (list: EventDocument[]) =>
      list
        .filter((e) => e.status === 'ongoing' || e.status === 'published' || e.status === 'completed')
        .sort((a, b) => {
          const pDiff = (statusPriority[a.status] ?? 9) - (statusPriority[b.status] ?? 9);
          if (pDiff !== 0) return pDiff;
          return (b.startTime?.toMillis?.() ?? 0) - (a.startTime?.toMillis?.() ?? 0);
        });

    if (user.role === 'admin' || user.role === 'advisor') {
      const snap = await getDocs(collection(db, EVENTS_COLLECTION));
      return sortEvents(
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
      return sortEvents(Array.from(map.values()));
    }

    return [];
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, EVENTS_COLLECTION);
  }
}

/**
 * Subscribes in real time to an event and all of its registrations for live check-in counters.
 */
export function subscribeToEventAttendance(
  eventId: string,
  onEvent: (event: EventDocument | null) => void,
  onRegistrations: (regs: RegistrationDocument[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const unsubEvent = onSnapshot(
    doc(db, EVENTS_COLLECTION, eventId),
    (snapshot) => {
      if (!snapshot.exists()) {
        onEvent(null);
        return;
      }
      onEvent({ ...(snapshot.data() as Omit<EventDocument, 'id'>), id: snapshot.id });
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, `${EVENTS_COLLECTION}/${eventId}`);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error('Failed to load event details.'));
      }
    }
  );

  const regPath = `${EVENTS_COLLECTION}/${eventId}/${REGISTRATIONS_SUBCOLLECTION}`;
  const unsubRegs = onSnapshot(
    collection(db, EVENTS_COLLECTION, eventId, REGISTRATIONS_SUBCOLLECTION),
    (snapshot) => {
      const list = snapshot.docs
        .map((d) => d.data() as RegistrationDocument)
        .sort((a, b) => {
          if (a.checkedIn !== b.checkedIn) return a.checkedIn ? -1 : 1;
          if (a.checkedIn && b.checkedIn) {
            return (b.checkedInAt?.toMillis?.() ?? 0) - (a.checkedInAt?.toMillis?.() ?? 0);
          }
          return (a.attendeeName ?? '').localeCompare(b.attendeeName ?? '');
        });
      onRegistrations(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, regPath);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error('Failed to load attendance roster.'));
      }
    }
  );

  return () => {
    unsubEvent();
    unsubRegs();
  };
}

/**
 * Performs an atomic Firestore transaction to check in an attendee and reject duplicates.
 */
export async function performCheckInTransaction(
  actor: UserDocument,
  params: {
    eventId: string;
    targetUid: string;
    expectedToken?: string;
    method: CheckInMethod;
  }
): Promise<CheckInResult> {
  const eventRef = doc(db, EVENTS_COLLECTION, params.eventId);
  const regRef = doc(
    db,
    EVENTS_COLLECTION,
    params.eventId,
    REGISTRATIONS_SUBCOLLECTION,
    params.targetUid
  );
  const regPath = `${EVENTS_COLLECTION}/${params.eventId}/${REGISTRATIONS_SUBCOLLECTION}/${params.targetUid}`;
  const timestampLabel = getCurrentKarachiTimeLabel();

  try {
    const outcome = await runTransaction(db, async (tx): Promise<CheckInResult> => {
      const [eventSnap, regSnap] = await Promise.all([tx.get(eventRef), tx.get(regRef)]);

      if (!eventSnap.exists()) {
        return {
          status: 'invalid',
          message: 'Event record no longer exists.',
          method: params.method,
          timestampLabel,
        };
      }

      const eventData = eventSnap.data() as EventDocument;
      if (eventData.status !== 'published' && eventData.status !== 'ongoing') {
        return {
          status: 'invalid',
          message: `Check-in is closed because event status is "${eventData.status}".`,
          method: params.method,
          timestampLabel,
        };
      }

      if (!regSnap.exists()) {
        return {
          status: 'invalid',
          message: 'No registration record found for this attendee on this event.',
          method: params.method,
          timestampLabel,
        };
      }

      const reg = regSnap.data() as RegistrationDocument;
      const attendeeName = reg.attendeeName ?? 'Campus Participant';

      if (params.expectedToken && reg.ticketToken !== params.expectedToken) {
        return {
          status: 'invalid',
          message: 'Ticket token mismatch — QR code does not match the active registration.',
          method: params.method,
          attendeeName,
          attendeeEmail: reg.attendeeEmail,
          ticketToken: reg.ticketToken,
          timestampLabel,
        };
      }

      if (reg.status !== 'confirmed') {
        return {
          status: 'invalid',
          message:
            reg.status === 'waitlisted'
              ? `${attendeeName} is currently on the waitlist and does not hold a confirmed seat.`
              : `${attendeeName}'s registration was cancelled and is no longer valid for entry.`,
          method: params.method,
          attendeeName,
          attendeeEmail: reg.attendeeEmail,
          attendeeDepartment: reg.attendeeDepartment,
          ticketToken: reg.ticketToken,
          timestampLabel,
        };
      }

      if (reg.checkedIn) {
        const prevTime = reg.checkedInAt ? `${formatKarachiDateTime(reg.checkedInAt)} PKT` : undefined;
        return {
          status: 'duplicate',
          message: `Duplicate scan rejected — ${attendeeName} already checked in${prevTime ? ` (${prevTime})` : ''}.`,
          method: params.method,
          attendeeName,
          attendeeEmail: reg.attendeeEmail,
          attendeeDepartment: reg.attendeeDepartment,
          registrationType: reg.registrationType,
          teamName: reg.teamName,
          ticketToken: reg.ticketToken,
          checkedInAtLabel: prevTime,
          timestampLabel,
        };
      }

      tx.update(regRef, {
        checkedIn: true,
        checkedInAt: serverTimestamp(),
        checkedInBy: actor.uid,
        updatedAt: serverTimestamp(),
      });

      return {
        status: 'success',
        message: `Checked in ${attendeeName} successfully.`,
        method: params.method,
        attendeeName,
        attendeeEmail: reg.attendeeEmail,
        attendeeDepartment: reg.attendeeDepartment,
        registrationType: reg.registrationType,
        teamName: reg.teamName,
        ticketToken: reg.ticketToken,
        checkedInAtLabel: timestampLabel,
        timestampLabel,
      };
    });

    if (outcome.status === 'success') {
      await logAttendanceAudit(actor.uid, `CHECKIN_${params.method.toUpperCase()}`, regPath);
    }

    return outcome;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, regPath);
  }
}

/**
 * Resolves a scanned QR payload or raw ticket token and checks in the attendee atomically.
 */
export async function verifyAndCheckInByScannedInput(
  actor: UserDocument,
  selectedEventId: string,
  rawInput: string,
  liveRegistrations: RegistrationDocument[],
  method: 'qr' | 'token'
): Promise<CheckInResult> {
  const timestampLabel = getCurrentKarachiTimeLabel();
  const parsed = parseScannedTicketInput(rawInput);

  if (parsed.kind === 'invalid') {
    return {
      status: 'invalid',
      message: parsed.reason,
      method,
      timestampLabel,
    };
  }

  if (parsed.kind === 'qr') {
    if (parsed.eventId !== selectedEventId) {
      return {
        status: 'invalid',
        message: 'Wrong event — this QR ticket belongs to a different campus event.',
        method,
        ticketToken: parsed.token,
        timestampLabel,
      };
    }

    return performCheckInTransaction(actor, {
      eventId: selectedEventId,
      targetUid: parsed.uid,
      expectedToken: parsed.token,
      method,
    });
  }

  // Raw token lookup (checks live roster first, then Firestore query fallback)
  const normalizedToken = parsed.token.toUpperCase();
  let matched = liveRegistrations.find((r) => r.ticketToken.toUpperCase() === normalizedToken);

  if (!matched) {
    try {
      const snap = await getDocs(
        query(
          collection(db, EVENTS_COLLECTION, selectedEventId, REGISTRATIONS_SUBCOLLECTION),
          where('ticketToken', '==', parsed.token)
        )
      );
      if (!snap.empty) {
        matched = snap.docs[0].data() as RegistrationDocument;
      }
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.LIST,
        `${EVENTS_COLLECTION}/${selectedEventId}/${REGISTRATIONS_SUBCOLLECTION}`
      );
    }
  }

  if (!matched) {
    return {
      status: 'invalid',
      message: `No registration found matching token "${parsed.token}" for this event.`,
      method,
      ticketToken: parsed.token,
      timestampLabel,
    };
  }

  return performCheckInTransaction(actor, {
    eventId: selectedEventId,
    targetUid: matched.uid,
    expectedToken: matched.ticketToken,
    method,
  });
}

/**
 * Generates and downloads a self-contained PNG ticket pass with embedded QR code.
 */
export async function downloadTicketPassPng(params: {
  event: EventDocument;
  registration: RegistrationDocument;
  venueName: string;
  societyName: string;
}): Promise<void> {
  const { event, registration, venueName, societyName } = params;
  const qrText = encodeTicketQrPayload(event.id, registration.uid, registration.ticketToken);

  const width = 960;
  const height = 520;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser canvas rendering is unavailable.');
  }

  // Background
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);

  // Outer border
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 2;
  ctx.strokeRect(12, 12, width - 24, height - 24);

  // Header strip
  ctx.fillStyle = '#064e3b';
  ctx.fillRect(12, 12, width - 24, 96);

  ctx.fillStyle = '#a7f3d0';
  ctx.font = '600 14px system-ui, -apple-system, sans-serif';
  ctx.fillText(`UNIPULSE CAMPUS ENTRY PASS · ${societyName.toUpperCase()}`, 40, 48);

  ctx.fillStyle = '#ffffff';
  ctx.font = '700 24px system-ui, -apple-system, sans-serif';
  const titleText = event.title.length > 52 ? `${event.title.slice(0, 49)}...` : event.title;
  ctx.fillText(titleText, 40, 84);

  // Left Details Column
  let y = 152;
  const drawField = (label: string, value: string) => {
    ctx.fillStyle = '#64748b';
    ctx.font = '600 12px system-ui, -apple-system, sans-serif';
    ctx.fillText(label.toUpperCase(), 40, y);
    ctx.fillStyle = '#0f172a';
    ctx.font = '600 17px system-ui, -apple-system, sans-serif';
    const clipped = value.length > 44 ? `${value.slice(0, 41)}...` : value;
    ctx.fillText(clipped, 40, y + 23);
    y += 66;
  };

  drawField('Attendee', registration.attendeeName ?? 'Campus Participant');
  drawField(
    'Academic Unit',
    `${registration.attendeeDepartment ?? 'Campus'}${
      registration.attendeeSemester && registration.attendeeSemester > 0
        ? ` · Semester ${registration.attendeeSemester}`
        : ''
    }`
  );
  drawField('Schedule (PKT)', `${formatKarachiDateTime(event.startTime)} PKT`);
  drawField('Venue', venueName);
  drawField(
    'Entry Format',
    registration.registrationType === 'team'
      ? `Team: ${registration.teamName ?? 'Team'} (${1 + (registration.teamMembers?.length ?? 0)} members)`
      : 'Individual Entry'
  );

  // Divider line
  ctx.strokeStyle = '#e2e8f0';
  ctx.setLineDash([6, 6]);
  ctx.beginPath();
  ctx.moveTo(610, 128);
  ctx.lineTo(610, height - 32);
  ctx.stroke();
  ctx.setLineDash([]);

  // QR Code Canvas
  const qrCanvas = document.createElement('canvas');
  await QRCode.toCanvas(qrCanvas, qrText, {
    width: 260,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#0f172a',
      light: '#ffffff',
    },
  });

  ctx.drawImage(qrCanvas, 650, 146, 260, 260);

  ctx.fillStyle = '#475569';
  ctx.font = '600 12px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('TICKET TOKEN', 780, 434);

  ctx.fillStyle = '#0f172a';
  ctx.font = '700 14px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillText(registration.ticketToken, 780, 458);
  ctx.textAlign = 'left';

  const slug = event.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 36);

  const link = document.createElement('a');
  link.href = canvas.toDataURL('image/png');
  link.download = `${slug || 'campus-event'}-${registration.ticketToken}.png`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

function escapeCsvCell(value: unknown): string {
  const raw = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

/**
 * Exports confirmed attendees and check-in timestamps to CSV.
 */
export function exportAttendanceCsv(
  eventTitle: string,
  registrations: RegistrationDocument[]
): void {
  const headers = [
    'Attendee Name',
    'Email',
    'Department',
    'Semester',
    'Registration Status',
    'Entry Type',
    'Team Name',
    'Checked In',
    'Checked In At (PKT)',
    'Checked In By UID',
    'Ticket Token',
  ];

  const rows = registrations.map((r) =>
    [
      r.attendeeName ?? 'Campus Participant',
      r.attendeeEmail ?? '',
      r.attendeeDepartment ?? '',
      r.attendeeSemester ?? '',
      r.status,
      r.registrationType ?? 'individual',
      r.teamName ?? '',
      r.checkedIn ? 'Yes' : 'No',
      r.checkedInAt ? formatKarachiDateTime(r.checkedInAt) : '',
      r.checkedInBy ?? '',
      r.ticketToken,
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
  link.download = `${slug || 'event'}-attendance.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
