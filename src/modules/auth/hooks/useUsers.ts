import { useCallback, useEffect, useState } from 'react';
import type {
  RoleRequestDocument,
  SocietyDocument,
  UserDocument,
  UserRole,
} from '../../../shared/types';
import {
  getAllSocieties,
  reviewStaffRoleRequest,
  subscribeToAllUsers,
  subscribeToRoleRequests,
  updateUserRoleAndSocieties,
} from '../services/userService';

export function useUsers(enabled: boolean, isAdmin = false) {
  const [users, setUsers] = useState<UserDocument[]>([]);
  const [societies, setSocieties] = useState<SocietyDocument[]>([]);
  const [roleRequests, setRoleRequests] = useState<RoleRequestDocument[]>([]);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState<string | null>(null);
  const [updatingUid, setUpdatingUid] = useState<string | null>(null);

  const loadSocieties = useCallback(async () => {
    try {
      const list = await getAllSocieties();
      setSocieties(list);
    } catch {
      // Societies collection may be empty on initial setup; ignore safely
    }
  }, []);

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    void loadSocieties();

    const unsubUsers = subscribeToAllUsers(
      (list) => {
        setUsers(list);
        setLoading(false);
      },
      (err) => {
        setError(err.message);
        setLoading(false);
      }
    );

    const unsubRequests = isAdmin
      ? subscribeToRoleRequests(
          (reqs) => {
            setRoleRequests(reqs);
          },
          () => {
            // Non-blocking if collection is empty
          }
        )
      : () => {};

    return () => {
      unsubUsers();
      unsubRequests();
    };
  }, [enabled, isAdmin, loadSocieties]);

  const assignRole = useCallback(
    async (actorUid: string, targetUid: string, role: UserRole, societyIds: string[]) => {
      setUpdatingUid(targetUid);
      try {
        await updateUserRoleAndSocieties(actorUid, { targetUid, role, societyIds });
      } finally {
        setUpdatingUid(null);
      }
    },
    []
  );

  const reviewRoleRequest = useCallback(
    async (
      actorUid: string,
      request: RoleRequestDocument,
      decision: 'approved' | 'rejected',
      reviewNote?: string
    ) => {
      setUpdatingUid(request.uid);
      try {
        await reviewStaffRoleRequest(actorUid, request, decision, reviewNote);
      } finally {
        setUpdatingUid(null);
      }
    },
    []
  );

  return {
    users,
    societies,
    roleRequests,
    loading,
    error,
    updatingUid,
    assignRole,
    reviewRoleRequest,
  };
}
