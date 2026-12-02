import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../../../shared/firebase';
import type {
  EventAnnouncementDocument,
  EventDocument,
  NotificationDocument,
  RegistrationDocument,
  UserDocument,
} from '../../../shared/types';
import type {
  CreateNotificationInput,
  NotifyEventParticipantsInput,
  PublishEventAnnouncementInput,
} from '../types';

const NOTIFICATIONS_COLLECTION = 'notifications';
const EVENTS_COLLECTION = 'events';
const REGISTRATIONS_SUBCOLLECTION = 'registrations';
const ANNOUNCEMENTS_SUBCOLLECTION = 'announcements';
const AUDIT_LOGS_COLLECTION = 'auditLogs';

const VALID_ID_REGEX = /^[a-zA-Z0-9_-]+$/;
const BATCH_CHUNK_SIZE = 450;

function isSafeId(id: string | undefined): id is string {
  return Boolean(id && id.length <= 128 && VALID_ID_REGEX.test(id));
}

function buildNotificationPayload(input: CreateNotificationInput): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    uid: input.uid,
    message: input.message.trim().slice(0, 500) || 'Campus notification',
    read: false,
    createdAt: serverTimestamp(),
  };

  if (input.title?.trim()) {
    payload.title = input.title.trim().slice(0, 140);
  }
  if (input.type) {
    payload.type = input.type;
  }
  if (isSafeId(input.eventId)) {
    payload.eventId = input.eventId;
  }
  if (input.link?.trim()) {
    payload.link = input.link.trim().slice(0, 240);
  }
  if (isSafeId(input.senderUid)) {
    payload.senderUid = input.senderUid;
  }
  if (input.senderName?.trim()) {
    payload.senderName = input.senderName.trim().slice(0, 100);
  }

  return payload;
}

async function logNotificationAudit(actorUid: string, action: string, target: string): Promise<void> {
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

/**
 * Subscribes in real time to notifications belonging to the authenticated user.
 */
export function subscribeToMyNotifications(
  uid: string,
  onData: (notifications: NotificationDocument[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const q = query(
    collection(db, NOTIFICATIONS_COLLECTION),
    where('uid', '==', uid)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs
        .map((d) => ({
          ...(d.data() as Omit<NotificationDocument, 'id'>),
          id: d.id,
        }))
        .sort((a, b) => {
          const aMs = a.createdAt?.toMillis?.() ?? Date.now();
          const bMs = b.createdAt?.toMillis?.() ?? Date.now();
          return bMs - aMs;
        })
        .slice(0, 100);
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, `${NOTIFICATIONS_COLLECTION}?uid=${uid}`);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error('Failed to load notifications.'));
      }
    }
  );
}

/**
 * Creates a single in-app notification safely without throwing if automated delivery is skipped.
 */
export async function createUserNotification(input: CreateNotificationInput): Promise<void> {
  if (!isSafeId(input.uid)) return;
  try {
    await addDoc(collection(db, NOTIFICATIONS_COLLECTION), buildNotificationPayload(input));
  } catch (err) {
    console.warn('Automated notification write skipped:', err);
  }
}

/**
 * Fans out notifications in batches to active registrants of an event.
 */
export async function notifyEventParticipants(
  input: NotifyEventParticipantsInput
): Promise<number> {
  if (!isSafeId(input.eventId)) return 0;

  const allowedStatuses = new Set(input.targetStatuses ?? ['confirmed', 'waitlisted']);
  try {
    const regSnap = await getDocs(
      collection(db, EVENTS_COLLECTION, input.eventId, REGISTRATIONS_SUBCOLLECTION)
    );

    const targetUids = Array.from(
      new Set(
        regSnap.docs
          .map((d) => d.data() as RegistrationDocument)
          .filter(
            (reg) =>
              (reg.status === 'confirmed' || reg.status === 'waitlisted') &&
              allowedStatuses.has(reg.status) &&
              reg.uid !== input.excludeUid &&
              isSafeId(reg.uid)
          )
          .map((reg) => reg.uid)
      )
    );

    for (let i = 0; i < targetUids.length; i += BATCH_CHUNK_SIZE) {
      const chunk = targetUids.slice(i, i + BATCH_CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const uid of chunk) {
        const notifRef = doc(collection(db, NOTIFICATIONS_COLLECTION));
        batch.set(
          notifRef,
          buildNotificationPayload({
            uid,
            title: input.title,
            message: input.message,
            type: input.type,
            eventId: input.eventId,
            link: input.link,
            senderUid: input.senderUid,
            senderName: input.senderName,
          })
        );
      }
      await batch.commit();
    }

    return targetUids.length;
  } catch (err) {
    console.warn('Participant notification fan-out skipped:', err);
    return 0;
  }
}

/**
 * Toggles read state on a single notification belonging to the current user.
 */
