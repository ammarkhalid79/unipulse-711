import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import { auth } from '../firebase';
import { getActiveAllowedDomains } from '../utils';
import type { AuthSettingsDocument, RoleRequestDocument, UserDocument } from '../types';
import {
  ensureUserProfile,
  getAuthDomainSettings,
  submitStaffRoleRequest,
  subscribeToOwnRoleRequest,
  subscribeToUserProfile,
} from '../../modules/auth/services/userService';
import {
  clearPendingProfile,
  loadPendingProfile,
  logoutUser,
  refreshVerifiedState,
} from '../../modules/auth/services/authService';

interface AuthContextValue {
  firebaseUser: FirebaseUser | null;
  profile: UserDocument | null;
  authReady: boolean;
  profileLoading: boolean;
  profileError: string | null;
  domainSettings: AuthSettingsDocument | null;
  allowedDomains: string[];
  roleRequest: RoleRequestDocument | null;
  refreshAuthAndProfile: () => Promise<boolean>;
  reloadDomainSettings: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [profile, setProfile] = useState<UserDocument | null>(null);
  const [roleRequest, setRoleRequest] = useState<RoleRequestDocument | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [domainSettings, setDomainSettings] = useState<AuthSettingsDocument | null>(null);

  const reloadDomainSettings = useCallback(async () => {
    const settings = await getAuthDomainSettings();
    setDomainSettings(settings);
  }, []);

  useEffect(() => {
    void reloadDomainSettings();
  }, [reloadDomainSettings]);

  useEffect(() => {
    let profileUnsub: (() => void) | null = null;
    let requestUnsub: (() => void) | null = null;

    const authUnsub = onAuthStateChanged(auth, async (user) => {
      if (profileUnsub) {
        profileUnsub();
        profileUnsub = null;
      }
      if (requestUnsub) {
        requestUnsub();
        requestUnsub = null;
      }

      setFirebaseUser(user);
      setProfileError(null);

      if (!user) {
        setProfile(null);
        setRoleRequest(null);
        setProfileLoading(false);
        setAuthReady(true);
        return;
      }

      if (!user.emailVerified) {
        setProfile(null);
        setRoleRequest(null);
        setProfileLoading(false);
        setAuthReady(true);
        return;
      }

      setProfileLoading(true);
      setAuthReady(true);

      try {
        const pendingMeta = loadPendingProfile(user.uid);
        const ensured = await ensureUserProfile(user, pendingMeta);
        if (pendingMeta?.staffApplication && ensured.role === 'student') {
          await submitStaffRoleRequest(
            user.uid,
            ensured.name,
            ensured.email,
            pendingMeta.staffApplication
          );
        }
        if (pendingMeta) {
          clearPendingProfile(user.uid);
        }

        profileUnsub = subscribeToUserProfile(
          user.uid,
          (docData) => {
            setProfile(docData);
            setProfileLoading(false);
          },
          (err) => {
            setProfileError(err.message);
            setProfileLoading(false);
          }
        );

        requestUnsub = subscribeToOwnRoleRequest(user.uid, (reqDoc) => {
          setRoleRequest(reqDoc);
        });
      } catch (err) {
        setProfileError(err instanceof Error ? err.message : 'Could not synchronize user profile.');
        setProfileLoading(false);
      }
    });

    return () => {
      authUnsub();
      if (profileUnsub) profileUnsub();
      if (requestUnsub) requestUnsub();
    };
  }, []);

  const refreshAuthAndProfile = useCallback(async (): Promise<boolean> => {
    if (!auth.currentUser) return false;
    const isVerified = await refreshVerifiedState(auth.currentUser);
    if (isVerified && auth.currentUser) {
      setFirebaseUser({ ...auth.currentUser } as FirebaseUser);
      setProfileLoading(true);
      const pendingMeta = loadPendingProfile(auth.currentUser.uid);
      const docData = await ensureUserProfile(auth.currentUser, pendingMeta);
      if (pendingMeta?.staffApplication && docData.role === 'student') {
        await submitStaffRoleRequest(
          auth.currentUser.uid,
          docData.name,
          docData.email,
          pendingMeta.staffApplication
        );
      }
      if (pendingMeta) {
        clearPendingProfile(auth.currentUser.uid);
      }
      setProfile(docData);
      setProfileLoading(false);
    }
    return isVerified;
  }, []);

  const handleSignOut = useCallback(async () => {
    await logoutUser();
    setProfile(null);
    setRoleRequest(null);
  }, []);

  const allowedDomains = getActiveAllowedDomains(domainSettings?.allowedDomains ?? []);

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        authReady,
        profileLoading,
        profileError,
        domainSettings,
        allowedDomains,
        roleRequest,
        refreshAuthAndProfile,
        reloadDomainSettings,
        signOut: handleSignOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
