import React, { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import FullCalendar from '@fullcalendar/react';
import dayGridPlugin from '@fullcalendar/react/daygrid';
import timeGridPlugin from '@fullcalendar/react/timegrid';
import interactionPlugin from '@fullcalendar/react/interaction';
import breezyTheme from '@fullcalendar/react/themes/breezy';
import '@fullcalendar/react/skeleton.css';
import '@fullcalendar/react/themes/breezy/theme.css';
import '@fullcalendar/react/themes/breezy/palettes/emerald.css';
import { toKarachiDateTimeInput } from '../../../shared/utils';
import type { EventDocument, VenueDocument } from '../../../shared/types';

export interface EventsCalendarViewProps {
  events: EventDocument[];
  venueMap: Map<string, VenueDocument>;
}

const STATUS_COLORS: Record<string, { bg: string; border: string }> = {
  published: { bg: '#047857', border: '#065f46' },
  ongoing: { bg: '#0f766e', border: '#115e59' },
  approved: { bg: '#0369a1', border: '#075985' },
  submitted: { bg: '#b45309', border: '#92400e' },
  draft: { bg: '#475569', border: '#334155' },
  completed: { bg: '#334155', border: '#1e293b' },
  cancelled: { bg: '#b91c1c', border: '#991b1b' },
};

export function EventsCalendarView({ events, venueMap }: EventsCalendarViewProps) {
  const navigate = useNavigate();

  const calendarEvents = useMemo(
    () =>
      events.map((evt) => {
        const colors = STATUS_COLORS[evt.status] ?? STATUS_COLORS.published;
        const venueName = venueMap.get(evt.venueId)?.name;
        return {
          id: evt.id,
          title: venueName ? `${evt.title} · ${venueName}` : evt.title,
          start: toKarachiDateTimeInput(evt.startTime),
          end: toKarachiDateTimeInput(evt.endTime),
          backgroundColor: colors.bg,
          borderColor: colors.border,
          textColor: '#ffffff',
        };
      }),
    [events, venueMap]
  );

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
        <span>All scheduled times shown in campus local time (Asia/Karachi, PKT).</span>
        <span>Click any event block to open its full detail page.</span>
      </div>

      <div className="fc-institutional text-sm">
        <FullCalendar
          plugins={[dayGridPlugin, timeGridPlugin, interactionPlugin, breezyTheme]}
          initialView="dayGridMonth"
          headerToolbar={{
            left: 'prev,next today',
            center: 'title',
            right: 'dayGridMonth,timeGridWeek,timeGridDay',
          }}
          events={calendarEvents}
          height="auto"
          dayMaxEvents={3}
          eventClick={(info) => {
            navigate(`/events/${info.event.id}`);
          }}
        />
      </div>
    </div>
  );
}
