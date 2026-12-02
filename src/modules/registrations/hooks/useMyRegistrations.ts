import { useCallback, useEffect, useState } from 'react';
import { getReadableErrorMessage } from '../../../shared/firebase';
import { listMyRegistrations } from '../services/registrationService';
import type { MyRegistrationItem } from '../types';

export function useMyRegistrations(uid: string | undefined) {
  const [items, setItems] = useState<MyRegistrationItem[]>([]);
  const [loading, setLoading] = useState(true);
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
      const data = await listMyRegistrations(uid);
      setItems(data);
    } catch (err) {
      setError(getReadableErrorMessage(err, 'Failed to load your event registrations.'));
    } finally {
      setLoading(false);
    }
  }, [uid]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { items, loading, error, reload };
}
