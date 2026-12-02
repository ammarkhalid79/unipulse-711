import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  AuditLogDocument,
  CertificateDocument,
  EventDocument,
  RegistrationDocument,
  SocietyDocument,
  UserDocument,
  VenueDocument,
} from '../../../shared/types';
import type { AnalyticsDateWindow, SocietyFormInput } from '../types';
import {
  buildAdminAnalytics,
  createAdminSociety,
  deleteAdminSociety,
  deleteAdminUserProfile,
  fetchAdminRawData,
  subscribeToAuditLogs,
  subscribeToSocieties,
  updateAdminSociety,
} from '../services/adminService';

export function useAdminDashboard(enabled: boolean) {
  const [rawEvents, setRawEvents] = useState<EventDocument[]>([]);
  const [registrationsByEvent, setRegistrationsByEvent] = useState<
    Map<string, RegistrationDocument[]>
  >(new Map());
  const [societies, setSocieties] = useState<SocietyDocument[]>([]);
  const [venues, setVenues] = useState<VenueDocument[]>([]);
  const [certificates, setCertificates] = useState<CertificateDocument[]>([]);
  const [usersSnapshot, setUsersSnapshot] = useState<UserDocument[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogDocument[]>([]);

  const [loadingAnalytics, setLoadingAnalytics] = useState(enabled);
  const [analyticsError, setAnalyticsError] = useState<string | null>(null);
  const [auditLoading, setAuditLoading] = useState(enabled);
  const [auditError, setAuditError] = useState<string | null>(null);
  const [societySubmitting, setSocietySubmitting] = useState(false);
  const [deletingUid, setDeletingUid] = useState<string | null>(null);

  const [dateWindow, setDateWindow] = useState<AnalyticsDateWindow>('all');
  const [societyFilter, setSocietyFilter] = useState<string>('all');

  const refreshAnalytics = useCallback(async () => {
    if (!enabled) return;
    setLoadingAnalytics(true);
    setAnalyticsError(null);
    try {
      const raw = await fetchAdminRawData();
      setRawEvents(raw.events);
      setRegistrationsByEvent(raw.registrationsByEvent);
      setSocieties(raw.societies);
      setVenues(raw.venues);
      setCertificates(raw.certificates);
      setUsersSnapshot(raw.users);
    } catch (err) {
      setAnalyticsError(
        err instanceof Error ? err.message : 'Could not load institutional analytics.'
      );
    } finally {
      setLoadingAnalytics(false);
    }
  }, [enabled]);

  useEffect(() => {
    if (!enabled) {
      setLoadingAnalytics(false);
      setAuditLoading(false);
      return;
    }

    void refreshAnalytics();

    const unsubSocieties = subscribeToSocieties(
      (list) => {
        setSocieties(list);
      },
      (err) => {
        setAnalyticsError(err.message);
      }
    );

    setAuditLoading(true);
    const unsubAudit = subscribeToAuditLogs(
      (logs) => {
        setAuditLogs(logs);
        setAuditLoading(false);
        setAuditError(null);
      },
      (err) => {
        setAuditError(err.message);
        setAuditLoading(false);
      }
    );

    return () => {
      unsubSocieties();
      unsubAudit();
    };
  }, [enabled, refreshAnalytics]);

  const analytics = useMemo(
    () =>
      buildAdminAnalytics(
        {
          events: rawEvents,
          registrationsByEvent,
          societies,
          venues,
          certificates,
          users: usersSnapshot,
        },
        dateWindow,
        societyFilter
      ),
    [
      rawEvents,
      registrationsByEvent,
      societies,
      venues,
      certificates,
      usersSnapshot,
      dateWindow,
      societyFilter,
    ]
  );

  const saveSociety = useCallback(
    async (actorUid: string, input: SocietyFormInput, editingSocietyId?: string) => {
      setSocietySubmitting(true);
      try {
        if (editingSocietyId) {
          await updateAdminSociety(actorUid, editingSocietyId, input);
        } else {
          await createAdminSociety(actorUid, input);
        }
      } finally {
        setSocietySubmitting(false);
      }
    },
    []
  );

  const removeSociety = useCallback(
    async (actorUid: string, society: SocietyDocument) => {
      setSocietySubmitting(true);
      try {
        const linkedCount = rawEvents.filter((e) => e.societyId === society.id).length;
        await deleteAdminSociety(actorUid, society, linkedCount);
      } finally {
        setSocietySubmitting(false);
      }
    },
    [rawEvents]
  );

  const removeUserProfile = useCallback(
    async (actorUid: string, targetUser: UserDocument) => {
      setDeletingUid(targetUser.uid);
      try {
        await deleteAdminUserProfile(actorUid, targetUser);
      } finally {
        setDeletingUid(null);
      }
    },
    []
  );

  return {
    analytics,
    societies,
    auditLogs,
    loadingAnalytics,
    analyticsError,
    auditLoading,
    auditError,
    societySubmitting,
    deletingUid,
    dateWindow,
    setDateWindow,
    societyFilter,
    setSocietyFilter,
    refreshAnalytics,
    saveSociety,
    removeSociety,
    removeUserProfile,
  };
}
