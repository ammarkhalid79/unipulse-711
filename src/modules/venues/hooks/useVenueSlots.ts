import { useEffect, useState } from 'react';
import { subscribeToVenueSlots } from '../services/venueService';
import type { VenueSlotDocument } from '../types';

export function useVenueSlots(venueId: string | 'all') {
  const [slots, setSlots] = useState<VenueSlotDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    const unsub = subscribeToVenueSlots(
      venueId,
      (list) => {
        setSlots(list);
        setLoading(false);
      },
      (err) => {
        setError(err.message);
        setLoading(false);
      }
    );
    return () => unsub();
  }, [venueId]);

  return { slots, loading, error };
}
