import { useCallback, useEffect, useState } from 'react';
import { listMyAttendedEventsAndCerts } from '../services/certificateService';
import type { AttendedEventItem } from '../types';

export function useMyCertificates(uid: string | undefined) {
  const [items, setItems] = useState<AttendedEventItem[]>([]);
  const [loading, setLoading] = useState<boolean>(Boolean(uid));
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    if (!uid) {
      setItems([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const list = await listMyAttendedEventsAndCerts(uid);
      setItems(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load attended events.');
    } finally {
      setLoading(false);
    }
  }, [uid]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { items, loading, error, reload };
}