export async function markNotificationRead(notifId: string, read = true): Promise<void> {
  const path = `${NOTIFICATIONS_COLLECTION}/${notifId}`;
  try {
    await updateDoc(doc(db, NOTIFICATIONS_COLLECTION, notifId), { read });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Marks all provided unread notifications as read in Firestore write batches.
 */
export async function markAllNotificationsRead(
  notifications: NotificationDocument[]
): Promise<number> {
  const unread = notifications.filter((n) => !n.read);
  if (unread.length === 0) return 0;

  try {
    for (let i = 0; i < unread.length; i += BATCH_CHUNK_SIZE) {
      const chunk = unread.slice(i, i + BATCH_CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const item of chunk) {
        batch.update(doc(db, NOTIFICATIONS_COLLECTION, item.id), { read: true });
      }
      await batch.commit();
    }
    return unread.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, NOTIFICATIONS_COLLECTION);
  }
}

/**
 * Deletes a notification belonging to the current user (or admin).
 */
export async function deleteNotification(notifId: string): Promise<void> {
  const path = `${NOTIFICATIONS_COLLECTION}/${notifId}`;
  try {
    await deleteDoc(doc(db, NOTIFICATIONS_COLLECTION, notifId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/**
 * Subscribes in real time to organizer announcements for an event.
 */
export function subscribeToEventAnnouncements(
  eventId: string,
  onData: (announcements: EventAnnouncementDocument[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = `${EVENTS_COLLECTION}/${eventId}/${ANNOUNCEMENTS_SUBCOLLECTION}`;
  const q = query(
    collection(db, EVENTS_COLLECTION, eventId, ANNOUNCEMENTS_SUBCOLLECTION),
    orderBy('createdAt', 'desc'),
    limit(50)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs.map((d) => ({
        ...(d.data() as Omit<EventAnnouncementDocument, 'id'>),
        id: d.id,
      }));
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(
          wrapped instanceof Error ? wrapped : new Error('Failed to load event announcements.')
        );
      }
    }
  );
}

/**
 * Publishes an organizer announcement on an event and delivers in-app notifications
 * to the targeted confirmed and/or waitlisted attendees.
 */
export async function publishEventAnnouncement(
  actor: UserDocument,
  event: EventDocument,
  input: PublishEventAnnouncementInput
): Promise<{ announcementId: string; recipientCount: number }> {
  const cleanTitle = input.title.trim().slice(0, 140);
  const cleanMessage = input.message.trim().slice(0, 2000);

  if (cleanTitle.length < 2) {
    throw new Error('Announcement title must be at least 2 characters.');
  }
  if (cleanMessage.length < 2) {
    throw new Error('Announcement message must be at least 2 characters.');
  }

  const targetStatuses: Array<'confirmed' | 'waitlisted'> =
    input.targetAudience === 'confirmed'
      ? ['confirmed']
      : input.targetAudience === 'waitlisted'
      ? ['waitlisted']
      : ['confirmed', 'waitlisted'];

  const announcementRef = doc(
    collection(db, EVENTS_COLLECTION, event.id, ANNOUNCEMENTS_SUBCOLLECTION)
  );
  const announcementPath = `${EVENTS_COLLECTION}/${event.id}/${ANNOUNCEMENTS_SUBCOLLECTION}/${announcementRef.id}`;

  try {
    const regSnap = await getDocs(
      collection(db, EVENTS_COLLECTION, event.id, REGISTRATIONS_SUBCOLLECTION)
    );
    const allowedSet = new Set(targetStatuses);

    const targetUids = Array.from(
      new Set(
        regSnap.docs
          .map((d) => d.data() as RegistrationDocument)
          .filter(
            (reg) =>
              (reg.status === 'confirmed' || reg.status === 'waitlisted') &&
              allowedSet.has(reg.status) &&
              isSafeId(reg.uid)
          )
          .map((reg) => reg.uid)
      )
    );

    const batch = writeBatch(db);
    batch.set(announcementRef, {
      eventId: event.id,
      title: cleanTitle,
      message: cleanMessage,
      targetAudience: input.targetAudience,
      recipientCount: targetUids.length,
      createdBy: actor.uid,
      createdByName: actor.name.trim().slice(0, 100) || 'Organizer',
      createdAt: serverTimestamp(),
    });
    await batch.commit();

    const notifTitle = `${event.title}: ${cleanTitle}`.slice(0, 140);
    const notifBody = cleanMessage.slice(0, 500);

    for (let i = 0; i < targetUids.length; i += BATCH_CHUNK_SIZE) {
      const chunk = targetUids.slice(i, i + BATCH_CHUNK_SIZE);
      const fanoutBatch = writeBatch(db);
      for (const uid of chunk) {
        const notifRef = doc(collection(db, NOTIFICATIONS_COLLECTION));
        fanoutBatch.set(
          notifRef,
          buildNotificationPayload({
            uid,
            title: notifTitle,
            message: notifBody,
            type: 'announcement',
            eventId: event.id,
            link: `/events/${event.id}`,
            senderUid: actor.uid,
            senderName: actor.name,
          })
        );
      }
      await fanoutBatch.commit();
    }

    await logNotificationAudit(
      actor.uid,
      'PUBLISH_EVENT_ANNOUNCEMENT',
      `${announcementPath} (${targetUids.length} recipients)`
    );

    return { announcementId: announcementRef.id, recipientCount: targetUids.length };
  } catch (error) {
    if (error instanceof Error && !error.message.includes('Missing or insufficient permissions')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.CREATE, announcementPath);
  }
}
