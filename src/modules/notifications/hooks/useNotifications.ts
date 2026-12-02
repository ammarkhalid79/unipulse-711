import { useEffect, useMemo, useState } from 'react';
import type { NotificationDocument } from '../../../shared/types';
import { subscribeToMyNotifications } from '../services/notificationService';

export function useNotifications(uid: string | undefined) {
  const [notifications, setNotifications] = useState<NotificationDocument[]>([]);
  const [loading, setLoading] = useState<boolean>(Boolean(uid));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!uid) {
      setNotifications([]);
      setLoading(false);
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);

    const unsubscribe = subscribeToMyNotifications(
      uid,
      (items) => {
        setNotifications(items);
        setLoading(false);
        setError(null);
      },
      (err) => {
        setError(err.message);
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, [uid]);

  const unreadCount = useMemo(
    () => notifications.reduce((count, item) => (item.read ? count : count + 1), 0),
    [notifications]
  );

  return { notifications, unreadCount, loading, error };
}

export function useUnreadNotificationCount(uid: string | undefined): number {
  const { unreadCount } = useNotifications(uid);
  return unreadCount;
}
