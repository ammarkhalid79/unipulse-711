import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  where,
  type DocumentData,
  type DocumentReference,
} from 'firebase/firestore';
import { db } from '../../../shared/firebase';
import { computeHourlyVenueSlots } from '../../venues/services/venueService';
import type {
  AnnouncementAudience,
  EventStatus,
  PollEligibility,
  PollOption,
  PollResultsVisibility,
  PollStatus,
  UserDocument,
} from '../../../shared/types';

export type SeedOperationMode = 'seed' | 'delete';

export interface SeedProgressState {
  mode: SeedOperationMode;
  stepKey: string;
  label: string;
  current: number;
  total: number;
  message: string;
}

export interface SeedCollectionResult {
  key: string;
  collectionName: string;
  label: string;
  attempted: number;
  succeeded: number;
  failed: number;
  error: string | null;
}

export interface SeedRunSummary {
  mode: SeedOperationMode;
  startedAtMs: number;
  finishedAtMs: number;
  results: SeedCollectionResult[];
  totalSucceeded: number;
  totalFailed: number;
}

export const TEST_DATA_INVENTORY = [
  { key: 'societies', label: 'Societies', countLabel: '5' },
  { key: 'venues', label: 'Campus Venues', countLabel: '6' },
  { key: 'users', label: 'Test Student Profiles (+ Directory)', countLabel: '6' },
  { key: 'events', label: 'Events (all 7 statuses)', countLabel: '11' },
  { key: 'venueSlots', label: 'Venue Hourly Booking Slots', countLabel: '~23' },
  { key: 'registrations', label: 'Registrations & Waitlist', countLabel: '18 + 2' },
  { key: 'polls', label: 'Polls & Votes', countLabel: '2 + 12' },
  { key: 'announcements', label: 'Event Announcements', countLabel: '3' },
] as const;

const TEST_SOCIETY_IDS = [
  'test_soc_01',
  'test_soc_02',
  'test_soc_03',
  'test_soc_04',
  'test_soc_05',
] as const;

const TEST_VENUE_IDS = [
  'test_venue_01',
  'test_venue_02',
  'test_venue_03',
  'test_venue_04',
  'test_venue_05',
  'test_venue_06',
] as const;

const TEST_EVENT_IDS = [
  'test_event_01',
  'test_event_02',
  'test_event_03',
  'test_event_04',
  'test_event_05',
  'test_event_06',
  'test_event_07',
  'test_event_08',
  'test_event_09',
  'test_event_10',
  'test_event_11',
] as const;

const TEST_POLL_IDS = ['test_poll_01', 'test_poll_02'] as const;

const PKT_OFFSET_MS = 5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Returns a UTC Date matching (today in Asia/Karachi + dayOffset) at hourPkt:minutePkt PKT.
 */
function pktDateAtHour(dayOffset: number, hourPkt: number, minutePkt = 0): Date {
  const nowPkt = new Date(Date.now() + PKT_OFFSET_MS);
  const basePktUtcMs =
    Date.UTC(
      nowPkt.getUTCFullYear(),
      nowPkt.getUTCMonth(),
      nowPkt.getUTCDate(),
      hourPkt,
      minutePkt,
      0,
      0
    ) +
    dayOffset * DAY_MS;
  return new Date(basePktUtcMs - PKT_OFFSET_MS);
}

/**
 * Returns today's current PKT hour aligned to the hour boundary plus offsetHours.
 */
function pktTodayRelativeHour(offsetHours: number): Date {
  const nowPktMs = Date.now() + PKT_OFFSET_MS;
  const currentHourPktMs = Math.floor(nowPktMs / (60 * 60 * 1000)) * (60 * 60 * 1000);
  return new Date(currentHourPktMs - PKT_OFFSET_MS + offsetHours * 60 * 60 * 1000);
}

function extractExactError(err: unknown): string {
  if (err && typeof err === 'object') {
    const record = err as { code?: unknown; message?: unknown };
    const message = typeof record.message === 'string' ? record.message : String(err);
    if (typeof record.code === 'string' && !message.includes(record.code)) {
      return `[${record.code}] ${message}`;
    }
    return message;
  }
  return String(err);
}

