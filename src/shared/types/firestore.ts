import type { Timestamp } from 'firebase/firestore';

export type UserRole = 'student' | 'organizer' | 'advisor' | 'admin';

export interface UserDocument {
  uid: string;
  name: string;
  email: string;
  role: UserRole;
  department: string;
  semester: number; // 1-12 for students; 0 for faculty/staff
  societyIds: string[];
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface SocietyDocument {
  id: string;
  name: string;
  advisorUid: string;
  headUid: string;
  description?: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface VenueDocument {
  id: string;
  name: string;
  capacity: number;
  facilities: string[];
  location?: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export type EventStatus =
  | 'draft'
  | 'submitted'
  | 'approved'
  | 'published'
  | 'ongoing'
  | 'completed'
  | 'cancelled';

export interface EventEligibility {
  departments: string[];
  semesters: number[];
}

export type EventRegistrationMode = 'individual' | 'team' | 'both';

export interface EventDocument {
  id: string;
  title: string;
  description: string;
  category: string;
  startTime: Timestamp;
  endTime: Timestamp;
  venueId: string;
  societyId: string;
  capacity: number;
  registeredCount: number;
  fee: number;
  status: EventStatus;
  eligibility: EventEligibility;
  posterUrl: string;
  createdBy: string;
  reviewComment?: string;
  reviewedBy?: string;
  reviewedAt?: Timestamp;
  registrationMode?: EventRegistrationMode;
  minTeamSize?: number;
  maxTeamSize?: number;
  registrationDeadline?: Timestamp;
  cancellationDeadline?: Timestamp;
  customEligibilityNote?: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export type RegistrationStatus = 'confirmed' | 'waitlisted' | 'cancelled';
export type PaymentStatus = 'free' | 'pending' | 'paid' | 'refunded';
export type RegistrationType = 'individual' | 'team';

export interface TeamMemberInfo {
  name: string;
  email: string;
  department?: string;
}

export interface RegistrationDocument {
  uid: string;
  eventId?: string;
  societyId?: string;
  attendeeName?: string;
  attendeeEmail?: string;
  attendeeDepartment?: string;
  attendeeSemester?: number;
  registrationType?: RegistrationType;
  teamName?: string;
  teamMembers?: TeamMemberInfo[];
  eligibilityConfirmed?: boolean;
  status: RegistrationStatus;
  ticketToken: string;
  checkedIn: boolean;
  checkedInAt?: Timestamp | null;
  checkedInBy?: string | null;
  paymentStatus: PaymentStatus;
  cancelledAt?: Timestamp | null;
  promotedAt?: Timestamp | null;
  createdAt: Timestamp;
  updatedAt?: Timestamp;
}

export interface WaitlistEntryDocument {
  uid: string;
  createdAt: Timestamp;
}

export interface FeedbackDocument {
  uid: string;
  eventId?: string;
  societyId?: string;
  attendeeName?: string;
  attendeeDepartment?: string;
  isAnonymous?: boolean;
  rating: number;
  comment: string;
  createdAt: Timestamp;
  updatedAt?: Timestamp;
}

export interface VenueSlotDocument {
  id: string; // {venueId}_{date}_{hour}
  eventId: string;
  venueId: string;
  date?: string; // YYYY-MM-DD in Asia/Karachi
  hour?: number; // 0-23 in Asia/Karachi
  eventTitle?: string;
  createdBy: string;
  createdAt: Timestamp;
}

export interface CertificateDocument {
  id: string;
  eventId: string;
  societyId?: string;
  uid: string;
  verifyCode: string;
  recipientName?: string;
  recipientDepartment?: string;
  eventTitle?: string;
  societyName?: string;
  venueName?: string;
  eventDateLabel?: string;
  issuedBy?: string;
  revoked?: boolean;
  issuedAt: Timestamp;
}

export type NotificationType =
  | 'registration'
  | 'waitlist'
  | 'event_status'
  | 'reschedule'
  | 'cancellation'
  | 'announcement'
  | 'reminder'
  | 'certificate'
  | 'poll';

export interface NotificationDocument {
  id: string;
  uid: string;
  title?: string;
  message: string;
  type?: NotificationType;
  eventId?: string;
  link?: string;
  senderUid?: string;
  senderName?: string;
  read: boolean;
  createdAt: Timestamp;
}

export type AnnouncementAudience = 'all_active' | 'confirmed' | 'waitlisted';

export interface EventAnnouncementDocument {
  id: string;
  eventId: string;
  title: string;
  message: string;
  targetAudience: AnnouncementAudience;
  recipientCount: number;
  createdBy: string;
  createdByName: string;
  createdAt: Timestamp;
}

export interface AuditLogDocument {
  id: string;
  actorUid: string;
  action: string;
  target: string;
  timestamp: Timestamp;
}

export interface AuthSettingsDocument {
  allowedDomains: string[];
  universityName: string;
  updatedBy: string;
  updatedAt: Timestamp;
}

export type RoleRequestStatus = 'pending' | 'approved' | 'rejected';

export interface RoleRequestDocument {
  uid: string;
  name: string;
  email: string;
  requestedRole: 'advisor' | 'admin';
  department: string;
  staffId: string;
  designation: string;
  status: RoleRequestStatus;
  reviewedBy?: string;
  reviewedAt?: Timestamp;
  reviewNote?: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface UserDirectoryDocument {
  uid: string;
  role: UserRole;
  department: string;
  semester: number;
  societyIds: string[];
  updatedAt: Timestamp;
}

export type PollStatus = 'open' | 'closed';
export type PollResultsVisibility = 'live' | 'after_close';
export type PollEligibilityMode = 'all' | 'departments' | 'semesters' | 'society';

export interface PollOption {
  id: string;
  title: string;
  description?: string;
}

export interface PollEligibility {
  mode: PollEligibilityMode;
  departments: string[];
  semesters: number[];
  societyId?: string;
}

export interface PollDocument {
  id: string;
  question: string;
  description?: string;
  options: PollOption[];
  optionCounts: Record<string, number>;
  totalVotes: number;
  startAt: Timestamp;
  closeAt: Timestamp;
  status: PollStatus;
  resultsVisibility: PollResultsVisibility;
  societyId?: string;
  eligibility: PollEligibility;
  createdBy: string;
  createdByName: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface PollVoteDocument {
  uid: string;
  pollId: string;
  optionId: string;
  comment?: string;
  voterName?: string;
  voterDepartment?: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

