import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Transaction,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../../../shared/firebase';
import type { UserDocument, VenueDocument, VenueSlotDocument } from '../../../shared/types';
import {
  VenueSlotConflictError,
  type HourlySlotSpec,
  type SlotConflictItem,
  type VenueFormInput,
} from '../types';

const VENUES_COLLECTION = 'venues';
const VENUE_SLOTS_COLLECTION = 'venueSlots';
const AUDIT_LOGS_COLLECTION = 'auditLogs';

// Asia/Karachi (PKT) is permanently UTC+05:00 with no DST
const PKT_OFFSET_MS = 5 * 60 * 60 * 1000;
const ONE_HOUR_MS = 60 * 60 * 1000;
const MAX_BOOKING_HOURS = 72;

async function logVenueAudit(actorUid: string, action: string, target: string): Promise<void> {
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

export function formatHour12(hour: number): string {
  const period = hour >= 12 ? 'PM' : 'AM';
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${String(h12).padStart(2, '0')}:00 ${period}`;
}

export function formatSlotHourLabel(dateStr: string, hour: number): string {
  const nextHour = (hour + 1) % 24;
  return `${dateStr} · ${formatHour12(hour)} – ${formatHour12(nextHour)} PKT`;
}

/**
 * Computes every hourly lock document ID ({venueId}_{YYYY-MM-DD}_{HH}) in Asia/Karachi
 * overlapped by [startDate, endDate).
 */
export function computeHourlyVenueSlots(
  venueId: string,
  startDate: Date,
  endDate: Date
): HourlySlotSpec[] {
  if (!venueId) {
    throw new Error('Select a valid campus venue.');
  }
  const startMs = startDate.getTime();
  const endMs = endDate.getTime();
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) {
    throw new Error('Event end time must be after the start time.');
  }

  const startPktMs = startMs + PKT_OFFSET_MS;
  const endPktMs = endMs + PKT_OFFSET_MS;
  const firstHourMs = Math.floor(startPktMs / ONE_HOUR_MS) * ONE_HOUR_MS;

  const slots: HourlySlotSpec[] = [];
  for (let cursor = firstHourMs; cursor < endPktMs; cursor += ONE_HOUR_MS) {
    if (slots.length >= MAX_BOOKING_HOURS) {
      throw new Error(
        `Single venue booking cannot exceed ${MAX_BOOKING_HOURS} continuous hours.`
      );
    }
    const pktDate = new Date(cursor);
    const yyyy = pktDate.getUTCFullYear();
    const mm = String(pktDate.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(pktDate.getUTCDate()).padStart(2, '0');
    const hour = pktDate.getUTCHours();
    const dateStr = `${yyyy}-${mm}-${dd}`;
    const hourPadded = String(hour).padStart(2, '0');

    slots.push({
      slotId: `${venueId}_${dateStr}_${hourPadded}`,
      venueId,
      date: dateStr,
      hour,
      label: formatSlotHourLabel(dateStr, hour),
    });
  }

  return slots;
}

/**
 * Pre-flight availability check (non-transactional) for UI warnings before submission.
 */
export async function checkVenueAvailability(
  venueId: string,
  venueName: string,
  startDate: Date,
  endDate: Date,
  excludeEventId?: string
): Promise<SlotConflictItem[]> {
  const specs = computeHourlyVenueSlots(venueId, startDate, endDate);
  try {
    const snaps = await Promise.all(
      specs.map((spec) => getDoc(doc(db, VENUE_SLOTS_COLLECTION, spec.slotId)))
    );
    const conflicts: SlotConflictItem[] = [];
    snaps.forEach((snap, idx) => {
      if (!snap.exists()) return;
      const data = snap.data() as VenueSlotDocument;
      if (excludeEventId && data.eventId === excludeEventId) return;
      const spec = specs[idx];
      conflicts.push({
        slotId: spec.slotId,
        date: spec.date,
        hour: spec.hour,
        label: spec.label,
        eventId: data.eventId,
        eventTitle: data.eventTitle,
      });
    });
    return conflicts;
  } catch (error) {
    console.warn('Pre-flight venue availability check failed:', error);
    return [];
  }
}

/**
 * Queries all existing venueSlots locked by a given event ID.
 */
export async function getSlotIdsForEvent(eventId: string): Promise<string[]> {
  try {
    const snap = await getDocs(
      query(collection(db, VENUE_SLOTS_COLLECTION), where('eventId', '==', eventId))
    );
    return snap.docs.map((d) => d.id);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, VENUE_SLOTS_COLLECTION);
  }
}

/**
 * Reads all target and existing slot documents inside an active Firestore transaction
 * BEFORE any writes occur. Throws VenueSlotConflictError on double booking.
 */
export async function prepareVenueSlotsInTransaction(
  tx: Transaction,
  params: {
    venueId: string;
    venueName: string;
    startDate: Date;
    endDate: Date;
    existingEventId?: string;
    existingSlotIds?: string[];
  }
): Promise<{ toCreate: HourlySlotSpec[]; toDeleteIds: string[] }> {
  const required = computeHourlyVenueSlots(params.venueId, params.startDate, params.endDate);
  const requiredIdSet = new Set(required.map((s) => s.slotId));
  const oldIds = (params.existingSlotIds ?? []).filter((id) => !requiredIdSet.has(id));

  // Execute all tx.get() calls before any writes
  const [targetSnaps, oldSnaps] = await Promise.all([
    Promise.all(required.map((s) => tx.get(doc(db, VENUE_SLOTS_COLLECTION, s.slotId)))),
    Promise.all(oldIds.map((id) => tx.get(doc(db, VENUE_SLOTS_COLLECTION, id)))),
  ]);

  const conflicts: SlotConflictItem[] = [];
  const toCreate: HourlySlotSpec[] = [];

  targetSnaps.forEach((snap, idx) => {
    const spec = required[idx];
    if (!snap.exists()) {
      toCreate.push(spec);
      return;
    }
    const data = snap.data() as VenueSlotDocument;
    if (params.existingEventId && data.eventId === params.existingEventId) {
      // Already locked by this same event (keep existing slot intact)
      return;
    }
    conflicts.push({
      slotId: spec.slotId,
      date: spec.date,
      hour: spec.hour,
      label: spec.label,
      eventId: data.eventId,
      eventTitle: data.eventTitle,
    });
  });

  if (conflicts.length > 0) {
    throw new VenueSlotConflictError(params.venueName, conflicts);
  }

  const toDeleteIds = oldSnaps.filter((s) => s.exists()).map((s) => s.id);
  return { toCreate, toDeleteIds };
}

/**
 * Writes new hourly slot locks and deletes obsolete locks inside an active Firestore transaction.
 */
export function commitVenueSlotsInTransaction(
  tx: Transaction,
  params: {
    actorUid: string;
    eventId: string;
    eventTitle: string;
    venueId: string;
    toCreate: HourlySlotSpec[];
    toDeleteIds: string[];
  }
): void {
  params.toDeleteIds.forEach((slotId) => {
    tx.delete(doc(db, VENUE_SLOTS_COLLECTION, slotId));
  });

  params.toCreate.forEach((spec) => {
    tx.set(doc(db, VENUE_SLOTS_COLLECTION, spec.slotId), {
      eventId: params.eventId,
      venueId: params.venueId,
      date: spec.date,
      hour: spec.hour,
      eventTitle: params.eventTitle.trim().slice(0, 160),
      createdBy: params.actorUid,
      createdAt: serverTimestamp(),
    });
  });
}

/**
 * Releases all venue slots belonging to an event (used on cancellation).
 */
export async function releaseVenueSlotsForEvent(eventId: string): Promise<void> {
  const slotIds = await getSlotIdsForEvent(eventId);
  if (slotIds.length === 0) return;
  try {
    await Promise.all(
      slotIds.map((id) => deleteDoc(doc(db, VENUE_SLOTS_COLLECTION, id)))
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${VENUE_SLOTS_COLLECTION}/${eventId}`);
  }
}

