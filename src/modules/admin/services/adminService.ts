import { jsPDF } from 'jspdf';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../../../shared/firebase';
import { formatKarachiDateTime } from '../../../shared/utils';
import { ROLE_LABELS } from '../../../shared/layout';
import type {
  AuditLogDocument,
  CertificateDocument,
  EventDocument,
  RegistrationDocument,
  SocietyDocument,
  UserDocument,
  VenueDocument,
} from '../../../shared/types';
import type {
  AdminAnalyticsBundle,
  AdminTotals,
  AnalyticsDateWindow,
  CategoryMetric,
  EventMetricRow,
  SocietyFormInput,
  SocietyMetric,
} from '../types';

const EVENTS_COLLECTION = 'events';
const REGISTRATIONS_SUBCOLLECTION = 'registrations';
const SOCIETIES_COLLECTION = 'societies';
const VENUES_COLLECTION = 'venues';
const USERS_COLLECTION = 'users';
const CERTIFICATES_COLLECTION = 'certificates';
const AUDIT_LOGS_COLLECTION = 'auditLogs';

const VALID_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

async function logAdminAudit(actorUid: string, action: string, target: string): Promise<void> {
  try {
    await addDoc(collection(db, AUDIT_LOGS_COLLECTION), {
      actorUid,
      action: action.slice(0, 100),
      target: target.slice(0, 200),
      timestamp: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Admin audit log skipped:', err);
  }
}

export function generateSocietyIdSlug(name: string): string {
  const base = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return base || `society-${Date.now().toString(36)}`;
}

/**
 * Fetches cross-collection institutional data for the Admin Analytics & Governance Dashboard.
 * Avoids combined where + orderBy queries so no custom composite indexes are required.
 */
export async function fetchAdminRawData(): Promise<{
  events: EventDocument[];
  registrationsByEvent: Map<string, RegistrationDocument[]>;
  societies: SocietyDocument[];
  venues: VenueDocument[];
  certificates: CertificateDocument[];
  users: UserDocument[];
}> {
  try {
    const [eventsSnap, societiesSnap, venuesSnap, certSnap, usersSnap] = await Promise.all([
      getDocs(collection(db, EVENTS_COLLECTION)),
      getDocs(collection(db, SOCIETIES_COLLECTION)),
      getDocs(collection(db, VENUES_COLLECTION)),
      getDocs(collection(db, CERTIFICATES_COLLECTION)),
      getDocs(collection(db, USERS_COLLECTION)),
    ]);

    const events = eventsSnap.docs
      .map((d) => ({ ...(d.data() as Omit<EventDocument, 'id'>), id: d.id }))
      .sort((a, b) => (b.startTime?.toMillis?.() ?? 0) - (a.startTime?.toMillis?.() ?? 0));

    const eventRegSnaps = await Promise.all(
      events.map((ev) =>
        getDocs(collection(db, EVENTS_COLLECTION, ev.id, REGISTRATIONS_SUBCOLLECTION))
      )
    );

    const registrationsByEvent = new Map<string, RegistrationDocument[]>();
    eventRegSnaps.forEach((regSnap, idx) => {
      if (regSnap.empty) return;
      const evId = events[idx].id;
      registrationsByEvent.set(
        evId,
        regSnap.docs.map((d) => d.data() as RegistrationDocument)
      );
    });

    const societies = societiesSnap.docs
      .map((d) => ({ ...(d.data() as Omit<SocietyDocument, 'id'>), id: d.id }))
      .sort((a, b) => a.name.localeCompare(b.name));

    const venues = venuesSnap.docs
      .map((d) => ({ ...(d.data() as Omit<VenueDocument, 'id'>), id: d.id }))
      .sort((a, b) => a.name.localeCompare(b.name));

    const certificates = certSnap.docs.map((d) => ({
      ...(d.data() as Omit<CertificateDocument, 'id'>),
      id: d.id,
    }));

    const users = usersSnap.docs
      .map((d) => d.data() as UserDocument)
      .sort((a, b) => a.name.localeCompare(b.name));

    return {
      events,
      registrationsByEvent,
      societies,
      venues,
      certificates,
      users,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'admin-dashboard-analytics');
  }
}

/**
 * Computes institutional analytics filtered by date window and optional society filter.
 */
export function buildAdminAnalytics(
  raw: {
    events: EventDocument[];
    registrationsByEvent: Map<string, RegistrationDocument[]>;
    societies: SocietyDocument[];
    venues: VenueDocument[];
    certificates: CertificateDocument[];
    users: UserDocument[];
  },
  dateWindow: AnalyticsDateWindow = 'all',
  societyFilter = 'all'
): AdminAnalyticsBundle {
  const nowMs = Date.now();
  const windowDays =
    dateWindow === '30d' ? 30 : dateWindow === '90d' ? 90 : dateWindow === '365d' ? 365 : 0;
  const cutoffMs = windowDays > 0 ? nowMs - windowDays * 24 * 60 * 60 * 1000 : 0;

  const societyMap = new Map(raw.societies.map((s) => [s.id, s]));
  const venueMap = new Map(raw.venues.map((v) => [v.id, v]));

  const certCountByEvent = new Map<string, number>();
  for (const cert of raw.certificates) {
    if (cert.revoked) continue;
    certCountByEvent.set(cert.eventId, (certCountByEvent.get(cert.eventId) ?? 0) + 1);
  }

  const memberCountBySociety = new Map<string, number>();
  for (const user of raw.users) {
    for (const sid of user.societyIds ?? []) {
      memberCountBySociety.set(sid, (memberCountBySociety.get(sid) ?? 0) + 1);
    }
  }

  const filteredEvents = raw.events.filter((evt) => {
    if (societyFilter !== 'all' && evt.societyId !== societyFilter) return false;
    if (cutoffMs > 0) {
      const startMs = evt.startTime?.toMillis?.() ?? 0;
      if (startMs < cutoffMs) return false;
    }
    return true;
  });

  const eventMetrics: EventMetricRow[] = [];
  const categoryAcc = new Map<
    string,
    { eventsCount: number; confirmedCount: number; waitlistedCount: number; checkedInCount: number }
  >();
  const societyAcc = new Map<
    string,
    { eventsCount: number; confirmedCount: number; waitlistedCount: number; checkedInCount: number }
  >();

  for (const soc of raw.societies) {
    if (societyFilter !== 'all' && soc.id !== societyFilter) continue;
    societyAcc.set(soc.id, {
      eventsCount: 0,
      confirmedCount: 0,
      waitlistedCount: 0,
      checkedInCount: 0,
    });
  }

  let totalConfirmed = 0;
  let totalWaitlisted = 0;
  let totalCheckedIn = 0;
  let activeEvents = 0;
  let completedEvents = 0;
  let pendingApprovalEvents = 0;
  let filteredCertificatesCount = 0;

  for (const evt of filteredEvents) {
    if (evt.status === 'published' || evt.status === 'ongoing') activeEvents += 1;
    if (evt.status === 'completed') completedEvents += 1;
    if (evt.status === 'submitted') pendingApprovalEvents += 1;

    const regs = raw.registrationsByEvent.get(evt.id) ?? [];
    let confirmedCount = 0;
    let waitlistedCount = 0;
    let cancelledCount = 0;
    let checkedInCount = 0;

    if (regs.length > 0) {
      for (const reg of regs) {
        if (reg.status === 'confirmed') {
          confirmedCount += 1;
          if (reg.checkedIn) checkedInCount += 1;
        } else if (reg.status === 'waitlisted') {
          waitlistedCount += 1;
        } else if (reg.status === 'cancelled') {
          cancelledCount += 1;
        }
      }
    } else {
      confirmedCount = Math.max(0, evt.registeredCount ?? 0);
    }

    const totalActive = confirmedCount + waitlistedCount;
    const attendanceRate =
      confirmedCount > 0 ? Math.round((checkedInCount / confirmedCount) * 1000) / 10 : 0;
    const certsCount = certCountByEvent.get(evt.id) ?? 0;

    totalConfirmed += confirmedCount;
    totalWaitlisted += waitlistedCount;
    totalCheckedIn += checkedInCount;
    filteredCertificatesCount += certsCount;

    const societyName = societyMap.get(evt.societyId)?.name ?? evt.societyId;
    const venueName = venueMap.get(evt.venueId)?.name ?? evt.venueId;
    const startMs = evt.startTime?.toMillis?.() ?? 0;

    eventMetrics.push({
      eventId: evt.id,
      title: evt.title,
      category: evt.category || 'General',
      status: evt.status,
      societyId: evt.societyId,
      societyName,
      venueId: evt.venueId,
      venueName,
      startTimeMs: startMs,
      startDateLabel: formatKarachiDateTime(evt.startTime),
      capacity: evt.capacity,
      confirmedCount,
      waitlistedCount,
      cancelledCount,
      totalActiveRegistrations: totalActive,
      checkedInCount,
      attendanceRate,
      certificatesCount: certsCount,
    });

    const catKey = (evt.category || 'General').trim() || 'General';
    const catCurrent = categoryAcc.get(catKey) ?? {
      eventsCount: 0,
      confirmedCount: 0,
      waitlistedCount: 0,
      checkedInCount: 0,
    };
    catCurrent.eventsCount += 1;
    catCurrent.confirmedCount += confirmedCount;
    catCurrent.waitlistedCount += waitlistedCount;
    catCurrent.checkedInCount += checkedInCount;
    categoryAcc.set(catKey, catCurrent);

    const socCurrent = societyAcc.get(evt.societyId) ?? {
      eventsCount: 0,
      confirmedCount: 0,
      waitlistedCount: 0,
      checkedInCount: 0,
    };
    socCurrent.eventsCount += 1;
    socCurrent.confirmedCount += confirmedCount;
    socCurrent.waitlistedCount += waitlistedCount;
    socCurrent.checkedInCount += checkedInCount;
    societyAcc.set(evt.societyId, socCurrent);
  }

  const categoryMetrics: CategoryMetric[] = Array.from(categoryAcc.entries())
    .map(([category, acc]) => {
      const totalRegistrations = acc.confirmedCount + acc.waitlistedCount;
      const attendanceRate =
        acc.confirmedCount > 0
          ? Math.round((acc.checkedInCount / acc.confirmedCount) * 1000) / 10
          : 0;
      return {
        category,
        eventsCount: acc.eventsCount,
        confirmedCount: acc.confirmedCount,
        waitlistedCount: acc.waitlistedCount,
        totalRegistrations,
        checkedInCount: acc.checkedInCount,
        attendanceRate,
      };
    })
    .sort((a, b) => b.totalRegistrations - a.totalRegistrations || b.eventsCount - a.eventsCount);

  const societyMetrics: SocietyMetric[] = Array.from(societyAcc.entries())
    .map(([societyId, acc]) => {
      const soc = societyMap.get(societyId);
      const totalRegistrations = acc.confirmedCount + acc.waitlistedCount;
      const attendanceRate =
        acc.confirmedCount > 0
          ? Math.round((acc.checkedInCount / acc.confirmedCount) * 1000) / 10
          : 0;
      return {
        societyId,
        societyName: soc?.name ?? societyId,
        advisorUid: soc?.advisorUid ?? '',
        headUid: soc?.headUid ?? '',
        memberCount: memberCountBySociety.get(societyId) ?? 0,
        eventsCount: acc.eventsCount,
        confirmedCount: acc.confirmedCount,
        waitlistedCount: acc.waitlistedCount,
        totalRegistrations,
        checkedInCount: acc.checkedInCount,
        attendanceRate,
      };
    })
    .sort((a, b) => b.eventsCount - a.eventsCount || b.totalRegistrations - a.totalRegistrations);

  const overallAttendanceRate =
    totalConfirmed > 0 ? Math.round((totalCheckedIn / totalConfirmed) * 1000) / 10 : 0;

  const totals: AdminTotals = {
    totalEvents: filteredEvents.length,
    activeEvents,
    completedEvents,
    pendingApprovalEvents,
    totalUsers: raw.users.length,
    totalSocieties: raw.societies.length,
    totalVenues: raw.venues.length,
    totalConfirmed,
    totalWaitlisted,
    totalActiveRegistrations: totalConfirmed + totalWaitlisted,
    totalCheckedIn,
    overallAttendanceRate,
    totalCertificates: filteredCertificatesCount,
  };

  return {
    events: filteredEvents,
    societies: raw.societies,
    venues: raw.venues,
    users: raw.users,
    certificates: raw.certificates,
    registrationsByEvent: raw.registrationsByEvent,
    eventMetrics,
    categoryMetrics,
    societyMetrics,
    totals,
  };
}

/**
 * Live subscription to all university societies.
 */
export function subscribeToSocieties(
  onData: (societies: SocietyDocument[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    collection(db, SOCIETIES_COLLECTION),
    (snapshot) => {
      const list = snapshot.docs
        .map((d) => ({ ...(d.data() as Omit<SocietyDocument, 'id'>), id: d.id }))
        .sort((a, b) => a.name.localeCompare(b.name));
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, SOCIETIES_COLLECTION);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error('Failed to load societies.'));
      }
    }
  );
}

