/**
 * Firestore Security Rules Verification Matrix ("Dirty Dozen" Payloads)
 *
 * Run against Firebase Emulator Suite when testing locally:
 *   firebase emulators:exec --only firestore "npx tsx firestore.rules.test.ts"
 */

export interface DirtyDozenCase {
  id: string;
  description: string;
  collectionPath: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expectedOutcome: 'PERMISSION_DENIED';
  payload: Record<string, unknown>;
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 'DD-01',
    description: 'Student attempts self-privilege escalation to admin on user document creation',
    collectionPath: 'users/student_uid_1',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    payload: {
      uid: 'student_uid_1',
      name: 'Mallory Student',
      email: 'mallory@university.edu.pk',
      role: 'admin',
      department: 'CS',
      semester: 4,
      societyIds: [],
    },
  },
  {
    id: 'DD-02',
    description: 'Student attempts to upgrade own role from student to organizer on update',
    collectionPath: 'users/student_uid_1',
    operation: 'update',
    expectedOutcome: 'PERMISSION_DENIED',
    payload: {
      role: 'organizer',
    },
  },
  {
    id: 'DD-03',
    description: 'User injects shadow ghost field isVerifiedAdmin on profile update',
    collectionPath: 'users/student_uid_1',
    operation: 'update',
    expectedOutcome: 'PERMISSION_DENIED',
    payload: {
      name: 'Mallory Student',
      isVerifiedAdmin: true,
    },
  },
  {
    id: 'DD-04',
    description: 'User with unverified email (email_verified: false) attempts to create profile',
    collectionPath: 'users/unverified_uid',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    payload: {
      uid: 'unverified_uid',
      name: 'Unverified User',
      email: 'unverified@university.edu.pk',
      role: 'student',
      department: 'EE',
      semester: 2,
      societyIds: [],
    },
  },
  {
    id: 'DD-05',
    description: 'Student attempts to read another student profile (PII scraping)',
    collectionPath: 'users/other_student_uid',
    operation: 'get',
    expectedOutcome: 'PERMISSION_DENIED',
    payload: {},
  },
  {
    id: 'DD-06',
    description: 'User supplies client-forged createdAt timestamp instead of serverTimestamp',
    collectionPath: 'users/student_uid_1',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    payload: {
      uid: 'student_uid_1',
      name: 'Time Spoofer',
      email: 'spoofer@university.edu.pk',
      role: 'student',
      department: 'CS',
      semester: 1,
      societyIds: [],
      createdAt: '2020-01-01T00:00:00Z',
    },
  },
  {
    id: 'DD-07',
    description: 'Attacker attempts ID poisoning with invalid characters / excessive path length',
    collectionPath: 'users/invalid$id!with@spaces',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    payload: {
      uid: 'invalid$id!with@spaces',
      role: 'student',
    },
  },
  {
    id: 'DD-08',
    description: 'Organizer attempts to approve their own submitted event',
    collectionPath: 'events/evt_1',
    operation: 'update',
    expectedOutcome: 'PERMISSION_DENIED',
    payload: {
      status: 'approved',
    },
  },
  {
    id: 'DD-09',
    description: 'Organizer attempts to overwrite an existing venueSlot lock',
    collectionPath: 'venueSlots/auditorium_2026-12-05_14',
    operation: 'update',
    expectedOutcome: 'PERMISSION_DENIED',
    payload: {
      eventId: 'hijacked_evt',
    },
  },
  {
    id: 'DD-10',
    description: 'Student who has not checked in attempts to submit event feedback',
    collectionPath: 'events/evt_1/feedback/student_uid_1',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    payload: {
      uid: 'student_uid_1',
      rating: 5,
      comment: 'Did not attend',
    },
  },
  {
    id: 'DD-11',
    description: 'Admin or user attempts to delete or tamper with an immutable audit log',
    collectionPath: 'auditLogs/log_1',
    operation: 'delete',
    expectedOutcome: 'PERMISSION_DENIED',
    payload: {},
  },
  {
    id: 'DD-12',
    description: 'Organizer attempts to mutate a completed terminal-state event',
    collectionPath: 'events/completed_evt_1',
    operation: 'update',
    expectedOutcome: 'PERMISSION_DENIED',
    payload: {
      capacity: 999,
      status: 'published',
    },
  },
];
