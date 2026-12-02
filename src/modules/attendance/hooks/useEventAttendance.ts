import { useEffect, useMemo, useState } from 'react';
import {
  listManagedAttendanceEvents,
  subscribeToEventAttendance,
} from '../services/attendanceService';
import type { EventDocument, RegistrationDocument, UserDocument } from '../types';

export function useEventAttendance(
  user: UserDocument | null,
  selectedEventId: string
) {
  const [managedEvents, setManagedEvents] = useState<EventDocument[]>([]);
  const [loadingEvents, setLoadingEvents] = useState(true);
  const [eventsError, setEventsError] = useState<string | null>(null);

  const [event, setEvent] = useState<EventDocument | null>(null);
  const [registrations, setRegistrations] = useState<RegistrationDocument[]>([]);
  const [loadingAttendance, setLoadingAttendance] = useState(false);
  const [attendanceError, setAttendanceError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) {
      setManagedEvents([]);
      setLoadingEvents(false);
      return;
    }

    let active = true;
    setLoadingEvents(true);
    setEventsError(null);

    void listManagedAttendanceEvents(user)
      .then((list) => {
        if (!active) return;
        setManagedEvents(list);
      })
      .catch((err) => {
        if (!active) return;
        setEventsError(err instanceof Error ? err.message : 'Unable to load events.');
      })
      .finally(() => {
        if (active) setLoadingEvents(false);
      });

    return () => {
      active = false;
    };
  }, [user]);

  useEffect(() => {
    if (!selectedEventId) {
      setEvent(null);
      setRegistrations([]);
      setLoadingAttendance(false);
      return;
    }

    setLoadingAttendance(true);
    setAttendanceError(null);

    const unsub = subscribeToEventAttendance(
      selectedEventId,
      (ev) => {
        setEvent(ev);
        setLoadingAttendance(false);
      },
      (regs) => {
        setRegistrations(regs);
        setLoadingAttendance(false);
      },
      (err) => {
        setAttendanceError(err.message);
        setLoadingAttendance(false);
      }
    );

    return () => unsub();
  }, [selectedEventId]);

  const metrics = useMemo(() => {
    const confirmedList = registrations.filter((r) => r.status === 'confirmed');
    const checkedInList = confirmedList.filter((r) => r.checkedIn);
    const pendingList = confirmedList.filter((r) => !r.checkedIn);
    const confirmedCount = confirmedList.length;
    const checkedInCount = checkedInList.length;
    const pendingCount = pendingList.length;
    const percentage =
      confirmedCount > 0 ? Math.round((checkedInCount / confirmedCount) * 100) : 0;

    return {
      confirmedList,
      checkedInList,
      pendingList,
      confirmedCount,
      checkedInCount,
      pendingCount,
      percentage,
    };
  }, [registrations]);

  return {
    managedEvents,
    loadingEvents,
    eventsError,
    event,
    registrations,
    metrics,
    loadingAttendance,
    attendanceError,
  };
}
