import { useEffect, useState } from 'react';
import type { EventAnnouncementDocument } from '../../../shared/types';
import { subscribeToEventAnnouncements } from '../services/notificationService';

export function useEventAnnouncements(eventId: string | undefined) {
  const [announcements, setAnnouncements] = useState<EventAnnouncementDocument[]>([]);
  const [loading, setLoading] = useState<boolean>(Boolean(eventId));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!eventId) {
      setAnnouncements([]);
      setLoading(false);
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);

    const unsubscribe = subscribeToEventAnnouncements(
      eventId,
      (list) => {
        setAnnouncements(list);
        setLoading(false);
        setError(null);
      },
      (err) => {
        setError(err.message);
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, [eventId]);

  return { announcements, loading, error };
}
