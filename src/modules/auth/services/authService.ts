import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User as FirebaseUser,
} from 'firebase/auth';
import { auth, googleProvider } from '../../../shared/firebase';
import { validateUniversityEmail } from '../../../shared/utils';
import type {
  LoginFormInput,
  PendingProfileMetadata,
  SignupFormInput,
  StaffApplicationMeta,
  StaffSignupFormInput,
} from '../types';

const PENDING_PROFILE_STORAGE_PREFIX = 'unipulse_pending_profile_';

export function savePendingProfile(uid: string, meta: PendingProfileMetadata): void {
  try {
    localStorage.setItem(`${PENDING_PROFILE_STORAGE_PREFIX}${uid}`, JSON.stringify(meta));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadPendingProfile(uid: string): PendingProfileMetadata | null {
  try {
    const raw = localStorage.getItem(`${PENDING_PROFILE_STORAGE_PREFIX}${uid}`);
    if (!raw) return null;
    return JSON.parse(raw) as PendingProfileMetadata;
  } catch {
    return null;
  }
}

export function clearPendingProfile(uid: string): void {
  try {
    localStorage.removeItem(`${PENDING_PROFILE_STORAGE_PREFIX}${uid}`);
  } catch {
    // Ignore
  }
}

export function mapAuthErrorMessage(error: unknown): string {
  if (!(error instanceof Error)) return 'Authentication failed. Please try again.';
  const code = (error as { code?: string }).code ?? '';
  switch (code) {
    case 'auth/email-already-in-use':
      return 'An account with this university email already exists. Please sign in instead.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email address or password.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters long.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a few minutes before trying again.';
    case 'auth/popup-closed-by-user':
      return 'Google sign-in popup was closed before completion.';
    case 'auth/operation-not-allowed':
      return 'Email/Password sign-in is not yet enabled in Firebase Authentication. Enable it in Firebase Console → Authentication → Sign-in method, or sign in with Google.';
    case 'auth/unauthorized-domain': {
      const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
      return `Domain "${host}" is not authorized for Google Sign-In. Add "${host}" in Firebase Console → Authentication → Settings → Authorized domains.`;
    }
    default:
      return error.message || 'Authentication failed. Please try again.';
  }
}

export async function signUpWithEmail(
  input: SignupFormInput,
  allowedDomains: string[]
): Promise<FirebaseUser> {
  const domainCheck = validateUniversityEmail(input.email, allowedDomains);
  if (!domainCheck.allowed) {
    throw new Error(domainCheck.reason);
  }

  try {
    const cred = await createUserWithEmailAndPassword(auth, input.email.trim(), input.password);
    await updateProfile(cred.user, { displayName: input.name.trim() });
    savePendingProfile(cred.user.uid, {
      name: input.name.trim(),
      department: input.department.trim(),
      semester: Math.max(1, Math.min(12, Math.trunc(input.semester))),
    });
    await sendEmailVerification(cred.user);
    return cred.user;
  } catch (error) {
    throw new Error(mapAuthErrorMessage(error));
  }
}

export async function signUpStaffWithEmail(
  input: StaffSignupFormInput,
  allowedDomains: string[]
): Promise<FirebaseUser> {
  const domainCheck = validateUniversityEmail(input.email, allowedDomains);
  if (!domainCheck.allowed) {
    throw new Error(domainCheck.reason);
  }

  try {
    const cred = await createUserWithEmailAndPassword(auth, input.email.trim(), input.password);
    await updateProfile(cred.user, { displayName: input.name.trim() });
    savePendingProfile(cred.user.uid, {
      name: input.name.trim(),
      department: input.department.trim(),
      semester: 1,
      staffApplication: {
        requestedRole: input.requestedRole,
        department: input.department.trim(),
        staffId: input.staffId.trim(),
        designation: input.designation.trim(),
      },
    });
    await sendEmailVerification(cred.user);
    return cred.user;
  } catch (error) {
    throw new Error(mapAuthErrorMessage(error));
  }
}

export async function signUpStaffWithGoogle(
  staffApplication: StaffApplicationMeta,
  allowedDomains: string[]
): Promise<FirebaseUser> {
  try {
    const cred = await signInWithPopup(auth, googleProvider);
    const email = cred.user.email ?? '';
    const domainCheck = validateUniversityEmail(email, allowedDomains);
    if (!domainCheck.allowed) {
      await signOut(auth);
      throw new Error(
        domainCheck.reason || 'Google account email is not part of the allowed university domain.'
      );
    }
    savePendingProfile(cred.user.uid, {
      name: (cred.user.displayName || email.split('@')[0] || 'Faculty Member').trim(),
      department: staffApplication.department.trim(),
      semester: 1,
      staffApplication: {
        ...staffApplication,
        department: staffApplication.department.trim(),
        staffId: staffApplication.staffId.trim(),
        designation: staffApplication.designation.trim(),
      },
    });
    return cred.user;
  } catch (error) {
    if (error instanceof Error && error.message.includes('university email')) {
      throw error;
    }
    throw new Error(mapAuthErrorMessage(error));
  }
}

export async function loginWithEmail(
  input: LoginFormInput,
  allowedDomains: string[]
): Promise<FirebaseUser> {
  const domainCheck = validateUniversityEmail(input.email, allowedDomains);
  if (!domainCheck.allowed) {
    throw new Error(domainCheck.reason);
  }

  try {
    const cred = await signInWithEmailAndPassword(auth, input.email.trim(), input.password);
    return cred.user;
  } catch (error) {
    throw new Error(mapAuthErrorMessage(error));
  }
}

export async function loginWithGoogle(allowedDomains: string[]): Promise<FirebaseUser> {
  try {
    const cred = await signInWithPopup(auth, googleProvider);
    const email = cred.user.email ?? '';
    const domainCheck = validateUniversityEmail(email, allowedDomains);
    if (!domainCheck.allowed) {
      await signOut(auth);
      throw new Error(domainCheck.reason || 'Google account email is not part of the allowed university domain.');
    }
    return cred.user;
  } catch (error) {
    if (error instanceof Error && error.message.includes('university email')) {
      throw error;
    }
    throw new Error(mapAuthErrorMessage(error));
  }
}

export async function resendVerificationEmail(user: FirebaseUser): Promise<void> {
  try {
    await sendEmailVerification(user);
  } catch (error) {
    throw new Error(mapAuthErrorMessage(error));
  }
}

export async function refreshVerifiedState(user: FirebaseUser): Promise<boolean> {
  await user.reload();
  await user.getIdToken(true);
  return Boolean(auth.currentUser?.emailVerified);
}

export async function sendPasswordReset(email: string, allowedDomains: string[]): Promise<void> {
  const domainCheck = validateUniversityEmail(email, allowedDomains);
  if (!domainCheck.allowed) {
    throw new Error(domainCheck.reason);
  }
  try {
    await sendPasswordResetEmail(auth, email.trim());
  } catch (error) {
    throw new Error(mapAuthErrorMessage(error));
  }
}

export async function logoutUser(): Promise<void> {
  await signOut(auth);
}