async function upsertDocPreservingCreatedAt(
  ref: DocumentReference<DocumentData>,
  dataWithoutTimestamps: Record<string, unknown>,
  options?: { preserveOwnerFields?: boolean }
): Promise<void> {
  const snap = await getDoc(ref);
  if (snap.exists()) {
    const existing = snap.data();
    const payload: Record<string, unknown> = {
      ...dataWithoutTimestamps,
      createdAt: existing.createdAt ?? serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (options?.preserveOwnerFields) {
      if (typeof existing.createdBy === 'string') {
        payload.createdBy = existing.createdBy;
      }
      if (typeof existing.createdByName === 'string') {
        payload.createdByName = existing.createdByName;
      }
    }
    await setDoc(ref, payload);
  } else {
    await setDoc(ref, {
      ...dataWithoutTimestamps,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
}

interface SeedSocietySpec {
  id: string;
  name: string;
  description: string;
}

interface SeedVenueSpec {
  id: string;
  name: string;
  capacity: number;
  location: string;
  facilities: string[];
}

interface SeedStudentSpec {
  uid: string;
  name: string;
  email: string;
  department: string;
  semester: number;
  societyIds: string[];
}

interface SeedEventSpec {
  id: string;
  title: string;
  description: string;
  category: string;
  startDate: Date;
  endDate: Date;
  venueId: string;
  societyId: string;
  capacity: number;
  registeredCount: number;
  fee: number;
  status: EventStatus;
  departments: string[];
  semesters: number[];
  registrationMode: 'individual' | 'team' | 'both';
  minTeamSize?: number;
  maxTeamSize?: number;
  registrationDeadline?: Date;
  cancellationDeadline?: Date;
  customEligibilityNote?: string;
  reviewComment?: string;
  includeReviewMeta?: boolean;
  bookVenueSlots: boolean;
}

interface SeedRegistrationSpec {
  eventId: string;
  societyId: string;
  student: SeedStudentSpec;
  status: 'confirmed' | 'waitlisted';
  checkedIn: boolean;
  checkedInOffsetMinutes?: number;
  paymentStatus: 'free' | 'paid' | 'pending';
  ticketToken: string;
  registrationType: 'individual' | 'team';
  teamName?: string;
  teamMembers?: Array<{ name: string; email: string; department: string }>;
}

interface SeedPollSpec {
  id: string;
  question: string;
  description: string;
  options: PollOption[];
  optionCounts: Record<string, number>;
  totalVotes: number;
  startAt: Date;
  closeAt: Date;
  status: PollStatus;
  resultsVisibility: PollResultsVisibility;
  societyId: string;
  eligibility: PollEligibility;
}

interface SeedPollVoteSpec {
  pollId: string;
  student: SeedStudentSpec;
  optionId: string;
  comment: string;
}

interface SeedAnnouncementSpec {
  id: string;
  eventId: string;
  title: string;
  message: string;
  targetAudience: AnnouncementAudience;
  recipientCount: number;
}

function buildTestDataset(actor: UserDocument) {
  const societies: SeedSocietySpec[] = [
    {
      id: TEST_SOCIETY_IDS[0],
      name: 'ACM Student Chapter',
      description:
        'Flagship computing society hosting hackathons, algorithmic clinics, cloud workshops, and engineering career fairs.',
    },
    {
      id: TEST_SOCIETY_IDS[1],
      name: 'IEEE Engineering & Robotics Society',
      description:
        'Hardware innovation collective focused on embedded systems, autonomous robotics, and circuit prototyping.',
    },
    {
      id: TEST_SOCIETY_IDS[2],
      name: 'Dramatics & Performing Arts Club',
      description:
        'Campus theatre, acoustic evenings, and annual cultural showcase producer.',
    },
    {
      id: TEST_SOCIETY_IDS[3],
      name: 'Campus Literary & Debate Guild',
      description:
        'Parliamentary debate squad, Model UN delegation, and creative writing forum.',
    },
    {
      id: TEST_SOCIETY_IDS[4],
      name: 'Entrepreneurship & Innovation Forum',
      description:
        'Student founder network running venture pitch clinics, product sprints, and VC office hours.',
    },
  ];

  const venues: SeedVenueSpec[] = [
    {
      id: TEST_VENUE_IDS[0],
      name: 'Main Auditorium',
      capacity: 450,
      location: 'Academic Block A — Ground Floor',
      facilities: ['4K Laser Projector', 'Line-Array Audio', 'Stage Lighting', 'Livestream Rig'],
    },
    {
      id: TEST_VENUE_IDS[1],
      name: 'CS Seminar Hall B-204',
      capacity: 120,
      location: 'Computer Science Wing — 2nd Floor',
      facilities: ['Dual Projectors', 'Wireless Mics', 'Climate Control', 'Glass Whiteboard'],
    },
    {
      id: TEST_VENUE_IDS[2],
      name: 'Innovation & Maker Lab',
      capacity: 60,
      location: 'Engineering Complex — Mezzanine',
      facilities: ['Workstations', 'High-Speed Wi-Fi', 'Soldering Stations', 'Smart Display'],
    },
    {
      id: TEST_VENUE_IDS[3],
      name: 'Central Amphitheatre',
      capacity: 600,
      location: 'Main Quadrangle Lawn',
      facilities: ['Open-Air Stage', 'PA System', 'Event Floodlights'],
    },
    {
      id: TEST_VENUE_IDS[4],
      name: 'Executive Boardroom E-101',
      capacity: 35,
      location: 'Governance & Admin Block',
      facilities: ['Conference Audio', '85-inch 4K Display', 'Video Conferencing'],
    },
    {
      id: TEST_VENUE_IDS[5],
      name: 'Sports Complex Indoor Arena',
      capacity: 300,
      location: 'Athletics Pavilion',
      facilities: ['Digital Scoreboard', 'PA System', 'First Aid Station', 'Bleacher Seating'],
    },
  ];

  const students: SeedStudentSpec[] = [
    {
      uid: 'test_student_01',
      name: 'Ayesha Khan',
      email: 'ayesha.khan.test@unipulse.edu.pk',
      department: 'Computer Science',
      semester: 6,
      societyIds: ['test_soc_01', 'test_soc_05'],
    },
    {
      uid: 'test_student_02',
      name: 'Bilal Ahmed',
      email: 'bilal.ahmed.test@unipulse.edu.pk',
      department: 'Software Engineering',
      semester: 4,
      societyIds: ['test_soc_01', 'test_soc_02'],
    },
    {
      uid: 'test_student_03',
      name: 'Zainab Fatima',
      email: 'zainab.fatima.test@unipulse.edu.pk',
      department: 'Artificial Intelligence',
      semester: 7,
      societyIds: ['test_soc_02', 'test_soc_04'],
    },
    {
      uid: 'test_student_04',
      name: 'Hamza Tariq',
      email: 'hamza.tariq.test@unipulse.edu.pk',
      department: 'Electrical Engineering',
      semester: 5,
      societyIds: ['test_soc_02'],
    },
    {
      uid: 'test_student_05',
      name: 'Sanaullah Malik',
      email: 'sanaullah.malik.test@unipulse.edu.pk',
      department: 'Business Administration',
      semester: 3,
      societyIds: ['test_soc_03', 'test_soc_05'],
    },
    {
      uid: 'test_student_06',
      name: 'Hira Nadeem',
      email: 'hira.nadeem.test@unipulse.edu.pk',
      department: 'Data Science',
      semester: 8,
      societyIds: ['test_soc_01', 'test_soc_04'],
    },
  ];

  const events: SeedEventSpec[] = [
    {
      id: TEST_EVENT_IDS[0],
      title: 'National Collegiate Hackathon Briefing & Team Mixer',
      description:
        'Kick-off briefing for the annual 24-hour campus hackathon. Form cross-disciplinary squads, review cloud & AI tracks, and claim sponsor API credits.',
      category: 'Technology',
      startDate: pktDateAtHour(3, 10, 0),
      endDate: pktDateAtHour(3, 13, 0),
      venueId: TEST_VENUE_IDS[0],
      societyId: TEST_SOCIETY_IDS[0],
      capacity: 120,
      registeredCount: 4,
      fee: 0,
      status: 'published',
      departments: [],
      semesters: [],
      registrationMode: 'both',
      minTeamSize: 2,
      maxTeamSize: 4,
      registrationDeadline: pktDateAtHour(2, 23, 0),
      cancellationDeadline: pktDateAtHour(2, 18, 0),
      customEligibilityNote: 'Open to all undergraduate and graduate teams.',
      reviewComment: 'Approved for Main Auditorium with AV support.',
      includeReviewMeta: true,
      bookVenueSlots: true,
    },
    {
      id: TEST_EVENT_IDS[1],
      title: 'Edge AI & Embedded Robotics Bootcamp',
      description:
        'Hands-on hardware and computer vision sprint deploying quantized neural networks onto microcontroller kits. Limited bench capacity with live waitlist.',
      category: 'Workshop',
      startDate: pktDateAtHour(5, 14, 0),
      endDate: pktDateAtHour(5, 16, 0),
      venueId: TEST_VENUE_IDS[1],
      societyId: TEST_SOCIETY_IDS[1],
      capacity: 3,
      registeredCount: 3,
      fee: 500,
      status: 'published',
      departments: ['Computer Science', 'Software Engineering', 'Artificial Intelligence', 'Electrical Engineering', 'Data Science'],
      semesters: [],
      registrationMode: 'individual',
      registrationDeadline: pktDateAtHour(4, 22, 0),
      cancellationDeadline: pktDateAtHour(4, 15, 0),
      customEligibilityNote: 'Participants must bring a laptop with Python 3.11+ installed.',
      reviewComment: 'Approved; hardware kit allocation verified.',
      includeReviewMeta: true,
      bookVenueSlots: true,
    },
    {
      id: TEST_EVENT_IDS[2],
      title: 'Annual Inter-Departmental Theatre & Acoustic Night',
      description:
        'Evening showcase featuring two original one-act plays, acoustic ensemble performances, and spoken-word sets at the Central Amphitheatre.',
      category: 'Cultural',
      startDate: pktDateAtHour(7, 16, 0),
      endDate: pktDateAtHour(7, 19, 0),
      venueId: TEST_VENUE_IDS[3],
      societyId: TEST_SOCIETY_IDS[2],
      capacity: 350,
      registeredCount: 2,
      fee: 300,
      status: 'published',
      departments: [],
      semesters: [],
      registrationMode: 'individual',
      registrationDeadline: pktDateAtHour(7, 12, 0),
      cancellationDeadline: pktDateAtHour(6, 18, 0),
      reviewComment: 'Approved with outdoor lighting & security clearance.',
      includeReviewMeta: true,
      bookVenueSlots: true,
    },
    {
      id: TEST_EVENT_IDS[3],
      title: 'Founder Fireside & Live Pitch Clinic',
      description:
        'Live founder office hours and 3-minute deck teardowns led by alumni SaaS operators and campus venture mentors.',
      category: 'Entrepreneurship',
      startDate: pktTodayRelativeHour(-1),
      endDate: pktTodayRelativeHour(2),
      venueId: TEST_VENUE_IDS[2],
      societyId: TEST_SOCIETY_IDS[4],
      capacity: 60,
      registeredCount: 3,
      fee: 0,
      status: 'ongoing',
      departments: [],
      semesters: [],
      registrationMode: 'individual',
      reviewComment: 'Cleared for live session.',
      includeReviewMeta: true,
      bookVenueSlots: true,
    },
    {
      id: TEST_EVENT_IDS[4],
      title: 'Full-Stack Cloud Architecture Workshop',
      description:
        'Deep-dive lab covering serverless APIs, real-time Firestore security rules, CI/CD pipelines, and observability.',
      category: 'Academic',
      startDate: pktDateAtHour(-4, 11, 0),
      endDate: pktDateAtHour(-4, 14, 0),
      venueId: TEST_VENUE_IDS[1],
      societyId: TEST_SOCIETY_IDS[0],
      capacity: 100,
      registeredCount: 4,
      fee: 0,
      status: 'completed',
      departments: [],
      semesters: [],
      registrationMode: 'individual',
      reviewComment: 'Completed successfully; certificates unlocked for checked-in students.',
      includeReviewMeta: true,
      bookVenueSlots: true,
    },
    {
      id: TEST_EVENT_IDS[5],
      title: 'All-Pakistan Parliamentary Debate Championship',
      description:
        'Three-round British Parliamentary debate invitational bringing together university speakers across policy, ethics, and tech governance motions.',
      category: 'Literary',
      startDate: pktDateAtHour(-9, 15, 0),
      endDate: pktDateAtHour(-9, 18, 0),
      venueId: TEST_VENUE_IDS[0],
      societyId: TEST_SOCIETY_IDS[3],
      capacity: 250,
      registeredCount: 3,
      fee: 250,
      status: 'completed',
      departments: [],
      semesters: [],
      registrationMode: 'individual',
      reviewComment: 'Finals concluded; adjudication records archived.',
      includeReviewMeta: true,
      bookVenueSlots: true,
    },
    {
      id: TEST_EVENT_IDS[6],
      title: 'Venture Capital Term Sheets & Valuation Lab',
      description:
        'Interactive cap-table and dilution modeling seminar for senior capstone startups preparing seed accelerator applications.',
      category: 'Seminar',
      startDate: pktDateAtHour(10, 10, 0),
      endDate: pktDateAtHour(10, 12, 0),
      venueId: TEST_VENUE_IDS[4],
      societyId: TEST_SOCIETY_IDS[4],
      capacity: 35,
      registeredCount: 0,
      fee: 0,
      status: 'submitted',
      departments: ['Business Administration', 'Computer Science', 'Software Engineering'],
      semesters: [5, 6, 7, 8],
      registrationMode: 'individual',
      includeReviewMeta: false,
      bookVenueSlots: true,
    },
    {
      id: TEST_EVENT_IDS[7],
      title: 'Autonomous Rover Track Trials',
      description:
        'Time-trial qualifying runs for line-following and obstacle-avoidance rovers built by IEEE student squads.',
      category: 'Competition',
      startDate: pktDateAtHour(12, 14, 0),
      endDate: pktDateAtHour(12, 17, 0),
      venueId: TEST_VENUE_IDS[5],
      societyId: TEST_SOCIETY_IDS[1],
      capacity: 200,
      registeredCount: 0,
      fee: 400,
      status: 'submitted',
      departments: [],
      semesters: [],
      registrationMode: 'team',
      minTeamSize: 2,
      maxTeamSize: 5,
      includeReviewMeta: false,
      bookVenueSlots: true,
    },
    {
      id: TEST_EVENT_IDS[8],
      title: 'Open Source Security & CTF Qualifiers',
      description:
        'Capture-the-Flag cybersecurity qualifier featuring web exploitation, cryptography, and reverse-engineering challenges.',
      category: 'Technology',
      startDate: pktDateAtHour(14, 11, 0),
      endDate: pktDateAtHour(14, 13, 0),
      venueId: TEST_VENUE_IDS[1],
      societyId: TEST_SOCIETY_IDS[0],
      capacity: 90,
      registeredCount: 0,
      fee: 0,
      status: 'approved',
      departments: [],
      semesters: [],
      registrationMode: 'both',
      minTeamSize: 1,
      maxTeamSize: 3,
      reviewComment: 'Approved by faculty advisor; ready to publish.',
      includeReviewMeta: true,
      bookVenueSlots: true,
    },
    {
      id: TEST_EVENT_IDS[9],
      title: 'Spring Poetry & Qawwali Showcase',
      description:
        'Draft proposal for an evening cultural recital and student poetry mushaira featuring classic and contemporary compositions.',
      category: 'Cultural',
      startDate: pktDateAtHour(18, 15, 0),
      endDate: pktDateAtHour(18, 17, 0),
      venueId: TEST_VENUE_IDS[3],
      societyId: TEST_SOCIETY_IDS[2],
      capacity: 400,
      registeredCount: 0,
      fee: 200,
      status: 'draft',
      departments: [],
      semesters: [],
      registrationMode: 'individual',
      includeReviewMeta: false,
      bookVenueSlots: false,
    },
    {
      id: TEST_EVENT_IDS[10],
      title: 'Model UN Diplomacy Simulation (Postponed)',
      description:
        'Crisis committee simulation postponed to next semester due to overlapping departmental midterm schedules.',
      category: 'Literary',
      startDate: pktDateAtHour(20, 10, 0),
      endDate: pktDateAtHour(20, 12, 0),
      venueId: TEST_VENUE_IDS[2],
      societyId: TEST_SOCIETY_IDS[3],
      capacity: 50,
      registeredCount: 0,
      fee: 0,
      status: 'cancelled',
      departments: [],
      semesters: [],
      registrationMode: 'individual',
      reviewComment: 'Cancelled during mid-term examination conflict window.',
      includeReviewMeta: true,
      bookVenueSlots: false,
    },
  ];

  const registrations: SeedRegistrationSpec[] = [
    // Event 01 (published, cap 120, 4 confirmed)
    {
      eventId: TEST_EVENT_IDS[0],
      societyId: TEST_SOCIETY_IDS[0],
      student: students[0],
      status: 'confirmed',
      checkedIn: false,
      paymentStatus: 'free',
      ticketToken: 'test_tkt_e01_s01',
      registrationType: 'team',
      teamName: 'Karachi Cloud Ninjas',
      teamMembers: [
        { name: 'Bilal Ahmed', email: 'bilal.ahmed.test@unipulse.edu.pk', department: 'Software Engineering' },
      ],
    },
    {
      eventId: TEST_EVENT_IDS[0],
      societyId: TEST_SOCIETY_IDS[0],
      student: students[1],
      status: 'confirmed',
      checkedIn: false,
      paymentStatus: 'free',
      ticketToken: 'test_tkt_e01_s02',
      registrationType: 'individual',
    },
    {
      eventId: TEST_EVENT_IDS[0],
      societyId: TEST_SOCIETY_IDS[0],
      student: students[2],
      status: 'confirmed',
      checkedIn: false,
      paymentStatus: 'free',
      ticketToken: 'test_tkt_e01_s03',
      registrationType: 'individual',
    },
    {
      eventId: TEST_EVENT_IDS[0],
      societyId: TEST_SOCIETY_IDS[0],
      student: students[3],
      status: 'confirmed',
      checkedIn: false,
      paymentStatus: 'free',
      ticketToken: 'test_tkt_e01_s04',
      registrationType: 'individual',
    },

    // Event 02 (published, cap 3, 3 confirmed + 2 waitlisted)
    {
      eventId: TEST_EVENT_IDS[1],
      societyId: TEST_SOCIETY_IDS[1],
      student: students[0],
      status: 'confirmed',
      checkedIn: false,
      paymentStatus: 'paid',
      ticketToken: 'test_tkt_e02_s01',
      registrationType: 'individual',
    },
    {
      eventId: TEST_EVENT_IDS[1],
      societyId: TEST_SOCIETY_IDS[1],
      student: students[1],
      status: 'confirmed',
      checkedIn: false,
      paymentStatus: 'paid',
      ticketToken: 'test_tkt_e02_s02',
      registrationType: 'individual',
    },
    {
      eventId: TEST_EVENT_IDS[1],
      societyId: TEST_SOCIETY_IDS[1],
      student: students[2],
      status: 'confirmed',
      checkedIn: false,
      paymentStatus: 'pending',
      ticketToken: 'test_tkt_e02_s03',
      registrationType: 'individual',
    },
    {
      eventId: TEST_EVENT_IDS[1],
      societyId: TEST_SOCIETY_IDS[1],
      student: students[3],
      status: 'waitlisted',
      checkedIn: false,
      paymentStatus: 'pending',
      ticketToken: 'test_tkt_e02_s04',
      registrationType: 'individual',
    },
    {
      eventId: TEST_EVENT_IDS[1],
      societyId: TEST_SOCIETY_IDS[1],
      student: students[5],
      status: 'waitlisted',
      checkedIn: false,
      paymentStatus: 'pending',
      ticketToken: 'test_tkt_e02_s06',
      registrationType: 'individual',
    },

    // Event 03 (published, cap 350, 2 confirmed)
    {
      eventId: TEST_EVENT_IDS[2],
      societyId: TEST_SOCIETY_IDS[2],
      student: students[2],
      status: 'confirmed',
      checkedIn: false,
      paymentStatus: 'paid',
      ticketToken: 'test_tkt_e03_s03',
      registrationType: 'individual',
    },
    {
      eventId: TEST_EVENT_IDS[2],
      societyId: TEST_SOCIETY_IDS[2],
      student: students[4],
      status: 'confirmed',
      checkedIn: false,
      paymentStatus: 'paid',
      ticketToken: 'test_tkt_e03_s05',
      registrationType: 'individual',
    },

    // Event 04 (ongoing, cap 60, 3 confirmed, 2 checked in)
    {
      eventId: TEST_EVENT_IDS[3],
      societyId: TEST_SOCIETY_IDS[4],
      student: students[0],
      status: 'confirmed',
      checkedIn: true,
      checkedInOffsetMinutes: -20,
      paymentStatus: 'free',
      ticketToken: 'test_tkt_e04_s01',
      registrationType: 'individual',
    },
    {
      eventId: TEST_EVENT_IDS[3],
      societyId: TEST_SOCIETY_IDS[4],
      student: students[4],
      status: 'confirmed',
      checkedIn: true,
      checkedInOffsetMinutes: -12,
      paymentStatus: 'free',
      ticketToken: 'test_tkt_e04_s05',
      registrationType: 'individual',
    },
    {
      eventId: TEST_EVENT_IDS[3],
      societyId: TEST_SOCIETY_IDS[4],
      student: students[5],
      status: 'confirmed',
      checkedIn: false,
      paymentStatus: 'free',
      ticketToken: 'test_tkt_e04_s06',
      registrationType: 'individual',
    },

    // Event 05 (completed, cap 100, 4 confirmed, 3 checked in)
    {
      eventId: TEST_EVENT_IDS[4],
      societyId: TEST_SOCIETY_IDS[0],
      student: students[0],
      status: 'confirmed',
      checkedIn: true,
      checkedInOffsetMinutes: -4 * 24 * 60,
      paymentStatus: 'free',
      ticketToken: 'test_tkt_e05_s01',
      registrationType: 'individual',
    },
    {
      eventId: TEST_EVENT_IDS[4],
      societyId: TEST_SOCIETY_IDS[0],
      student: students[1],
      status: 'confirmed',
      checkedIn: true,
      checkedInOffsetMinutes: -4 * 24 * 60 + 5,
      paymentStatus: 'free',
      ticketToken: 'test_tkt_e05_s02',
      registrationType: 'individual',
    },
    {
      eventId: TEST_EVENT_IDS[4],
      societyId: TEST_SOCIETY_IDS[0],
      student: students[2],
      status: 'confirmed',
      checkedIn: true,
      checkedInOffsetMinutes: -4 * 24 * 60 + 8,
      paymentStatus: 'free',
      ticketToken: 'test_tkt_e05_s03',
      registrationType: 'individual',
    },
    {
      eventId: TEST_EVENT_IDS[4],
      societyId: TEST_SOCIETY_IDS[0],
      student: students[5],
      status: 'confirmed',
      checkedIn: false,
      paymentStatus: 'free',
      ticketToken: 'test_tkt_e05_s06',
      registrationType: 'individual',
    },

    // Event 06 (completed, cap 250, 3 confirmed, 3 checked in)
    {
      eventId: TEST_EVENT_IDS[5],
      societyId: TEST_SOCIETY_IDS[3],
      student: students[2],
      status: 'confirmed',
      checkedIn: true,
      checkedInOffsetMinutes: -9 * 24 * 60,
      paymentStatus: 'paid',
      ticketToken: 'test_tkt_e06_s03',
      registrationType: 'individual',
    },
    {
      eventId: TEST_EVENT_IDS[5],
      societyId: TEST_SOCIETY_IDS[3],
      student: students[3],
      status: 'confirmed',
      checkedIn: true,
      checkedInOffsetMinutes: -9 * 24 * 60 + 4,
      paymentStatus: 'paid',
      ticketToken: 'test_tkt_e06_s04',
      registrationType: 'individual',
    },
    {
      eventId: TEST_EVENT_IDS[5],
      societyId: TEST_SOCIETY_IDS[3],
      student: students[5],
      status: 'confirmed',
      checkedIn: true,
      checkedInOffsetMinutes: -9 * 24 * 60 + 10,
      paymentStatus: 'paid',
      ticketToken: 'test_tkt_e06_s06',
      registrationType: 'individual',
    },
  ];

  const polls: SeedPollSpec[] = [
    {
      id: TEST_POLL_IDS[0],
      question: 'Which flagship technical workshop should ACM host next month?',
      description:
        'Help ACM Student Chapter prioritize lab equipment and industry mentors for our next hands-on engineering bootcamp.',
      options: [
        {
          id: 'opt_1',
          title: 'Distributed Systems & Kubernetes Lab',
          description: 'Container orchestration, observability, and zero-downtime rollouts.',
        },
        {
          id: 'opt_2',
          title: 'Applied Generative AI Engineering',
          description: 'Tool calling, retrieval pipelines, and structured evaluation.',
        },
        {
          id: 'opt_3',
          title: 'Web Security & Penetration Testing',
          description: 'OWASP Top 10 exploit mitigation and live CTF walkthroughs.',
        },
      ],
      optionCounts: { opt_1: 2, opt_2: 3, opt_3: 1 },
      totalVotes: 6,
      startAt: pktDateAtHour(-2, 9, 0),
      closeAt: pktDateAtHour(10, 22, 0),
      status: 'open',
      resultsVisibility: 'live',
      societyId: TEST_SOCIETY_IDS[0],
      eligibility: {
        mode: 'all',
        departments: [],
        semesters: [],
      },
    },
    {
      id: TEST_POLL_IDS[1],
      question: 'Select the keynote theme for Campus Innovation Week',
      description:
        'Closed campus-wide poll selecting the headline track for the Entrepreneurship & Innovation Forum flagship summit.',
      options: [
        {
          id: 'opt_1',
          title: 'Campus SaaS & Student Startups',
          description: 'Building profitable B2B products from dorm rooms.',
        },
        {
          id: 'opt_2',
          title: 'ClimateTech & Sustainable Engineering',
          description: 'Smart grids, water analytics, and clean hardware.',
        },
        {
          id: 'opt_3',
          title: 'Fintech & Digital Payments',
          description: 'Merchant tooling and financial inclusion APIs.',
        },
      ],
      optionCounts: { opt_1: 4, opt_2: 1, opt_3: 1 },
      totalVotes: 6,
      startAt: pktDateAtHour(-10, 9, 0),
      closeAt: pktDateAtHour(-1, 20, 0),
      status: 'closed',
      resultsVisibility: 'after_close',
      societyId: TEST_SOCIETY_IDS[4],
      eligibility: {
        mode: 'all',
        departments: [],
        semesters: [],
      },
    },
  ];

  const pollVotes: SeedPollVoteSpec[] = [
    // Poll 1 (opt_1: 2, opt_2: 3, opt_3: 1)
    {
      pollId: TEST_POLL_IDS[0],
      student: students[0],
      optionId: 'opt_2',
      comment: 'Would love a hands-on evaluation harness workshop.',
    },
    {
      pollId: TEST_POLL_IDS[0],
      student: students[1],
      optionId: 'opt_1',
      comment: 'Kubernetes deployment labs would help our capstone project.',
    },
    {
      pollId: TEST_POLL_IDS[0],
      student: students[2],
      optionId: 'opt_2',
      comment: 'Applied AI engineering gets my vote.',
    },
    {
      pollId: TEST_POLL_IDS[0],
      student: students[3],
      optionId: 'opt_3',
      comment: 'Looking forward to live CTF security exercises.',
    },
    {
      pollId: TEST_POLL_IDS[0],
      student: students[4],
      optionId: 'opt_2',
      comment: '',
    },
    {
      pollId: TEST_POLL_IDS[0],
      student: students[5],
      optionId: 'opt_1',
      comment: 'Observability and cluster debugging is super useful.',
    },

    // Poll 2 (opt_1: 4, opt_2: 1, opt_3: 1)
    {
      pollId: TEST_POLL_IDS[1],
      student: students[0],
      optionId: 'opt_1',
      comment: 'Student SaaS founder panels are always packed.',
    },
    {
      pollId: TEST_POLL_IDS[1],
      student: students[1],
      optionId: 'opt_1',
      comment: '',
    },
    {
      pollId: TEST_POLL_IDS[1],
      student: students[2],
      optionId: 'opt_1',
      comment: 'Excited for SaaS GTM mentorship.',
    },
    {
      pollId: TEST_POLL_IDS[1],
      student: students[3],
      optionId: 'opt_2',
      comment: 'Clean energy hardware prototypes deserve a spotlight.',
    },
    {
      pollId: TEST_POLL_IDS[1],
      student: students[4],
      optionId: 'opt_3',
      comment: 'Fintech track aligns well with our finance society.',
    },
    {
      pollId: TEST_POLL_IDS[1],
      student: students[5],
      optionId: 'opt_1',
      comment: '',
    },
  ];

  const announcements: SeedAnnouncementSpec[] = [
    {
      id: 'test_ann_01',
      eventId: TEST_EVENT_IDS[0],
      title: 'Team Formation & API Credits Guide',
      message:
        'Please bring your student ID card for QR check-in at Main Auditorium Gate 2. Solo registrants will be matched into balanced 3-4 member hackathon squads during the first 30 minutes.',
      targetAudience: 'all_active',
      recipientCount: 4,
    },
    {
      id: 'test_ann_02',
      eventId: TEST_EVENT_IDS[1],
      title: 'Pre-Session Setup: Python 3.11+ & Edge SDK',
      message:
        'Confirmed bench attendees: please install Python 3.11+ and Docker Desktop ahead of the session so we can flash the microcontroller kits immediately at 2:00 PM PKT.',
      targetAudience: 'confirmed',
      recipientCount: 3,
    },
    {
      id: 'test_ann_03',
      eventId: TEST_EVENT_IDS[3],
      title: 'Pitch Deck Queue & Check-In Desk Open',
      message:
        'Doors at Innovation & Maker Lab are open! Present your digital QR ticket at the entrance desk to lock your 3-minute live pitch slot.',
      targetAudience: 'confirmed',
      recipientCount: 3,
    },
  ];

  const venueSlots = events
    .filter((ev) => ev.bookVenueSlots)
    .flatMap((ev) =>
      computeHourlyVenueSlots(ev.venueId, ev.startDate, ev.endDate).map((spec) => ({
        ...spec,
        eventId: ev.id,
        eventTitle: ev.title,
      }))
    );

  return {
    societies,
    venues,
    students,
    events,
    venueSlots,
    registrations,
    polls,
    pollVotes,
    announcements,
  };
}

export async function loadTestData(
  actor: UserDocument,
  onProgress: (state: SeedProgressState) => void
): Promise<SeedRunSummary> {
  const startedAtMs = Date.now();
  const dataset = buildTestDataset(actor);
  const results: SeedCollectionResult[] = [];

  // 1. Societies (5)
  {
    const label = 'Creating societies...';
    const items = dataset.societies;
    let succeeded = 0;
    let failed = 0;
    let errorMsg: string | null = null;

    for (let i = 0; i < items.length; i += 1) {
      const soc = items[i];
      onProgress({
        mode: 'seed',
        stepKey: 'societies',
        label,
        current: i + 1,
        total: items.length,
        message: `${label} ${i + 1}/${items.length}`,
      });
      try {
        await upsertDocPreservingCreatedAt(doc(db, 'societies', soc.id), {
          name: soc.name,
          advisorUid: actor.uid,
          headUid: actor.uid,
          description: soc.description,
          isTestData: true,
        });
        succeeded += 1;
      } catch (err) {
        failed += 1;
        if (!errorMsg) errorMsg = extractExactError(err);
      }
    }

    results.push({
      key: 'societies',
      collectionName: 'societies',
      label: 'Societies',
      attempted: items.length,
      succeeded,
      failed,
      error: errorMsg,
    });
  }

  // 2. Venues (6)
  {
    const label = 'Creating venues...';
    const items = dataset.venues;
    let succeeded = 0;
    let failed = 0;
    let errorMsg: string | null = null;

    for (let i = 0; i < items.length; i += 1) {
      const venue = items[i];
      onProgress({
        mode: 'seed',
        stepKey: 'venues',
        label,
        current: i + 1,
        total: items.length,
        message: `${label} ${i + 1}/${items.length}`,
      });
      try {
        await upsertDocPreservingCreatedAt(doc(db, 'venues', venue.id), {
          name: venue.name,
          capacity: venue.capacity,
          facilities: venue.facilities,
          location: venue.location,
          isTestData: true,
        });
        succeeded += 1;
      } catch (err) {
        failed += 1;
        if (!errorMsg) errorMsg = extractExactError(err);
      }
    }

    results.push({
      key: 'venues',
      collectionName: 'venues',
      label: 'Campus Venues',
      attempted: items.length,
      succeeded,
      failed,
      error: errorMsg,
    });
  }

  // 3. Test Student Profiles (users, 6)
  {
    const label = 'Creating student profiles...';
    const items = dataset.students;
    let succeeded = 0;
    let failed = 0;
    let errorMsg: string | null = null;

    for (let i = 0; i < items.length; i += 1) {
      const student = items[i];
      onProgress({
        mode: 'seed',
        stepKey: 'users',
        label,
        current: i + 1,
        total: items.length,
        message: `${label} ${i + 1}/${items.length}`,
      });
      try {
        await upsertDocPreservingCreatedAt(doc(db, 'users', student.uid), {
          uid: student.uid,
          name: student.name,
          email: student.email,
          role: 'student',
          department: student.department,
          semester: student.semester,
          societyIds: student.societyIds,
          isTestData: true,
        });
        succeeded += 1;
      } catch (err) {
        failed += 1;
        if (!errorMsg) errorMsg = extractExactError(err);
      }
    }

    results.push({
      key: 'users',
      collectionName: 'users',
      label: 'Test Student Profiles',
      attempted: items.length,
      succeeded,
      failed,
      error: errorMsg,
    });
  }

  // 4. User Directory (6)
  {
    const label = 'Creating user directory entries...';
    const items = dataset.students;
    let succeeded = 0;
    let failed = 0;
    let errorMsg: string | null = null;

    for (let i = 0; i < items.length; i += 1) {
      const student = items[i];
      onProgress({
        mode: 'seed',
        stepKey: 'userDirectory',
        label,
        current: i + 1,
        total: items.length,
        message: `${label} ${i + 1}/${items.length}`,
      });
      try {
        await setDoc(doc(db, 'userDirectory', student.uid), {
          uid: student.uid,
          role: 'student',
          department: student.department,
          semester: student.semester,
          societyIds: student.societyIds,
          isTestData: true,
          updatedAt: serverTimestamp(),
        });
        succeeded += 1;
      } catch (err) {
        failed += 1;
        if (!errorMsg) errorMsg = extractExactError(err);
      }
    }

    results.push({
      key: 'userDirectory',
      collectionName: 'userDirectory',
      label: 'User Eligibility Directory',
      attempted: items.length,
      succeeded,
      failed,
      error: errorMsg,
    });
  }

  // 5. Events (11 across all 7 statuses)
  {
    const label = 'Creating events...';
    const items = dataset.events;
    let succeeded = 0;
    let failed = 0;
    let errorMsg: string | null = null;

    for (let i = 0; i < items.length; i += 1) {
      const ev = items[i];
      onProgress({
        mode: 'seed',
        stepKey: 'events',
        label,
        current: i + 1,
        total: items.length,
        message: `${label} ${i + 1}/${items.length}`,
      });
      try {
        const payload: Record<string, unknown> = {
          title: ev.title,
          description: ev.description,
          category: ev.category,
          startTime: Timestamp.fromDate(ev.startDate),
          endTime: Timestamp.fromDate(ev.endDate),
          venueId: ev.venueId,
          societyId: ev.societyId,
          capacity: ev.capacity,
          registeredCount: ev.registeredCount,
          fee: ev.fee,
          status: ev.status,
          eligibility: {
            departments: ev.departments,
            semesters: ev.semesters,
          },
          posterUrl: '',
          createdBy: actor.uid,
          registrationMode: ev.registrationMode,
          isTestData: true,
        };

        if (typeof ev.minTeamSize === 'number') payload.minTeamSize = ev.minTeamSize;
        if (typeof ev.maxTeamSize === 'number') payload.maxTeamSize = ev.maxTeamSize;
        if (ev.registrationDeadline) {
          payload.registrationDeadline = Timestamp.fromDate(ev.registrationDeadline);
        }
        if (ev.cancellationDeadline) {
          payload.cancellationDeadline = Timestamp.fromDate(ev.cancellationDeadline);
        }
        if (ev.customEligibilityNote) {
          payload.customEligibilityNote = ev.customEligibilityNote;
        }
        if (ev.includeReviewMeta) {
          payload.reviewedBy = actor.uid;
          payload.reviewedAt = Timestamp.fromDate(pktDateAtHour(-1, 12, 0));
          if (ev.reviewComment) {
            payload.reviewComment = ev.reviewComment;
          }
        }

        await upsertDocPreservingCreatedAt(doc(db, 'events', ev.id), payload, {
          preserveOwnerFields: true,
        });
        succeeded += 1;
      } catch (err) {
        failed += 1;
        if (!errorMsg) errorMsg = extractExactError(err);
      }
    }

    results.push({
      key: 'events',
      collectionName: 'events',
      label: 'Events (7 statuses)',
      attempted: items.length,
      succeeded,
      failed,
      error: errorMsg,
    });
  }

  // 6. Venue Slots
  {
    const label = 'Creating venue slots...';
    const items = dataset.venueSlots;
    let succeeded = 0;
    let failed = 0;
    let errorMsg: string | null = null;

    for (let i = 0; i < items.length; i += 1) {
      const slot = items[i];
      onProgress({
        mode: 'seed',
        stepKey: 'venueSlots',
        label,
        current: i + 1,
        total: items.length,
        message: `${label} ${i + 1}/${items.length}`,
      });
      try {
        await setDoc(doc(db, 'venueSlots', slot.slotId), {
          eventId: slot.eventId,
          venueId: slot.venueId,
          date: slot.date,
          hour: slot.hour,
          eventTitle: slot.eventTitle.slice(0, 160),
          createdBy: actor.uid,
          isTestData: true,
          createdAt: serverTimestamp(),
        });
        succeeded += 1;
      } catch (err) {
        failed += 1;
        if (!errorMsg) errorMsg = extractExactError(err);
      }
    }

    results.push({
      key: 'venueSlots',
      collectionName: 'venueSlots',
      label: 'Venue Booking Slots',
      attempted: items.length,
      succeeded,
      failed,
      error: errorMsg,
    });
  }

  // 7. Registrations (subcollection)
  {
    const label = 'Creating registrations...';
    const items = dataset.registrations;
    let succeeded = 0;
    let failed = 0;
    let errorMsg: string | null = null;

    for (let i = 0; i < items.length; i += 1) {
      const reg = items[i];
      onProgress({
        mode: 'seed',
        stepKey: 'registrations',
        label,
        current: i + 1,
        total: items.length,
        message: `${label} ${i + 1}/${items.length}`,
      });
      try {
        const regPayload: Record<string, unknown> = {
          uid: reg.student.uid,
          eventId: reg.eventId,
          societyId: reg.societyId,
          attendeeName: reg.student.name,
          attendeeEmail: reg.student.email,
          attendeeDepartment: reg.student.department,
          attendeeSemester: reg.student.semester,
          registrationType: reg.registrationType,
          eligibilityConfirmed: true,
          status: reg.status,
          ticketToken: reg.ticketToken,
          checkedIn: reg.checkedIn,
          paymentStatus: reg.paymentStatus,
          isTestData: true,
        };

        if (reg.teamName) regPayload.teamName = reg.teamName;
        if (reg.teamMembers) regPayload.teamMembers = reg.teamMembers;
        if (reg.checkedIn) {
          const checkInTime = new Date(
            Date.now() + (reg.checkedInOffsetMinutes ?? -10) * 60 * 1000
          );
          regPayload.checkedInAt = Timestamp.fromDate(checkInTime);
          regPayload.checkedInBy = actor.uid;
        }

        await upsertDocPreservingCreatedAt(
          doc(db, 'events', reg.eventId, 'registrations', reg.student.uid),
          regPayload
        );
        succeeded += 1;
      } catch (err) {
        failed += 1;
        if (!errorMsg) errorMsg = extractExactError(err);
      }
    }

    results.push({
      key: 'registrations',
      collectionName: 'events/{eventId}/registrations',
      label: 'Event Registrations',
      attempted: items.length,
      succeeded,
      failed,
      error: errorMsg,
    });
  }

  // 8. Waitlist entries (subcollection)
  {
    const label = 'Creating waitlist entries...';
    const items = dataset.registrations.filter((r) => r.status === 'waitlisted');
    let succeeded = 0;
    let failed = 0;
    let errorMsg: string | null = null;

    for (let i = 0; i < items.length; i += 1) {
      const wl = items[i];
      onProgress({
        mode: 'seed',
        stepKey: 'waitlist',
        label,
        current: i + 1,
        total: items.length,
        message: `${label} ${i + 1}/${items.length}`,
      });
      try {
        await setDoc(doc(db, 'events', wl.eventId, 'waitlist', wl.student.uid), {
          uid: wl.student.uid,
          isTestData: true,
          createdAt: serverTimestamp(),
        });
        succeeded += 1;
      } catch (err) {
        failed += 1;
        if (!errorMsg) errorMsg = extractExactError(err);
      }
    }

    results.push({
      key: 'waitlist',
      collectionName: 'events/{eventId}/waitlist',
      label: 'Event Waitlist Entries',
      attempted: items.length,
      succeeded,
      failed,
      error: errorMsg,
    });
  }

  // 9. Polls (2)
  {
    const label = 'Creating polls...';
    const items = dataset.polls;
    let succeeded = 0;
    let failed = 0;
    let errorMsg: string | null = null;

    for (let i = 0; i < items.length; i += 1) {
      const poll = items[i];
      onProgress({
        mode: 'seed',
        stepKey: 'polls',
        label,
        current: i + 1,
        total: items.length,
        message: `${label} ${i + 1}/${items.length}`,
      });
      try {
        await upsertDocPreservingCreatedAt(
          doc(db, 'polls', poll.id),
          {
            question: poll.question,
            description: poll.description,
            options: poll.options,
            optionCounts: poll.optionCounts,
            totalVotes: poll.totalVotes,
            startAt: Timestamp.fromDate(poll.startAt),
            closeAt: Timestamp.fromDate(poll.closeAt),
            status: poll.status,
            resultsVisibility: poll.resultsVisibility,
            societyId: poll.societyId,
            eligibility: poll.eligibility,
            createdBy: actor.uid,
            createdByName: actor.name || 'Campus Admin',
            isTestData: true,
          },
          { preserveOwnerFields: true }
        );
        succeeded += 1;
      } catch (err) {
        failed += 1;
        if (!errorMsg) errorMsg = extractExactError(err);
      }
    }

    results.push({
      key: 'polls',
      collectionName: 'polls',
      label: 'Polls & Surveys',
      attempted: items.length,
      succeeded,
      failed,
      error: errorMsg,
    });
  }

  // 10. Poll Votes (12)
  {
    const label = 'Creating poll votes...';
    const items = dataset.pollVotes;
    let succeeded = 0;
    let failed = 0;
    let errorMsg: string | null = null;

    for (let i = 0; i < items.length; i += 1) {
      const vote = items[i];
      onProgress({
        mode: 'seed',
        stepKey: 'pollVotes',
        label,
        current: i + 1,
        total: items.length,
        message: `${label} ${i + 1}/${items.length}`,
      });
      try {
        const votePayload: Record<string, unknown> = {
          uid: vote.student.uid,
          pollId: vote.pollId,
          optionId: vote.optionId,
          voterName: vote.student.name,
          voterDepartment: vote.student.department,
          isTestData: true,
        };
        if (vote.comment) {
          votePayload.comment = vote.comment;
        }
        await upsertDocPreservingCreatedAt(
          doc(db, 'polls', vote.pollId, 'votes', vote.student.uid),
          votePayload
        );
        succeeded += 1;
      } catch (err) {
        failed += 1;
        if (!errorMsg) errorMsg = extractExactError(err);
      }
    }

    results.push({
      key: 'pollVotes',
      collectionName: 'polls/{pollId}/votes',
      label: 'Poll Votes',
      attempted: items.length,
      succeeded,
      failed,
      error: errorMsg,
    });
  }

  // 11. Event Announcements (3)
  {
    const label = 'Creating announcements...';
    const items = dataset.announcements;
    let succeeded = 0;
    let failed = 0;
    let errorMsg: string | null = null;

    for (let i = 0; i < items.length; i += 1) {
      const ann = items[i];
      onProgress({
        mode: 'seed',
        stepKey: 'announcements',
        label,
        current: i + 1,
        total: items.length,
        message: `${label} ${i + 1}/${items.length}`,
      });
      try {
        await setDoc(doc(db, 'events', ann.eventId, 'announcements', ann.id), {
          eventId: ann.eventId,
          title: ann.title,
          message: ann.message,
          targetAudience: ann.targetAudience,
          recipientCount: ann.recipientCount,
          createdBy: actor.uid,
          createdByName: actor.name || 'Campus Admin',
          isTestData: true,
          createdAt: serverTimestamp(),
        });
        succeeded += 1;
      } catch (err) {
        failed += 1;
        if (!errorMsg) errorMsg = extractExactError(err);
      }
    }

    results.push({
      key: 'announcements',
      collectionName: 'events/{eventId}/announcements',
      label: 'Event Announcements',
      attempted: items.length,
      succeeded,
      failed,
      error: errorMsg,
    });
  }

  const totalSucceeded = results.reduce((sum, r) => sum + r.succeeded, 0);
  const totalFailed = results.reduce((sum, r) => sum + r.failed, 0);

  // Best-effort audit log entry (non-fatal)
  try {
    await addDoc(collection(db, 'auditLogs'), {
      actorUid: actor.uid,
      action: 'LOAD_TEST_DATA',
      target: `Seeded ${totalSucceeded} test records (${totalFailed} failed)`,
      timestamp: serverTimestamp(),
    });
  } catch {
    // Non-fatal
  }

  return {
    mode: 'seed',
    startedAtMs,
    finishedAtMs: Date.now(),
    results,
    totalSucceeded,
    totalFailed,
  };
}

export async function deleteAllTestData(
  actorUid: string,
  onProgress: (state: SeedProgressState) => void
): Promise<SeedRunSummary> {
  const startedAtMs = Date.now();
  const results: SeedCollectionResult[] = [];

  // Discover all test event IDs & test poll IDs before deleting parents
  const discoveredEventIds = new Set<string>(TEST_EVENT_IDS);
  try {
    const testEventsSnap = await getDocs(
      query(collection(db, 'events'), where('isTestData', '==', true))
    );
    testEventsSnap.docs.forEach((d) => discoveredEventIds.add(d.id));
  } catch {
    // Continue with canonical TEST_EVENT_IDS
  }

  const discoveredPollIds = new Set<string>(TEST_POLL_IDS);
  try {
    const testPollsSnap = await getDocs(
      query(collection(db, 'polls'), where('isTestData', '==', true))
    );
    testPollsSnap.docs.forEach((d) => discoveredPollIds.add(d.id));
  } catch {
    // Continue with canonical TEST_POLL_IDS
  }

  // Helper to delete docs matching isTestData == true inside a subcollection across parent IDs
  async function deleteTestSubcollectionAcrossParents(params: {
    key: string;
    collectionName: string;
    label: string;
    parentCollection: 'events' | 'polls';
    parentIds: string[];
    subcollectionName: string;
  }): Promise<void> {
    let attempted = 0;
    let succeeded = 0;
    let failed = 0;
    let errorMsg: string | null = null;
    const refsToDelete: DocumentReference<DocumentData>[] = [];

    for (const parentId of params.parentIds) {
      try {
        const snap = await getDocs(
          query(
            collection(db, params.parentCollection, parentId, params.subcollectionName),
            where('isTestData', '==', true)
          )
        );
        snap.docs.forEach((d) => {
          if (d.data()?.isTestData === true) {
            refsToDelete.push(d.ref);
          }
        });
      } catch (err) {
        if (!errorMsg) errorMsg = extractExactError(err);
      }
    }

    attempted = refsToDelete.length;
    for (let i = 0; i < refsToDelete.length; i += 1) {
      onProgress({
        mode: 'delete',
        stepKey: params.key,
        label: `Deleting ${params.label.toLowerCase()}...`,
        current: i + 1,
        total: refsToDelete.length,
        message: `Deleting ${params.label.toLowerCase()}... ${i + 1}/${refsToDelete.length}`,
      });
      try {
        await deleteDoc(refsToDelete[i]);
        succeeded += 1;
      } catch (err) {
        failed += 1;
        if (!errorMsg) errorMsg = extractExactError(err);
      }
    }

    if (refsToDelete.length === 0) {
      onProgress({
        mode: 'delete',
        stepKey: params.key,
        label: `Checking ${params.label.toLowerCase()}...`,
        current: 0,
        total: 0,
        message: `Checking ${params.label.toLowerCase()}... 0 found`,
      });
    }

    results.push({
      key: params.key,
      collectionName: params.collectionName,
      label: params.label,
      attempted,
      succeeded,
      failed,
      error: errorMsg,
    });
  }

  // Helper to delete top-level docs matching isTestData == true
  async function deleteTopLevelTestCollection(params: {
    key: string;
    collectionName: string;
    label: string;
    skipIds?: Set<string>;
  }): Promise<void> {
    let attempted = 0;
    let succeeded = 0;
    let failed = 0;
    let errorMsg: string | null = null;
    const refsToDelete: DocumentReference<DocumentData>[] = [];

    try {
      const snap = await getDocs(
        query(collection(db, params.collectionName), where('isTestData', '==', true))
      );
      snap.docs.forEach((d) => {
        if (d.data()?.isTestData === true && !params.skipIds?.has(d.id)) {
          refsToDelete.push(d.ref);
        }
      });
    } catch (err) {
      errorMsg = extractExactError(err);
      failed = 1;
      attempted = 1;
    }

    if (refsToDelete.length > 0) {
      attempted = refsToDelete.length;
      for (let i = 0; i < refsToDelete.length; i += 1) {
        onProgress({
          mode: 'delete',
          stepKey: params.key,
          label: `Deleting ${params.label.toLowerCase()}...`,
          current: i + 1,
          total: refsToDelete.length,
          message: `Deleting ${params.label.toLowerCase()}... ${i + 1}/${refsToDelete.length}`,
        });
        try {
          await deleteDoc(refsToDelete[i]);
          succeeded += 1;
        } catch (err) {
          failed += 1;
          if (!errorMsg) errorMsg = extractExactError(err);
        }
      }
    } else if (!errorMsg) {
      onProgress({
        mode: 'delete',
        stepKey: params.key,
        label: `Checking ${params.label.toLowerCase()}...`,
        current: 0,
        total: 0,
        message: `Checking ${params.label.toLowerCase()}... 0 found`,
      });
    }

    results.push({
      key: params.key,
      collectionName: params.collectionName,
      label: params.label,
      attempted,
      succeeded,
      failed,
      error: errorMsg,
    });
  }

  const eventIdsList = Array.from(discoveredEventIds);
  const pollIdsList = Array.from(discoveredPollIds);

  // 1. Delete subcollections before parent documents
  await deleteTestSubcollectionAcrossParents({
    key: 'pollVotes',
    collectionName: 'polls/{pollId}/votes',
    label: 'Poll Votes',
    parentCollection: 'polls',
    parentIds: pollIdsList,
    subcollectionName: 'votes',
  });

  await deleteTopLevelTestCollection({
    key: 'polls',
    collectionName: 'polls',
    label: 'Polls & Surveys',
  });

  await deleteTestSubcollectionAcrossParents({
    key: 'announcements',
    collectionName: 'events/{eventId}/announcements',
    label: 'Event Announcements',
    parentCollection: 'events',
    parentIds: eventIdsList,
    subcollectionName: 'announcements',
  });

  await deleteTestSubcollectionAcrossParents({
    key: 'waitlist',
    collectionName: 'events/{eventId}/waitlist',
    label: 'Event Waitlist Entries',
    parentCollection: 'events',
    parentIds: eventIdsList,
    subcollectionName: 'waitlist',
  });

  await deleteTestSubcollectionAcrossParents({
    key: 'registrations',
    collectionName: 'events/{eventId}/registrations',
    label: 'Event Registrations',
    parentCollection: 'events',
    parentIds: eventIdsList,
    subcollectionName: 'registrations',
  });

  // 2. Delete top-level test collections
  await deleteTopLevelTestCollection({
    key: 'venueSlots',
    collectionName: 'venueSlots',
    label: 'Venue Booking Slots',
  });

  await deleteTopLevelTestCollection({
    key: 'events',
    collectionName: 'events',
    label: 'Events',
  });

  await deleteTopLevelTestCollection({
    key: 'venues',
    collectionName: 'venues',
    label: 'Campus Venues',
  });

  await deleteTopLevelTestCollection({
    key: 'societies',
    collectionName: 'societies',
    label: 'Societies',
  });

  const skipSelf = new Set<string>([actorUid]);
  await deleteTopLevelTestCollection({
    key: 'userDirectory',
    collectionName: 'userDirectory',
    label: 'User Eligibility Directory',
    skipIds: skipSelf,
  });

  await deleteTopLevelTestCollection({
    key: 'users',
    collectionName: 'users',
    label: 'Test Student Profiles',
    skipIds: skipSelf,
  });

  const totalSucceeded = results.reduce((sum, r) => sum + r.succeeded, 0);
  const totalFailed = results.reduce((sum, r) => sum + r.failed, 0);

  try {
    await addDoc(collection(db, 'auditLogs'), {
      actorUid,
      action: 'DELETE_TEST_DATA',
      target: `Removed ${totalSucceeded} test records (${totalFailed} failed)`,
      timestamp: serverTimestamp(),
    });
  } catch {
    // Non-fatal
  }

  return {
    mode: 'delete',
    startedAtMs,
    finishedAtMs: Date.now(),
    results,
    totalSucceeded,
    totalFailed,
  };
}
