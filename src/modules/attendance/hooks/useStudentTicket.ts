import { useEffect, useState } from 'react';
import { subscribeToStudentTicket } from '../services/attendanceService';
import type { StudentTicketBundle } from '../types';

export function useStudentTicket(eventId: string | undefined, uid: string | undefined) {
  const [bundle, setBundle] = useState<StudentTicketBundle | null>(null);
  const [loading, setLoading] = useState(Boolean(eventId && uid));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!eventId || !uid) {
      setBundle(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    const unsub = subscribeToStudentTicket(
      eventId,
      uid,
      (nextBundle) => {
        setBundle(nextBundle);
        setLoading(false);
      },
      (err) => {
        setError(err.message);
        setLoading(false);
      }
    );

    return () => unsub();
  }, [eventId, uid]);

  return { bundle, loading, error };
}
