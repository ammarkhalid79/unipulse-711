import type {
  CertificateDocument,
  EventDocument,
  FeedbackDocument,
  RegistrationDocument,
} from '../../../shared/types';

export type { CertificateDocument, FeedbackDocument };

export interface SubmitFeedbackInput {
  rating: number;
  comment: string;
  isAnonymous: boolean;
}

export interface RatingSummaryStats {
  totalResponses: number;
  averageRating: number;
  distribution: Record<1 | 2 | 3 | 4 | 5, number>;
}

export interface AttendedEventItem {
  eventId: string;
  event: EventDocument;
  registration: RegistrationDocument;
  venueName: string;
  societyName: string;
  feedback: FeedbackDocument | null;
  certificate: CertificateDocument | null;
  isEventEnded: boolean;
}
