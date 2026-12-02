import type {
  AnnouncementAudience,
  EventAnnouncementDocument,
  NotificationDocument,
  NotificationType,
} from '../../../shared/types';

export type {
  AnnouncementAudience,
  EventAnnouncementDocument,
  NotificationDocument,
  NotificationType,
};

export type NotificationFilterTab =
  | 'all'
  | 'unread'
  | 'registration'
  | 'events'
  | 'announcements';

export interface CreateNotificationInput {
  uid: string;
  title?: string;
  message: string;
  type?: NotificationType;
  eventId?: string;
  link?: string;
  senderUid?: string;
  senderName?: string;
}

export interface NotifyEventParticipantsInput {
  eventId: string;
  title: string;
  message: string;
  type: NotificationType;
  link?: string;
  targetStatuses?: Array<'confirmed' | 'waitlisted'>;
  excludeUid?: string;
  senderUid?: string;
  senderName?: string;
}

export interface PublishEventAnnouncementInput {
  title: string;
  message: string;
  targetAudience: AnnouncementAudience;
}

export const NOTIFICATION_TYPE_LABELS: Record<NotificationType, string> = {
  registration: 'Registration',
  waitlist: 'Waitlist Update',
  event_status: 'Event Status',
  reschedule: 'Rescheduled',
  cancellation: 'Cancellation',
  announcement: 'Announcement',
  reminder: 'Reminder',
  certificate: 'Certificate Issued',
  poll: 'New Poll',
};

export const ANNOUNCEMENT_AUDIENCE_LABELS: Record<AnnouncementAudience, string> = {
  all_active: 'All Confirmed & Waitlisted',
  confirmed: 'Confirmed Attendees Only',
  waitlisted: 'Waitlisted Only',
};
