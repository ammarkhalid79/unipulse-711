import { useEffect, useState } from 'react';
import { subscribeToVenues } from '../services/venueService';
import type { VenueDocument } from '../types';

export function useVenues() {
  const [venues, setVenues] = useState<VenueDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    const unsub = subscribeToVenues(
      (list) => {
        setVenues(list);
        setLoading(false);
      },
      (err) => {
        setError(err.message);
        setLoading(false);
      }
    );
    return () => unsub();
  }, []);

  return { venues, loading, error };
}
