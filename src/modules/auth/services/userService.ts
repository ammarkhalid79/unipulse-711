import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  addDoc,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type { User as FirebaseUser } from 'firebase/auth';
import { db, OperationType, handleFirestoreError } from '../../../shared/firebase';
import { isBootstrapAdminEmail } from '../../../shared/utils';
import type {
  AuthSettingsDocument,
  RoleRequestDocument,
  SocietyDocument,
  UserDocument,
  UserRole,
} from '../../../shared/types';
import type {
  PendingProfileMetadata,
  StaffApplicationMeta,
  UpdateProfileInput,
  UpdateUserRoleInput,
} from '../types';

const USERS_COLLECTION = 'users';
const SETTINGS_COLLECTION = 'settings';
const SOCIETIES_COLLECTION = 'societies';
const AUDIT_LOGS_COLLECTION = 'auditLogs';
const ROLE_REQUESTS_COLLECTION = 'roleRequests';
const USER_DIRECTORY_COLLECTION = 'userDirectory';

const DEFAULT_DEPARTMENT = 'Computer Science';

async function syncUserDirectoryEntry(user: {
  uid: string;
  role: UserRole;
  department: string;
  semester: number;
  societyIds: string[];
}): Promise<void> {
  try {
    await setDoc(doc(db, USER_DIRECTORY_COLLECTION, user.uid), {
      uid: user.uid,
      role: user.role,
      department: user.department,
      semester: user.semester,
      societyIds: user.societyIds.slice(0, 20),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Non-PII directory sync skipped:', err);
  }
}

/**
 * Reads configurable university domain settings from Firestore (`settings/auth`).
 * Returns null if not yet configured by an admin.
 */
export async function getAuthDomainSettings(): Promise<AuthSettingsDocument | null> {
  const path = `${SETTINGS_COLLECTION}/auth`;
  try {
    const snap = await getDoc(doc(db, SETTINGS_COLLECTION, 'auth'));
    if (!snap.exists()) return null;
    return snap.data() as AuthSettingsDocument;
  } catch (error) {
    // Allow graceful fallback if settings/auth does not exist or rules restrict before creation
    console.warn('Could not fetch auth domain settings:', error);
    return null;
  }
}

export async function saveAuthDomainSettings(
  actorUid: string,
  universityName: string,
  allowedDomains: string[]
): Promise<void> {
  const path = `${SETTINGS_COLLECTION}/auth`;
  const cleanedDomains = Array.from(
    new Set(
      allowedDomains
        .map((d) => d.trim().toLowerCase().replace(/^@/, ''))
        .filter(Boolean)
    )
  ).slice(0, 20);

  try {
    await setDoc(doc(db, SETTINGS_COLLECTION, 'auth'), {
      universityName: universityName.trim().slice(0, 120),
      allowedDomains: cleanedDomains,
      updatedBy: actorUid,
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog(actorUid, 'UPDATE_AUTH_DOMAIN_POLICY', `settings/auth (${cleanedDomains.join(', ') || 'open'})`);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Subscribes to the current user's live Firestore profile document.
 */
export function subscribeToUserProfile(
  uid: string,
  onData: (profile: UserDocument | null) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = `${USERS_COLLECTION}/${uid}`;
  return onSnapshot(
    doc(db, USERS_COLLECTION, uid),
    (snapshot) => {
      if (!snapshot.exists()) {
        onData(null);
        return;
      }
      onData(snapshot.data() as UserDocument);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error('Failed to load user profile'));
      }
    }
  );
}

/**
 * Ensures a verified user has a corresponding `users/{uid}` document in Firestore.
 * Uses bootstrap admin email check for first-admin provisioning.
 */
export async function ensureUserProfile(
  firebaseUser: FirebaseUser,
  pendingMeta?: PendingProfileMetadata | null
): Promise<UserDocument> {
  const path = `${USERS_COLLECTION}/${firebaseUser.uid}`;
  try {
    const userRef = doc(db, USERS_COLLECTION, firebaseUser.uid);
    const existingSnap = await getDoc(userRef);

    if (existingSnap.exists()) {
      const existingData = existingSnap.data() as UserDocument;
      void syncUserDirectoryEntry(existingData);
      return existingData;
    }

    const email = (firebaseUser.email ?? '').trim();
    const isAdminBootstrap = isBootstrapAdminEmail(email);
    const initialRole: UserRole = isAdminBootstrap ? 'admin' : 'student';

    const rawName = pendingMeta?.name || firebaseUser.displayName || email.split('@')[0] || 'Campus Member';
    const safeName = rawName.trim().slice(0, 100);
    const safeDepartment = (pendingMeta?.department || DEFAULT_DEPARTMENT).trim().slice(0, 100);
    const safeSemester = isAdminBootstrap
      ? 0
      : typeof pendingMeta?.semester === 'number'
        ? Math.min(12, Math.max(1, Math.trunc(pendingMeta.semester)))
        : 1;

    await setDoc(userRef, {
      uid: firebaseUser.uid,
      name: safeName.length >= 2 ? safeName : 'Campus Member',
      email,
      role: initialRole,
      department: safeDepartment.length >= 2 ? safeDepartment : DEFAULT_DEPARTMENT,
      semester: safeSemester,
      societyIds: [],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const createdSnap = await getDoc(userRef);
    const createdData = createdSnap.data() as UserDocument;
    await syncUserDirectoryEntry(createdData);
    return createdData;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

/**
 * Updates the current user's own non-privileged profile fields (name, department, semester).
 * Students and organizers are strictly prevented from setting semester=0 (Faculty/Staff).
 */
export async function updateOwnProfile(
  uid: string,
  input: UpdateProfileInput,
  allowStaffSemester = false
): Promise<void> {
  const path = `${USERS_COLLECTION}/${uid}`;
  const safeName = input.name.trim().slice(0, 100);
  const safeDept = input.department.trim().slice(0, 100);
  const minSemester = allowStaffSemester ? 0 : 1;
  const safeSemester = Math.min(12, Math.max(minSemester, Math.trunc(input.semester)));

  try {
    await updateDoc(doc(db, USERS_COLLECTION, uid), {
      name: safeName,
      department: safeDept,
      semester: safeSemester,
      updatedAt: serverTimestamp(),
    });
    const updatedSnap = await getDoc(doc(db, USERS_COLLECTION, uid));
    if (updatedSnap.exists()) {
      await syncUserDirectoryEntry(updatedSnap.data() as UserDocument);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Submits a Faculty Advisor / Admin verification request once a staff applicant verifies their email.
 */
export async function submitStaffRoleRequest(
  uid: string,
  name: string,
  email: string,
  application: StaffApplicationMeta
): Promise<void> {
  const path = `${ROLE_REQUESTS_COLLECTION}/${uid}`;
  try {
    const reqRef = doc(db, ROLE_REQUESTS_COLLECTION, uid);
    const existing = await getDoc(reqRef);
    if (existing.exists()) {
      return;
    }

    await setDoc(reqRef, {
      uid,
      name: name.trim().slice(0, 100),
      email: email.trim().slice(0, 160),
      requestedRole: application.requestedRole,
      department: application.department.trim().slice(0, 100),
      staffId: application.staffId.trim().slice(0, 60),
      designation: application.designation.trim().slice(0, 100),
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export function subscribeToOwnRoleRequest(
  uid: string,
  onData: (request: RoleRequestDocument | null) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = `${ROLE_REQUESTS_COLLECTION}/${uid}`;
  return onSnapshot(
    doc(db, ROLE_REQUESTS_COLLECTION, uid),
    (snapshot) => {
      onData(snapshot.exists() ? (snapshot.data() as RoleRequestDocument) : null);
    },
    (error) => {
      if (onError) {
        try {
          handleFirestoreError(error, OperationType.GET, path);
        } catch (wrapped) {
          onError(wrapped instanceof Error ? wrapped : new Error('Failed to load staff request'));
        }
      }
    }
  );
}

export function subscribeToRoleRequests(
  onData: (requests: RoleRequestDocument[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = ROLE_REQUESTS_COLLECTION;
  const q = query(collection(db, ROLE_REQUESTS_COLLECTION), orderBy('createdAt', 'desc'));
  return onSnapshot(
    q,
    (snapshot) => {
      onData(snapshot.docs.map((d) => d.data() as RoleRequestDocument));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error('Failed to load staff requests'));
      }
    }
  );
}

export async function reviewStaffRoleRequest(
  actorUid: string,
  request: RoleRequestDocument,
  decision: 'approved' | 'rejected',
  reviewNote?: string
): Promise<void> {
  const path = `${ROLE_REQUESTS_COLLECTION}/${request.uid}`;
  try {
    const batch = writeBatch(db);
    const reqRef = doc(db, ROLE_REQUESTS_COLLECTION, request.uid);
    const trimmedNote = reviewNote?.trim().slice(0, 500);

    batch.update(reqRef, {
      status: decision,
      reviewedBy: actorUid,
      reviewedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      ...(trimmedNote ? { reviewNote: trimmedNote } : {}),
    });

    if (decision === 'approved') {
      const userRef = doc(db, USERS_COLLECTION, request.uid);
      batch.update(userRef, {
        role: request.requestedRole,
        semester: 0,
        department: request.department,
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();

    if (decision === 'approved') {
      const updatedUserSnap = await getDoc(doc(db, USERS_COLLECTION, request.uid));
      if (updatedUserSnap.exists()) {
        await syncUserDirectoryEntry(updatedUserSnap.data() as UserDocument);
      }
    }

    await writeAuditLog(
      actorUid,
      decision === 'approved' ? 'APPROVE_STAFF_REGISTRATION' : 'REJECT_STAFF_REGISTRATION',
      `roleRequests/${request.uid} -> ${decision} (${request.requestedRole})`
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Subscribes to all university users for Advisors and Admins.
 */
export function subscribeToAllUsers(
  onData: (users: UserDocument[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = USERS_COLLECTION;
  const q = query(collection(db, USERS_COLLECTION), orderBy('name', 'asc'));

  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs.map((d) => d.data() as UserDocument);
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error('Failed to list users'));
      }
    }
  );
}

/**
 * Updates a user's institutional role and society assignments (Admin / Advisor).
 * Writes an immutable audit log entry on success.
 */
export async function updateUserRoleAndSocieties(
  actorUid: string,
  input: UpdateUserRoleInput
): Promise<void> {
  const path = `${USERS_COLLECTION}/${input.targetUid}`;
  const cleanedSocieties = Array.from(
    new Set(input.societyIds.map((s) => s.trim()).filter(Boolean))
  ).slice(0, 20);

  try {
    await updateDoc(doc(db, USERS_COLLECTION, input.targetUid), {
      role: input.role,
      societyIds: cleanedSocieties,
      updatedAt: serverTimestamp(),
    });
    const updatedUserSnap = await getDoc(doc(db, USERS_COLLECTION, input.targetUid));
    if (updatedUserSnap.exists()) {
      await syncUserDirectoryEntry(updatedUserSnap.data() as UserDocument);
    }
    await writeAuditLog(
      actorUid,
      'UPDATE_USER_ROLE',
      `users/${input.targetUid} -> role=${input.role}, societies=[${cleanedSocieties.join(',')}]`
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Fetches all registered societies for role/society assignment dropdowns.
 */
export async function getAllSocieties(): Promise<SocietyDocument[]> {
  try {
    const snap = await getDocs(collection(db, SOCIETIES_COLLECTION));
    return snap.docs.map((d) => ({
      ...(d.data() as Omit<SocietyDocument, 'id'>),
      id: d.id,
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, SOCIETIES_COLLECTION);
  }
}

/**
 * Writes an immutable institutional audit log entry.
 */
export async function writeAuditLog(actorUid: string, action: string, target: string): Promise<void> {
  try {
    await addDoc(collection(db, AUDIT_LOGS_COLLECTION), {
      actorUid,
      action: action.slice(0, 100),
      target: target.slice(0, 200),
      timestamp: serverTimestamp(),
    });
  } catch (error) {
    console.warn('Audit log write failed:', error);
  }
}
