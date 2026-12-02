import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import FullCalendar from '@fullcalendar/react';
import dayGridPlugin from '@fullcalendar/react/daygrid';
import timeGridPlugin from '@fullcalendar/react/timegrid';
import interactionPlugin from '@fullcalendar/react/interaction';
import breezyTheme from '@fullcalendar/react/themes/breezy';
import '@fullcalendar/react/skeleton.css';
import '@fullcalendar/react/themes/breezy/theme.css';
import '@fullcalendar/react/themes/breezy/palettes/emerald.css';
import { CalendarDays, CheckCircle2, Clock, Lock, Plus } from 'lucide-react';
import { toKarachiDateKey } from '../../../shared/utils';
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Select } from '../../../shared/ui';
import { formatHour12, parseSlotDateAndHour } from '../services/venueService';
import type { VenueDocument, VenueSlotDocument } from '../types';

interface VenueAvailabilityCalendarProps {
  venues: VenueDocument[];
  slots: VenueSlotDocument[];
  selectedVenueId: string;
  onSelectVenueId: (venueId: string) => void;
}

const DEFAULT_HOURS = Array.from({ length: 16 }, (_, idx) => idx + 7); // 07:00 - 22:00 PKT

function addDaysToDateStr(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function VenueAvailabilityCalendar({
  venues,
  slots,
  selectedVenueId,
  onSelectVenueId,
}: VenueAvailabilityCalendarProps) {
  const navigate = useNavigate();
  const [viewMode, setViewMode] = useState<'grid' | 'calendar'>('grid');
  const [selectedDate, setSelectedDate] = useState<string>(() => toKarachiDateKey(new Date()));

  const venueMap = useMemo(() => new Map(venues.map((v) => [v.id, v])), [venues]);

  const parsedSlots = useMemo(() => {
    return slots
      .map((slot) => {
        const parsed = parseSlotDateAndHour(slot);
        if (!parsed) return null;
        return { slot, date: parsed.date, hour: parsed.hour };
      })
      .filter((x): x is { slot: VenueSlotDocument; date: string; hour: number } => x !== null);
  }, [slots]);

  // Group contiguous hourly slots for FullCalendar display
  const calendarEvents = useMemo(() => {
    const groups = new Map<
      string,
      { eventId: string; venueId: string; date: string; hours: number[]; title?: string }
    >();

    parsedSlots.forEach(({ slot, date, hour }) => {
      const key = `${slot.venueId}_${slot.eventId}_${date}`;
      const existing = groups.get(key);
      if (existing) {
        existing.hours.push(hour);
      } else {
        groups.set(key, {
          eventId: slot.eventId,
          venueId: slot.venueId,
          date,
          hours: [hour],
          title: slot.eventTitle,
        });
      }
    });

    const eventsOut: Array<{
      id: string;
      title: string;
      start: string;
      end: string;
      backgroundColor: string;
      borderColor: string;
      textColor: string;
      extendedProps: { eventId: string };
    }> = [];

    groups.forEach((group, groupKey) => {
      const sorted = [...group.hours].sort((a, b) => a - b);
      let rangeStart = sorted[0];
      let prev = sorted[0];
      const venueName = venueMap.get(group.venueId)?.name ?? group.venueId;
      const displayTitle = group.title ? `${venueName} · ${group.title}` : `${venueName} · Reserved`;

      const pushRange = (startH: number, endHExclusive: number) => {
        const startStr = `${group.date}T${String(startH).padStart(2, '0')}:00`;
        const endDateStr = endHExclusive >= 24 ? addDaysToDateStr(group.date, 1) : group.date;
        const endHourMod = endHExclusive % 24;
        const endStr = `${endDateStr}T${String(endHourMod).padStart(2, '0')}:00`;
        eventsOut.push({
          id: `${groupKey}_${startH}`,
          title: displayTitle,
          start: startStr,
          end: endStr,
          backgroundColor: '#047857',
          borderColor: '#065f46',
          textColor: '#ffffff',
          extendedProps: { eventId: group.eventId },
        });
      };

      for (let i = 1; i < sorted.length; i++) {
        if (sorted[i] === prev + 1) {
          prev = sorted[i];
        } else {
          pushRange(rangeStart, prev + 1);
          rangeStart = sorted[i];
          prev = sorted[i];
        }
      }
      pushRange(rangeStart, prev + 1);
    });

    return eventsOut;
  }, [parsedSlots, venueMap]);

  // Day slot lookup for selectedDate
  const daySlotsByVenueAndHour = useMemo(() => {
    const map = new Map<string, VenueSlotDocument>();
    parsedSlots.forEach(({ slot, date, hour }) => {
      if (date === selectedDate) {
        map.set(`${slot.venueId}_${hour}`, slot);
      }
    });
    return map;
  }, [parsedSlots, selectedDate]);

  const hoursToDisplay = useMemo(() => {
    const hourSet = new Set(DEFAULT_HOURS);
    parsedSlots.forEach(({ date, hour }) => {
      if (date === selectedDate) hourSet.add(hour);
    });
    return Array.from(hourSet).sort((a, b) => a - b);
  }, [parsedSlots, selectedDate]);

  const activeVenue = selectedVenueId !== 'all' ? venueMap.get(selectedVenueId) : undefined;

  const buildBookingLink = (venueId: string, hour: number) => {
    const startParam = `${selectedDate}T${String(hour).padStart(2, '0')}:00`;
    const nextHour = hour + 1;
    const endDate = nextHour >= 24 ? addDaysToDateStr(selectedDate, 1) : selectedDate;
    const endParam = `${endDate}T${String(nextHour % 24).padStart(2, '0')}:00`;
    return `/events/new?venueId=${encodeURIComponent(venueId)}&start=${encodeURIComponent(
      startParam
    )}&end=${encodeURIComponent(endParam)}`;
  };

  return (
    <Card>
      <CardHeader className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <CardTitle className="flex items-center gap-2">
            <CalendarDays className="h-5 w-5 text-emerald-700" aria-hidden="true" />
            <span>Venue Availability Calendar</span>
          </CardTitle>
          <CardDescription>
            Hourly slot locks (Asia/Karachi, PKT) prevent double booking across societies and events.
          </CardDescription>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className={`min-h-[34px] px-3 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                viewMode === 'grid'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Hourly Slots
            </button>
            <button
              type="button"
              onClick={() => setViewMode('calendar')}
              className={`min-h-[34px] px-3 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                viewMode === 'calendar'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              FullCalendar
            </button>
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-5">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
          <div className="md:col-span-6">
            <Select
              label="Filter by Venue"
              value={selectedVenueId}
              onChange={(e) => onSelectVenueId(e.target.value)}
              options={[
                { value: 'all', label: 'All Campus Venues' },
                ...venues.map((v) => ({
                  value: v.id,
                  label: `${v.name} (Cap: ${v.capacity})`,
                })),
              ]}
            />
          </div>

          {viewMode === 'grid' && (
            <div className="md:col-span-4">
              <label className="block text-sm font-medium text-slate-700 mb-1.5">
                Inspect Date (PKT)
              </label>
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="w-full min-h-[40px] rounded-lg border border-slate-300 bg-white px-3 text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
              />
            </div>
          )}
        </div>

        {venues.length === 0 ? (
          <p className="text-sm text-slate-500">
            Create at least one campus venue below to view hourly availability.
          </p>
        ) : viewMode === 'calendar' ? (
          <div className="fc-institutional text-sm border border-slate-200 rounded-xl p-4 bg-white">
            <FullCalendar
              plugins={[dayGridPlugin, timeGridPlugin, interactionPlugin, breezyTheme]}
              initialView="timeGridWeek"
              headerToolbar={{
                left: 'prev,next today',
                center: 'title',
                right: 'dayGridMonth,timeGridWeek,timeGridDay',
              }}
              events={calendarEvents}
              height="auto"
              slotMinTime="07:00:00"
              slotMaxTime="23:00:00"
              allDaySlot={false}
              eventClick={(info) => {
                const eventId = info.event.extendedProps?.eventId as string | undefined;
                if (eventId) navigate(`/events/${eventId}`);
              }}
              dateClick={(info) => {
                setSelectedDate(info.dateStr.slice(0, 10));
                setViewMode('grid');
              }}
            />
          </div>
        ) : activeVenue ? (
          <div className="border border-slate-200 rounded-xl overflow-hidden divide-y divide-slate-100 bg-white">
            {hoursToDisplay.map((hour) => {
              const slot = daySlotsByVenueAndHour.get(`${activeVenue.id}_${hour}`);
              const nextHour = (hour + 1) % 24;
              return (
                <div
                  key={hour}
                  className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors"
                >
                  <div className="flex items-center gap-4 min-w-0">
                    <span className="font-mono text-xs font-semibold text-slate-800 tabular-nums whitespace-nowrap">
                      {formatHour12(hour)} – {formatHour12(nextHour)}
                    </span>

                    {slot ? (
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-800 min-w-0">
                        <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span className="truncate">
                          Booked{slot.eventTitle ? ` · ${slot.eventTitle}` : ''}
                        </span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>Available</span>
                      </span>
                    )}
                  </div>

                  <div className="shrink-0">
                    {slot ? (
                      <Link to={`/events/${slot.eventId}`}>
                        <Button variant="outline" size="sm">
                          View Event
                        </Button>
                      </Link>
                    ) : (
                      <Link to={buildBookingLink(activeVenue.id, hour)}>
                        <Button
                          variant="outline"
                          size="sm"
                          leftIcon={<Plus className="h-3.5 w-3.5" />}
                        >
                          Book This Hour
                        </Button>
                      </Link>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="overflow-x-auto border border-slate-200 rounded-xl bg-white">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70">
                  <th className="px-4 py-3 text-xs font-semibold text-slate-600 whitespace-nowrap">
                    Hour (PKT)
                  </th>
                  {venues.map((v) => (
                    <th
                      key={v.id}
                      className="px-4 py-3 text-xs font-semibold text-slate-600 whitespace-nowrap"
                    >
                      <button
                        type="button"
                        onClick={() => onSelectVenueId(v.id)}
                        className="hover:text-emerald-800 hover:underline cursor-pointer text-left"
                      >
                        {v.name}
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {hoursToDisplay.map((hour) => {
                  const nextHour = (hour + 1) % 24;
                  return (
                    <tr key={hour} className="hover:bg-slate-50/50">
                      <td className="px-4 py-2.5 text-xs font-mono font-semibold text-slate-700 tabular-nums whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5">
                          <Clock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                          {formatHour12(hour)} – {formatHour12(nextHour)}
                        </span>
                      </td>
                      {venues.map((v) => {
                        const slot = daySlotsByVenueAndHour.get(`${v.id}_${hour}`);
                        return (
                          <td key={v.id} className="px-4 py-2.5 text-xs whitespace-nowrap">
                            {slot ? (
                              <Link
                                to={`/events/${slot.eventId}`}
                                className="inline-flex items-center gap-1 font-semibold text-amber-800 hover:underline"
                              >
                                <Lock className="h-3 w-3 shrink-0" aria-hidden="true" />
                                <span className="max-w-[140px] truncate">
                                  {slot.eventTitle || 'Booked'}
                                </span>
                              </Link>
                            ) : (
                              <Link
                                to={buildBookingLink(v.id, hour)}
                                className="inline-flex items-center gap-1 font-medium text-emerald-700 hover:underline"
                              >
                                <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                                <span>Free</span>
                              </Link>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
