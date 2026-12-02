import type {
  EventDocument,
  RegistrationDocument,
  SocietyDocument,
  UserDocument,
  VenueDocument,
} from '../../../shared/types';

export type {
  EventDocument,
  RegistrationDocument,
  SocietyDocument,
  UserDocument,
  VenueDocument,
};

export interface QrTicketPayload {
  v: 1;
  eventId: string;
  uid: string;
  token: string;
}

export type CheckInMethod = 'qr' | 'token' | 'manual';
export type CheckInOutcomeStatus = 'success' | 'duplicate' | 'invalid';

export interface CheckInResult {
  status: CheckInOutcomeStatus;
  message: string;
  method: CheckInMethod;
  attendeeName?: string;
  attendeeEmail?: string;
  attendeeDepartment?: string;
  registrationType?: 'individual' | 'team';
  teamName?: string;
  ticketToken?: string;
  checkedInAtLabel?: string;
  timestampLabel: string;
}

export interface StudentTicketBundle {
  event: EventDocument;
  registration: RegistrationDocument | null;
  venueName: string;
  venueLocation?: string;
  societyName: string;
}
