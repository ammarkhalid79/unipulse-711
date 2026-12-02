import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { getReadableErrorMessage } from '../../../shared/firebase';
import { Button, ErrorBanner, Input, Modal, Select } from '../../../shared/ui';
import { karachiInputToUtcDate, toKarachiDateTimeInput } from '../../../shared/utils';
import type { EventDocument, VenueDocument } from '../../../shared/types';
import { checkVenueAvailability, type SlotConflictItem } from '../../venues';
import type { RescheduleEventInput } from '../types';

export interface RescheduleModalProps {
  isOpen: boolean;
  onClose: () => void;
  event: EventDocument;
  venues: VenueDocument[];
  isSubmitting: boolean;
  onSubmit: (input: RescheduleEventInput) => Promise<void>;
}

export function RescheduleModal({
  isOpen,
  onClose,
  event,
  venues,
  isSubmitting,
  onSubmit,
}: RescheduleModalProps) {
  const [startTimeLocal, setStartTimeLocal] = useState('');
  const [endTimeLocal, setEndTimeLocal] = useState('');
  const [venueId, setVenueId] = useState('');
  const [slotConflicts, setSlotConflicts] = useState<SlotConflictItem[]>([]);
  const [checkingSlots, setCheckingSlots] = useState(false);
  const [rangeError, setRangeError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen && event) {
      setStartTimeLocal(toKarachiDateTimeInput(event.startTime));
      setEndTimeLocal(toKarachiDateTimeInput(event.endTime));
      setVenueId(event.venueId);
      setSubmitError(null);
    }
  }, [isOpen, event]);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    const startDate = karachiInputToUtcDate(startTimeLocal);
    const endDate = karachiInputToUtcDate(endTimeLocal);

    if (!venueId || !startDate || !endDate) {
      setSlotConflicts([]);
      setRangeError(null);
      setCheckingSlots(false);
      return;
    }

    if (endDate.getTime() <= startDate.getTime()) {
      setSlotConflicts([]);
      setRangeError('New end time must be after the start time.');
      setCheckingSlots(false);
      return;
    }

    setRangeError(null);
    const venueName = venues.find((v) => v.id === venueId)?.name ?? venueId;
    setCheckingSlots(true);

    const timer = window.setTimeout(() => {
      checkVenueAvailability(venueId, venueName, startDate, endDate, event.id)
        .then((conflicts) => {
          if (!active) return;
          setSlotConflicts(conflicts);
          setCheckingSlots(false);
        })
        .catch((err) => {
          if (!active) return;
          setSlotConflicts([]);
          setRangeError(
            err instanceof Error ? err.message : 'Unable to check venue availability.'
          );
          setCheckingSlots(false);
        });
    }, 200);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [isOpen, venueId, startTimeLocal, endTimeLocal, venues, event.id]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    try {
      await onSubmit({ startTimeLocal, endTimeLocal, venueId });
    } catch (err) {
      setSubmitError(getReadableErrorMessage(err));
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Reschedule Event"
      description="All date/time values are entered in campus local time (Asia/Karachi, PKT)."
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        {submitError && <ErrorBanner title="Schedule conflict" message={submitError} />}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Input
            label="New Start Time (PKT)"
            type="datetime-local"
            required
            value={startTimeLocal}
            onChange={(e) => {
              setStartTimeLocal(e.target.value);
              setSubmitError(null);
            }}
          />
          <Input
            label="New End Time (PKT)"
            type="datetime-local"
            required
            value={endTimeLocal}
            onChange={(e) => {
              setEndTimeLocal(e.target.value);
              setSubmitError(null);
            }}
          />
        </div>

        <Select
          label="Venue"
          value={venueId}
          onChange={(e) => {
            setVenueId(e.target.value);
            setSubmitError(null);
          }}
          options={venues.map((v) => ({
            value: v.id,
            label: `${v.name} (Cap: ${v.capacity})`,
          }))}
        />

        {venueId && startTimeLocal && endTimeLocal && (
          <div>
            {rangeError ? (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                {rangeError}
              </div>
            ) : checkingSlots ? (
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs text-slate-600">
                Checking venue slot availability...
              </div>
            ) : slotConflicts.length > 0 ? (
              <div className="rounded-lg border border-red-200 bg-red-50 p-3.5 space-y-1.5">
                <p className="text-xs font-semibold text-red-900 flex items-center gap-1.5">
                  <AlertTriangle className="h-4 w-4 text-red-700 shrink-0" aria-hidden="true" />
                  <span>
                    {slotConflicts.length} conflicting hourly slot
                    {slotConflicts.length === 1 ? '' : 's'} found:
                  </span>
                </p>
                <ul className="space-y-0.5 text-xs text-red-800 pl-5 list-disc font-mono tabular-nums">
                  {slotConflicts.map((c) => (
                    <li key={c.slotId}>
                      {c.label}
                      {c.eventTitle ? ` — ${c.eventTitle}` : ''}
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-3.5 py-2 text-xs text-emerald-900 flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" aria-hidden="true" />
                <span>Requested hourly slots are available.</span>
              </div>
            )}
          </div>
        )}

        <div className="flex justify-end gap-3 pt-2">
          <Button variant="outline" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" isLoading={isSubmitting}>
            Save New Schedule
          </Button>
        </div>
      </form>
    </Modal>
  );
}
