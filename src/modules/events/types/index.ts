import type {
  EventDocument,
  EventEligibility,
  EventRegistrationMode,
  EventStatus,
  SocietyDocument,
  UserRole,
  VenueDocument,
} from '../../../shared/types';

export type {
  EventDocument,
  EventEligibility,
  EventRegistrationMode,
  EventStatus,
  SocietyDocument,
  VenueDocument,
};

export const EVENT_CATEGORIES = [
  'Tech & Computing',
  'Workshop',
  'Seminar',
  'Cultural',
  'Sports',
  'Career & Alumni',
  'Competition',
] as const;

export const DEPARTMENT_LIST = [
  'Computer Science',
  'Software Engineering',
  'Electrical Engineering',
  'Artificial Intelligence',
  'Data Science',
  'Business Administration',
  'Mathematics & Sciences',
] as const;

export const SEMESTER_NUMBERS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;

export const EVENT_STATUS_LABELS: Record<EventStatus, string> = {
  draft: 'Draft',
  submitted: 'Pending Approval',
  approved: 'Approved',
  published: 'Published',
  ongoing: 'Ongoing',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

export const VALID_STATUS_TRANSITIONS: Record<EventStatus, EventStatus[]> = {
  draft: ['submitted', 'cancelled'],
  submitted: ['approved', 'draft', 'cancelled'],
  approved: ['published', 'cancelled'],
  published: ['ongoing', 'cancelled'],
  ongoing: ['completed', 'cancelled'],
  completed: [],
  cancelled: [],
};

export function canTransitionEventStatus(
  from: EventStatus,
  to: EventStatus,
  role: UserRole
): boolean {
  if (!VALID_STATUS_TRANSITIONS[from]?.includes(to)) {
    return false;
  }

  // Only advisor or admin can approve a submitted event
  if (from === 'submitted' && to === 'approved') {
    return role === 'advisor' || role === 'admin';
  }

  // Organizer, advisor, or admin can manage all other valid lifecycle transitions
  return role === 'organizer' || role === 'advisor' || role === 'admin';
}

export interface EventFormInput {
  title: string;
  description: string;
  category: string;
  startTimeLocal: string; // Asia/Karachi "YYYY-MM-DDTHH:mm"
  endTimeLocal: string; // Asia/Karachi "YYYY-MM-DDTHH:mm"
  venueId: string;
  societyId: string;
  capacity: number;
  fee: number;
  status: 'draft' | 'submitted';
  eligibility: EventEligibility;
  posterUrl: string;
  registrationMode?: EventRegistrationMode;
  minTeamSize?: number;
  maxTeamSize?: number;
  registrationDeadlineLocal?: string;
  cancellationDeadlineLocal?: string;
  customEligibilityNote?: string;
}

export interface RescheduleEventInput {
  startTimeLocal: string;
  endTimeLocal: string;
  venueId: string;
}

export interface EventFilters {
  search: string;
  category: string;
  department: string;
  feeType: 'all' | 'free' | 'paid';
  datePreset: 'all' | 'today' | 'week' | 'month' | 'custom';
  customDate: string; // YYYY-MM-DD
  scope: 'public' | 'managed';
}
