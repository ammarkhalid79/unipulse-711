import type { Timestamp } from 'firebase/firestore';
import type {
  EventDocument,
  PaymentStatus,
  RegistrationDocument,
  RegistrationStatus,
  RegistrationType,
  TeamMemberInfo,
  WaitlistEntryDocument,
} from '../../../shared/types';

export type {
  PaymentStatus,
  RegistrationDocument,
  RegistrationStatus,
  RegistrationType,
  TeamMemberInfo,
  WaitlistEntryDocument,
};

export interface TeamRegistrationMemberInput {
  name: string;
  email: string;
  department: string;
}

export interface RegisterForEventInput {
  registrationType: RegistrationType;
  teamName?: string;
  teamMembers?: TeamRegistrationMemberInput[];
  eligibilityConfirmed: boolean;
}

export interface EligibilityCheckResult {
  eligible: boolean;
  reasons: string[];
  requiresCustomConfirmation: boolean;
  registrationOpen: boolean;
  registrationClosedReason: string | null;
  cancellationAllowed: boolean;
  registrationDeadlineMs: number;
  cancellationDeadlineMs: number;
}

export interface OverlappingEventConflict {
  eventId: string;
  title: string;
  startTime: Timestamp;
  endTime: Timestamp;
  registrationStatus: RegistrationStatus;
}

export interface MyRegistrationItem {
  eventId: string;
  event: EventDocument;
  registration: RegistrationDocument;
  venueName: string;
  societyName: string;
  waitlistPosition: number | null;
  overlappingWith: OverlappingEventConflict[];
}