/**
 * Subscribes to all campus venues in real time.
 */
export function subscribeToVenues(
  onData: (venues: VenueDocument[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    collection(db, VENUES_COLLECTION),
    (snapshot) => {
      const list = snapshot.docs
        .map((d) => ({ ...(d.data() as Omit<VenueDocument, 'id'>), id: d.id }))
        .sort((a, b) => a.name.localeCompare(b.name));
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, VENUES_COLLECTION);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error('Failed to load campus venues.'));
      }
    }
  );
}

/**
 * Subscribes to venue slot bookings (all venues or a specific venue).
 */
export function subscribeToVenueSlots(
  venueId: string | 'all',
  onData: (slots: VenueSlotDocument[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const q =
    venueId === 'all'
      ? collection(db, VENUE_SLOTS_COLLECTION)
      : query(collection(db, VENUE_SLOTS_COLLECTION), where('venueId', '==', venueId));

  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs.map((d) => ({
        ...(d.data() as Omit<VenueSlotDocument, 'id'>),
        id: d.id,
      }));
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, VENUE_SLOTS_COLLECTION);
      } catch (wrapped) {
        onError(
          wrapped instanceof Error ? wrapped : new Error('Failed to load venue booking slots.')
        );
      }
    }
  );
}

/**
 * Creates a new campus venue (Advisor or Admin per firestore.rules).
 */
