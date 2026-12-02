import { useCallback, useEffect, useMemo, useState } from 'react';
import { getReadableErrorMessage } from '../../../shared/firebase';
import type { EventDocument, SocietyDocument, VenueDocument } from '../../../shared/types';
import {
  listSocieties,
  listVenues,
  subscribeToSubmittedEvents,
} from '../services/eventService';

export function useEventApprovals(enabled: boolean) {
  const [submittedEvents, setSubmittedEvents] = useState<EventDocument[]>([]);
  const [venues, setVenues] = useState<VenueDocument[]>([]);
  const [societies, setSocieties] = useState<SocietyDocument[]>([]);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState<string | null>(null);

  const loadMetadata = useCallback(async () => {
    try {
      const [venueList, socList] = await Promise.all([listVenues(), listSocieties()]);
      setVenues(venueList);
      setSocieties(socList);
    } catch {
      // Non-blocking lookup failure
    }
  }, []);

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    void loadMetadata();

    const unsub = subscribeToSubmittedEvents(
      (list) => {
        setSubmittedEvents(list);
        setLoading(false);
      },
      (err) => {
        setError(getReadableErrorMessage(err, 'Unable to load approval queue.'));
        setLoading(false);
      }
    );

    return () => unsub();
  }, [enabled, loadMetadata]);

  const venueMap = useMemo(() => new Map(venues.map((v) => [v.id, v])), [venues]);
  const societyMap = useMemo(() => new Map(societies.map((s) => [s.id, s])), [societies]);

  return {
    submittedEvents,
    venueMap,
    societyMap,
    loading,
    error,
  };
}
