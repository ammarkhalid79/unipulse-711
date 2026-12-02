import { useEffect, useState } from 'react';
import { getReadableErrorMessage } from '../../../shared/firebase';
import type { EventDocument, SocietyDocument, VenueDocument } from '../../../shared/types';
import {
  listSocieties,
  listVenues,
  subscribeToEventById,
} from '../services/eventService';

export function useEventDetail(eventId: string | undefined) {
  const [event, setEvent] = useState<EventDocument | null>(null);
  const [venues, setVenues] = useState<VenueDocument[]>([]);
  const [societies, setSocieties] = useState<SocietyDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!eventId) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    void Promise.all([listVenues(), listSocieties()])
      .then(([vList, sList]) => {
        setVenues(vList);
        setSocieties(sList);
      })
      .catch(() => {
        // Non-fatal metadata fallback
      });

    const unsub = subscribeToEventById(
      eventId,
      (docData) => {
        setEvent(docData);
        setLoading(false);
      },
      (err) => {
        setError(getReadableErrorMessage(err, 'Unable to load event details.'));
        setLoading(false);
      }
    );

    return () => unsub();
  }, [eventId]);

  const venue = event ? venues.find((v) => v.id === event.venueId) ?? null : null;
  const society = event ? societies.find((s) => s.id === event.societyId) ?? null : null;

  return {
    event,
    venue,
    society,
    venues,
    societies,
    loading,
    error,
  };
}