export async function createVenue(
  actor: UserDocument,
  input: VenueFormInput
): Promise<VenueDocument> {
  const cleanName = input.name.trim().slice(0, 120);
  if (cleanName.length < 2) throw new Error('Venue name must be at least 2 characters.');
  const capacity = Math.trunc(input.capacity);
  if (capacity < 1 || capacity > 50000) {
    throw new Error('Venue capacity must be between 1 and 50,000.');
  }

  const venueRef = doc(collection(db, VENUES_COLLECTION));
  const path = `${VENUES_COLLECTION}/${venueRef.id}`;
  const cleanFacilities = Array.from(
    new Set(input.facilities.map((f) => f.trim().slice(0, 100)).filter(Boolean))
  ).slice(0, 30);

  try {
    await setDoc(venueRef, {
      name: cleanName,
      capacity,
      location: input.location.trim().slice(0, 160),
      facilities: cleanFacilities,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logVenueAudit(actor.uid, 'CREATE_VENUE', path);
    const snap = await getDoc(venueRef);
    return { ...(snap.data() as Omit<VenueDocument, 'id'>), id: snap.id };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

/**
 * Updates an existing campus venue (Advisor or Admin per firestore.rules).
 */
export async function updateVenue(
  actor: UserDocument,
  venueId: string,
  input: VenueFormInput
): Promise<void> {
  const cleanName = input.name.trim().slice(0, 120);
  if (cleanName.length < 2) throw new Error('Venue name must be at least 2 characters.');
  const capacity = Math.trunc(input.capacity);
  if (capacity < 1 || capacity > 50000) {
    throw new Error('Venue capacity must be between 1 and 50,000.');
  }

  const path = `${VENUES_COLLECTION}/${venueId}`;
  const cleanFacilities = Array.from(
    new Set(input.facilities.map((f) => f.trim().slice(0, 100)).filter(Boolean))
  ).slice(0, 30);

  try {
    await updateDoc(doc(db, VENUES_COLLECTION, venueId), {
      name: cleanName,
      capacity,
      location: input.location.trim().slice(0, 160),
      facilities: cleanFacilities,
      updatedAt: serverTimestamp(),
    });
    await logVenueAudit(actor.uid, 'UPDATE_VENUE', path);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Deletes a campus venue (Admin only per firestore.rules), blocking if active slots exist.
 */
export async function deleteVenue(actor: UserDocument, venue: VenueDocument): Promise<void> {
  const path = `${VENUES_COLLECTION}/${venue.id}`;
  const activeSlots = await getDocs(
    query(collection(db, VENUE_SLOTS_COLLECTION), where('venueId', '==', venue.id))
  );
  if (!activeSlots.empty) {
    throw new Error(
      `Cannot delete "${venue.name}" because it currently has ${activeSlots.size} booked hourly slot(s). Cancel or reschedule those events first.`
    );
  }

  try {
    await deleteDoc(doc(db, VENUES_COLLECTION, venue.id));
    await logVenueAudit(actor.uid, 'DELETE_VENUE', `${path} (${venue.name})`);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/**
 * Parses date & hour from a slot document (falling back to slotId parsing for legacy docs).
 */
export function parseSlotDateAndHour(slot: VenueSlotDocument): {
  date: string;
  hour: number;
} | null {
  if (slot.date && typeof slot.hour === 'number') {
    return { date: slot.date, hour: slot.hour };
  }
  const match = slot.id.match(/_(\d{4}-\d{2}-\d{2})_(\d{2})$/);
  if (!match) return null;
  return { date: match[1], hour: Number(match[2]) };
}
