import type {
  AuditLogDocument,
  CertificateDocument,
  EventDocument,
  EventStatus,
  RegistrationDocument,
  RoleRequestDocument,
  SocietyDocument,
  UserDocument,
  UserRole,
  VenueDocument,
} from '../../../shared/types';

export type {
  AuditLogDocument,
  CertificateDocument,
  EventDocument,
  EventStatus,
  RegistrationDocument,
  RoleRequestDocument,
  SocietyDocument,
  UserDocument,
  UserRole,
  VenueDocument,
};

export type AdminTab = 'analytics' | 'users' | 'societies' | 'audit';

export type AnalyticsDateWindow = 'all' | '30d' | '90d' | '365d';

export interface EventMetricRow {
  eventId: string;
  title: string;
  category: string;
  status: EventStatus;
  societyId: string;
  societyName: string;
  venueId: string;
  venueName: string;
  startTimeMs: number;
  startDateLabel: string;
  capacity: number;
  confirmedCount: number;
  waitlistedCount: number;
  cancelledCount: number;
  totalActiveRegistrations: number;
  checkedInCount: number;
  attendanceRate: number;
  certificatesCount: number;
}

export interface CategoryMetric {
  category: string;
  eventsCount: number;
  confirmedCount: number;
  waitlistedCount: number;
  totalRegistrations: number;
  checkedInCount: number;
  attendanceRate: number;
}

export interface SocietyMetric {
  societyId: string;
  societyName: string;
  advisorUid: string;
  headUid: string;
  memberCount: number;
  eventsCount: number;
  confirmedCount: number;
  waitlistedCount: number;
  totalRegistrations: number;
  checkedInCount: number;
  attendanceRate: number;
}

export interface AdminTotals {
  totalEvents: number;
  activeEvents: number;
  completedEvents: number;
  pendingApprovalEvents: number;
  totalUsers: number;
  totalSocieties: number;
  totalVenues: number;
  totalConfirmed: number;
  totalWaitlisted: number;
  totalActiveRegistrations: number;
  totalCheckedIn: number;
  overallAttendanceRate: number;
  totalCertificates: number;
}

export interface AdminAnalyticsBundle {
  events: EventDocument[];
  societies: SocietyDocument[];
  venues: VenueDocument[];
  users: UserDocument[];
  certificates: CertificateDocument[];
  registrationsByEvent: Map<string, RegistrationDocument[]>;
  eventMetrics: EventMetricRow[];
  categoryMetrics: CategoryMetric[];
  societyMetrics: SocietyMetric[];
  totals: AdminTotals;
}

export interface SocietyFormInput {
  id?: string;
  name: string;
  description: string;
  advisorUid: string;
  headUid: string;
}
