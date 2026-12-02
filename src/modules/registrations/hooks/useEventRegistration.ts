import { useEffect, useMemo, useState } from 'react';
import {
  subscribeToMyEventRegistration,
  subscribeToWaitlistQueue,
} from '../services/registrationService';
import type { RegistrationDocument, WaitlistEntryDocument } from '../types';

export function useEventRegistration(
  eventId: string | undefined,
  uid: string | undefined
) {
  const [registration, setRegistration] = useState<RegistrationDocument | null>(null);
  const [waitlistQueue, setWaitlistQueue] = useState<WaitlistEntryDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!eventId || !uid) {
      setRegistration(null);
      setWaitlistQueue([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    let regReady = false;
    const unsubReg = subscribeToMyEventRegistration(
      eventId,
      uid,
      (docData) => {
        setRegistration(docData);
        regReady = true;
        setLoading(false);
      },
      (err) => {
        setError(err.message);
        if (!regReady) setLoading(false);
      }
    );

    const unsubQueue = subscribeToWaitlistQueue(
      eventId,
      (entries) => {
        setWaitlistQueue(entries);
      },
      () => {
        // Non-fatal if queue listener fails
      }
    );

    return () => {
      unsubReg();
      unsubQueue();
    };
  }, [eventId, uid]);

  const waitlistPosition = useMemo(() => {
    if (!uid || registration?.status !== 'waitlisted') return null;
    const index = waitlistQueue.findIndex((entry) => entry.uid === uid);
    return index >= 0 ? index + 1 : null;
  }, [uid, registration?.status, waitlistQueue]);

  return {
    registration,
    waitlistQueue,
    waitlistPosition,
    loading,
    error,
  };
}
