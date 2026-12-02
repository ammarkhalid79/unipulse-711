import { useEffect, useState } from 'react';
import type { EventDocument } from '../../../shared/types';
import {
  subscribeToEventRegistrations,
  subscribeToEventSummary,
  subscribeToWaitlistQueue,
} from '../services/registrationService';
import type { RegistrationDocument, WaitlistEntryDocument } from '../types';

export function useEventRegistrants(eventId: string | undefined) {
  const [event, setEvent] = useState<EventDocument | null>(null);
  const [registrations, setRegistrations] = useState<RegistrationDocument[]>([]);
  const [waitlistQueue, setWaitlistQueue] = useState<WaitlistEntryDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!eventId) {
      setEvent(null);
      setRegistrations([]);
      setWaitlistQueue([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    let eventLoaded = false;
    let regsLoaded = false;
    const maybeDone = () => {
      if (eventLoaded && regsLoaded) {
        setLoading(false);
      }
    };

    const unsubEvent = subscribeToEventSummary(
      eventId,
      (ev) => {
        setEvent(ev);
        eventLoaded = true;
        maybeDone();
      },
      (err) => {
        setError(err.message);
        setLoading(false);
      }
    );

    const unsubRegs = subscribeToEventRegistrations(
      eventId,
      (list) => {
        setRegistrations(list);
        regsLoaded = true;
        maybeDone();
      },
      (err) => {
        setError(err.message);
        setLoading(false);
      }
    );

    const unsubQueue = subscribeToWaitlistQueue(
      eventId,
      (entries) => {
        setWaitlistQueue(entries);
      },
      () => {
        // Non-blocking
      }
    );

    return () => {
      unsubEvent();
      unsubRegs();
      unsubQueue();
    };
  }, [eventId]);

  return { event, registrations, waitlistQueue, loading, error };
}
