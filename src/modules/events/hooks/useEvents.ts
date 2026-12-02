import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../../shared/auth';
import { getReadableErrorMessage } from '../../../shared/firebase';
import type { EventDocument, SocietyDocument, VenueDocument } from '../../../shared/types';
import {
  listAccessibleEvents,
  listSocieties,
  listVenues,
} from '../services/eventService';

export function useEvents() {
  const { profile } = useAuth();
  const [events, setEvents] = useState<EventDocument[]>([]);
  const [venues, setVenues] = useState<VenueDocument[]>([]);
  const [societies, setSocieties] = useState<SocietyDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    if (!profile) return;
    setLoading(true);
    setError(null);
    try {
      const [evtList, venueList, socList] = await Promise.all([
        listAccessibleEvents(profile),
        listVenues(),
        listSocieties(),
      ]);
      setEvents(evtList);
      setVenues(venueList);
      setSocieties(socList);
    } catch (err) {
      setError(getReadableErrorMessage(err, 'Unable to load campus events.'));
    } finally {
      setLoading(false);
    }
  }, [profile]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const venueMap = useMemo(
    () => new Map<string, VenueDocument>(venues.map((v) => [v.id, v])),
    [venues]
  );

  const societyMap = useMemo(
    () => new Map<string, SocietyDocument>(societies.map((s) => [s.id, s])),
    [societies]
  );

  return {
    events,
    venues,
    societies,
    venueMap,
    societyMap,
    loading,
    error,
    refresh: loadAll,
  };
}