/**
 * Creates a society document with strict schema and slug ID checks.
 */
export async function createAdminSociety(
  actorUid: string,
  input: SocietyFormInput
): Promise<SocietyDocument> {
  const name = input.name.trim().slice(0, 120);
  if (name.length < 2) {
    throw new Error('Society name must be at least 2 characters.');
  }

  const advisorUid = input.advisorUid.trim();
  const headUid = input.headUid.trim();
  if (!VALID_ID_REGEX.test(advisorUid)) {
    throw new Error('Please choose a valid Faculty Advisor for the society.');
  }
  if (!VALID_ID_REGEX.test(headUid)) {
    throw new Error('Please choose a valid Society Head / Coordinator.');
  }

  const requestedId = input.id?.trim() ? input.id.trim() : generateSocietyIdSlug(name);
  if (!VALID_ID_REGEX.test(requestedId)) {
    throw new Error('Society ID may only contain letters, numbers, hyphens, and underscores.');
  }

  const description = input.description.trim().slice(0, 600);
  const refDoc = doc(db, SOCIETIES_COLLECTION, requestedId);
  const path = `${SOCIETIES_COLLECTION}/${requestedId}`;

  try {
    const existing = await getDoc(refDoc);
    if (existing.exists()) {
      throw new Error(`A society with ID "${requestedId}" already exists. Choose a different ID.`);
    }

    await setDoc(refDoc, {
      name,
      advisorUid,
      headUid,
      description,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await logAdminAudit(
      actorUid,
      'CREATE_SOCIETY',
      `societies/${requestedId} (${name}, advisor=${advisorUid}, head=${headUid})`
    );

    const createdSnap = await getDoc(refDoc);
    return { ...(createdSnap.data() as Omit<SocietyDocument, 'id'>), id: createdSnap.id };
  } catch (error) {
    if (error instanceof Error && error.message.includes('already exists')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

/**
 * Updates an existing society's metadata, faculty advisor, or society head.
 */
export async function updateAdminSociety(
  actorUid: string,
  societyId: string,
  input: SocietyFormInput
): Promise<void> {
  const name = input.name.trim().slice(0, 120);
  if (name.length < 2) {
    throw new Error('Society name must be at least 2 characters.');
  }
  const advisorUid = input.advisorUid.trim();
  const headUid = input.headUid.trim();
  if (!VALID_ID_REGEX.test(advisorUid)) {
    throw new Error('Please choose a valid Faculty Advisor.');
  }
  if (!VALID_ID_REGEX.test(headUid)) {
    throw new Error('Please choose a valid Society Head / Coordinator.');
  }
  const description = input.description.trim().slice(0, 600);
  const path = `${SOCIETIES_COLLECTION}/${societyId}`;

  try {
    await updateDoc(doc(db, SOCIETIES_COLLECTION, societyId), {
      name,
      advisorUid,
      headUid,
      description,
      updatedAt: serverTimestamp(),
    });
    await logAdminAudit(
      actorUid,
      'UPDATE_SOCIETY',
      `societies/${societyId} (${name}, advisor=${advisorUid}, head=${headUid})`
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Deletes a society if no events are currently linked to it.
 */
export async function deleteAdminSociety(
  actorUid: string,
  society: SocietyDocument,
  linkedEventsCount: number
): Promise<void> {
  if (linkedEventsCount > 0) {
    throw new Error(
      `Cannot delete "${society.name}" because ${linkedEventsCount} event(s) are linked to this society.`
    );
  }

  const path = `${SOCIETIES_COLLECTION}/${society.id}`;
  try {
    await deleteDoc(doc(db, SOCIETIES_COLLECTION, society.id));
    await logAdminAudit(actorUid, 'DELETE_SOCIETY', `societies/${society.id} (${society.name})`);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/**
 * Deletes another user's Firestore profile & portal permissions (Admin only; cannot delete self).
 */
export async function deleteAdminUserProfile(
  actorUid: string,
  targetUser: UserDocument
): Promise<void> {
  if (targetUser.uid === actorUid) {
    throw new Error('Administrators cannot delete their own active account.');
  }

  const path = `${USERS_COLLECTION}/${targetUser.uid}`;
  try {
    await deleteDoc(doc(db, USERS_COLLECTION, targetUser.uid));
    await logAdminAudit(
      actorUid,
      'DELETE_USER_PROFILE',
      `users/${targetUser.uid} (${targetUser.email})`
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/**
 * Live stream of recent immutable institutional audit logs (up to 500 entries, newest first).
 */
export function subscribeToAuditLogs(
  onData: (logs: AuditLogDocument[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const q = query(
    collection(db, AUDIT_LOGS_COLLECTION),
    orderBy('timestamp', 'desc'),
    limit(500)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs.map((d) => ({
        ...(d.data() as Omit<AuditLogDocument, 'id'>),
        id: d.id,
      }));
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, AUDIT_LOGS_COLLECTION);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error('Failed to load audit logs.'));
      }
    }
  );
}

// ---------------------------------------------------------------------------
// Formula-Safe CSV & Institutional PDF Report Generators
// ---------------------------------------------------------------------------

function sanitizeCsvCell(value: unknown): string {
  let str = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function downloadCsvFile(filename: string, headers: string[], rows: unknown[][]): void {
  const csvContent = [
    headers.map(sanitizeCsvCell).join(','),
    ...rows.map((row) => row.map(sanitizeCsvCell).join(',')),
  ].join('\n');

  const blob = new Blob([`\uFEFF${csvContent}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportEventsReportCsv(rows: EventMetricRow[]): void {
  const headers = [
    'Event ID',
    'Event Title',
    'Category',
    'Society',
    'Venue',
    'Status',
    'Start Time (PKT)',
    'Capacity',
    'Confirmed',
    'Waitlisted',
    'Cancelled',
    'Checked In',
    'Attendance Rate (%)',
    'Certificates Issued',
  ];

  const dataRows = rows.map((r) => [
    r.eventId,
    r.title,
    r.category,
    r.societyName,
    r.venueName,
    r.status,
    r.startDateLabel,
    r.capacity,
    r.confirmedCount,
    r.waitlistedCount,
    r.cancelledCount,
    r.checkedInCount,
    r.attendanceRate.toFixed(1),
    r.certificatesCount,
  ]);

  downloadCsvFile(
    `unipulse-events-report-${new Date().toISOString().slice(0, 10)}.csv`,
    headers,
    dataRows
  );
}

export function exportCategoryReportCsv(rows: CategoryMetric[]): void {
  const headers = [
    'Category',
    'Events Hosted',
    'Confirmed Registrations',
    'Waitlisted',
    'Total Active Registrations',
    'Checked In',
    'Attendance Rate (%)',
  ];

  const dataRows = rows.map((r) => [
    r.category,
    r.eventsCount,
    r.confirmedCount,
    r.waitlistedCount,
    r.totalRegistrations,
    r.checkedInCount,
    r.attendanceRate.toFixed(1),
  ]);

  downloadCsvFile(
    `unipulse-categories-report-${new Date().toISOString().slice(0, 10)}.csv`,
    headers,
    dataRows
  );
}

export function exportSocietiesReportCsv(
  rows: SocietyMetric[],
  userLookup: Map<string, UserDocument>
): void {
  const headers = [
    'Society ID',
    'Society Name',
    'Faculty Advisor',
    'Society Head',
    'Assigned Members',
    'Events Hosted',
    'Confirmed Registrations',
    'Waitlisted',
    'Checked In',
    'Attendance Rate (%)',
  ];

  const dataRows = rows.map((r) => {
    const advisor = userLookup.get(r.advisorUid);
    const head = userLookup.get(r.headUid);
    return [
      r.societyId,
      r.societyName,
      advisor ? `${advisor.name} (${advisor.email})` : r.advisorUid || 'Unassigned',
      head ? `${head.name} (${head.email})` : r.headUid || 'Unassigned',
      r.memberCount,
      r.eventsCount,
      r.confirmedCount,
      r.waitlistedCount,
      r.checkedInCount,
      r.attendanceRate.toFixed(1),
    ];
  });

  downloadCsvFile(
    `unipulse-societies-report-${new Date().toISOString().slice(0, 10)}.csv`,
    headers,
    dataRows
  );
}

export function exportUsersReportCsv(users: UserDocument[]): void {
  const headers = [
    'UID',
    'Name',
    'Email',
    'Role',
    'Department',
    'Semester / Staff',
    'Society IDs',
    'Joined (PKT)',
  ];

  const dataRows = users.map((u) => [
    u.uid,
    u.name,
    u.email,
    ROLE_LABELS[u.role],
    u.department,
    u.semester > 0 ? `Semester ${u.semester}` : 'Faculty / Staff',
    u.societyIds.join('; '),
    formatKarachiDateTime(u.createdAt),
  ]);

  downloadCsvFile(
    `unipulse-users-directory-${new Date().toISOString().slice(0, 10)}.csv`,
    headers,
    dataRows
  );
}

export function exportAuditLogsCsv(
  logs: AuditLogDocument[],
  userLookup: Map<string, UserDocument>
): void {
  const headers = ['Log ID', 'Timestamp (PKT)', 'Actor Name', 'Actor Email', 'Actor UID', 'Action', 'Target'];

  const dataRows = logs.map((l) => {
    const actor = userLookup.get(l.actorUid);
    return [
      l.id,
      formatKarachiDateTime(l.timestamp),
      actor?.name ?? 'Unknown User',
      actor?.email ?? '—',
      l.actorUid,
      l.action,
      l.target,
    ];
  });

  downloadCsvFile(
    `unipulse-audit-logs-${new Date().toISOString().slice(0, 10)}.csv`,
    headers,
    dataRows
  );
}

/**
 * Generates an institutional multi-section A4 Portrait PDF analytics and audit report.
 */
export function exportAdminPdfReport(params: {
  universityName: string;
  dateWindowLabel: string;
  bundle: AdminAnalyticsBundle;
  auditLogs: AuditLogDocument[];
  userLookup: Map<string, UserDocument>;
}): void {
  const { universityName, dateWindowLabel, bundle, auditLogs, userLookup } = params;
  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'pt',
    format: 'a4',
  });

  const pageWidth = pdf.internal.pageSize.getWidth(); // 595.28
  const pageHeight = pdf.internal.pageSize.getHeight(); // 841.89
  const marginX = 40;
  const contentWidth = pageWidth - marginX * 2;
  let y = 48;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - 48) {
      pdf.addPage();
      y = 48;
    }
  };

  // Top Header Banner
  pdf.setFillColor(6, 78, 59); // #064e3b
  pdf.rect(0, 0, pageWidth, 84, 'F');

  pdf.setTextColor(167, 243, 208);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(9);
  pdf.text(universityName.toUpperCase(), marginX, 28);

  pdf.setTextColor(255, 255, 255);
  pdf.setFontSize(17);
  pdf.text('Institutional Events & Governance Report', marginX, 50);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9);
  pdf.setTextColor(209, 250, 229);
  pdf.text(
    `Period: ${dateWindowLabel}  |  Generated: ${formatKarachiDateTime(new Date())} PKT`,
    marginX,
    68
  );

  y = 108;

  // Section 1: Executive Summary KPIs
  pdf.setTextColor(15, 23, 42);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(12);
  pdf.text('1. Executive Summary', marginX, y);
  y += 14;

  const kpis = [
    { label: 'Total Events', value: String(bundle.totals.totalEvents) },
    { label: 'Active Registrations', value: String(bundle.totals.totalActiveRegistrations) },
    { label: 'Checked-In Turnout', value: `${bundle.totals.totalCheckedIn} (${bundle.totals.overallAttendanceRate.toFixed(1)}%)` },
    { label: 'Certificates Issued', value: String(bundle.totals.totalCertificates) },
    { label: 'Verified Users', value: String(bundle.totals.totalUsers) },
    { label: 'Active Societies', value: String(bundle.totals.totalSocieties) },
  ];

  const boxWidth = (contentWidth - 16) / 3;
  kpis.forEach((kpi, idx) => {
    const col = idx % 3;
    const row = Math.floor(idx / 3);
    const bx = marginX + col * (boxWidth + 8);
    const by = y + row * 48;

    pdf.setFillColor(248, 250, 252);
    pdf.setDrawColor(226, 232, 240);
    pdf.roundedRect(bx, by, boxWidth, 40, 4, 4, 'FD');

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8);
    pdf.setTextColor(100, 116, 139);
    pdf.text(kpi.label, bx + 10, by + 15);

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(11);
    pdf.setTextColor(15, 23, 42);
    pdf.text(kpi.value, bx + 10, by + 31);
  });

  y += 116;

  // Helper for compact tables
  const drawTableSection = (
    title: string,
    cols: Array<{ header: string; width: number; align?: 'left' | 'right' }>,
    rows: string[][]
  ) => {
    ensureSpace(64);
    pdf.setTextColor(15, 23, 42);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(12);
    pdf.text(title, marginX, y);
    y += 12;

    const drawTableHeader = () => {
      pdf.setFillColor(241, 245, 249);
      pdf.rect(marginX, y, contentWidth, 20, 'F');
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(8);
      pdf.setTextColor(51, 65, 85);
      let cx = marginX + 6;
      for (const col of cols) {
        if (col.align === 'right') {
          pdf.text(col.header, cx + col.width - 10, y + 13, { align: 'right' });
        } else {
          pdf.text(col.header, cx, y + 13);
        }
        cx += col.width;
      }
      y += 22;
    };

    drawTableHeader();

    if (rows.length === 0) {
      pdf.setFont('helvetica', 'italic');
      pdf.setFontSize(9);
      pdf.setTextColor(100, 116, 139);
      pdf.text('No records match the selected reporting window.', marginX + 6, y + 12);
      y += 26;
      return;
    }

    rows.forEach((row, rIdx) => {
      if (y + 20 > pageHeight - 48) {
        pdf.addPage();
        y = 48;
        drawTableHeader();
      }
      if (rIdx % 2 === 1) {
        pdf.setFillColor(250, 250, 252);
        pdf.rect(marginX, y - 2, contentWidth, 18, 'F');
      }
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(8);
      pdf.setTextColor(30, 41, 59);
      let cx = marginX + 6;
      cols.forEach((col, cIdx) => {
        const rawText = row[cIdx] ?? '';
        const maxChars = Math.max(8, Math.floor(col.width / 4.8));
        const clipped =
          rawText.length > maxChars ? `${rawText.slice(0, maxChars - 1)}…` : rawText;
        if (col.align === 'right') {
          pdf.text(clipped, cx + col.width - 10, y + 10, { align: 'right' });
        } else {
          pdf.text(clipped, cx, y + 10);
        }
        cx += col.width;
      });
      y += 18;
    });

    y += 18;
  };

  // Section 2: Event Registrations & Attendance
  drawTableSection(
    '2. Events, Registrations & Attendance Summary',
    [
      { header: 'Event Title', width: 175 },
      { header: 'Society', width: 110 },
      { header: 'Status', width: 65 },
      { header: 'Reg / Cap', width: 65, align: 'right' },
      { header: 'Checked In', width: 50, align: 'right' },
      { header: 'Rate', width: 50, align: 'right' },
    ],
    bundle.eventMetrics.slice(0, 35).map((e) => [
      e.title,
      e.societyName,
      e.status,
      `${e.confirmedCount}/${e.capacity}`,
      String(e.checkedInCount),
      `${e.attendanceRate.toFixed(1)}%`,
    ])
  );

  // Section 3: Popular Categories
  drawTableSection(
    '3. Category Performance Breakdown',
    [
      { header: 'Category', width: 175 },
      { header: 'Events', width: 70, align: 'right' },
      { header: 'Confirmed', width: 85, align: 'right' },
      { header: 'Waitlisted', width: 65, align: 'right' },
      { header: 'Checked In', width: 60, align: 'right' },
      { header: 'Rate', width: 60, align: 'right' },
    ],
    bundle.categoryMetrics.map((c) => [
      c.category,
      String(c.eventsCount),
      String(c.confirmedCount),
      String(c.waitlistedCount),
      String(c.checkedInCount),
      `${c.attendanceRate.toFixed(1)}%`,
    ])
  );

  // Section 4: Events per Society
  drawTableSection(
    '4. Society Activity & Participation',
    [
      { header: 'Society', width: 185 },
      { header: 'Members', width: 65, align: 'right' },
      { header: 'Events', width: 65, align: 'right' },
      { header: 'Registrations', width: 80, align: 'right' },
      { header: 'Checked In', width: 60, align: 'right' },
      { header: 'Rate', width: 60, align: 'right' },
    ],
    bundle.societyMetrics.map((s) => [
      s.societyName,
      String(s.memberCount),
      String(s.eventsCount),
      String(s.totalRegistrations),
      String(s.checkedInCount),
      `${s.attendanceRate.toFixed(1)}%`,
    ])
  );

  // Section 5: Recent Audit Trail
  drawTableSection(
    '5. Recent Governance Audit Trail (Latest 20 Actions)',
    [
      { header: 'Timestamp (PKT)', width: 115 },
      { header: 'Actor', width: 115 },
      { header: 'Action', width: 135 },
      { header: 'Target', width: 150 },
    ],
    auditLogs.slice(0, 20).map((log) => {
      const actor = userLookup.get(log.actorUid);
      return [
        formatKarachiDateTime(log.timestamp),
        actor?.name ?? log.actorUid,
        log.action,
        log.target,
      ];
    })
  );

  // Page footers
  const pageCount = pdf.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    pdf.setPage(i);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8);
    pdf.setTextColor(148, 163, 184);
    pdf.text(`${universityName} · Institutional Event Governance`, marginX, pageHeight - 24);
    pdf.text(`Page ${i} of ${pageCount}`, pageWidth - marginX, pageHeight - 24, {
      align: 'right',
    });
  }

  pdf.save(`unipulse-admin-report-${new Date().toISOString().slice(0, 10)}.pdf`);
}
