import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Calendar, MapPin, Users } from 'lucide-react';
import { formatKarachiDateTime } from '../../../shared/utils';
import type { EventDocument, SocietyDocument, VenueDocument } from '../../../shared/types';
import { EventStatusIndicator } from './EventStatusIndicator';

export interface EventCardProps {
  event: EventDocument;
  venue?: VenueDocument;
  society?: SocietyDocument;
  showStatus?: boolean;
}

export function EventCard({ event, venue, society, showStatus = false }: EventCardProps) {
  const [imgFailed, setImgFailed] = useState(false);

  const feeLabel = event.fee > 0 ? `PKR ${event.fee.toLocaleString()}` : 'Free';

  return (
    <article className="group rounded-xl border border-slate-200 bg-white overflow-hidden flex flex-col justify-between transition-colors hover:border-slate-300">
      <div>
        <Link to={`/events/${event.id}`} className="block relative aspect-[16/9] bg-slate-900 overflow-hidden">
          {event.posterUrl && !imgFailed ? (
            <img
              src={event.posterUrl}
              alt={`${event.title} event poster`}
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
            />
          ) : (
            <div className="w-full h-full bg-gradient-to-br from-slate-900 via-emerald-950 to-slate-800 flex flex-col items-center justify-center p-4 text-center">
              <Calendar className="h-8 w-8 text-emerald-400/60 mb-2" aria-hidden="true" />
              <span className="text-xs font-medium text-slate-300 line-clamp-1">{event.category}</span>
            </div>
          )}
        </Link>

        <div className="p-5 space-y-3">
          {/* Unboxed metadata kicker */}
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
            <span className="font-medium text-emerald-800">{event.category}</span>
            {society && (
              <>
                <span aria-hidden="true">·</span>
                <span className="truncate max-w-[160px]">{society.name}</span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{feeLabel}</span>
          </div>

          <div>
            <Link
              to={`/events/${event.id}`}
              className="text-base font-semibold text-slate-900 hover:text-emerald-800 transition-colors font-display line-clamp-2"
            >
              {event.title}
            </Link>
            <p className="mt-1.5 text-sm text-slate-600 line-clamp-2 leading-relaxed">{event.description}</p>
          </div>

          <div className="pt-1 space-y-1.5 text-xs text-slate-600">
            <div className="flex items-center gap-2">
              <Calendar className="h-3.5 w-3.5 text-slate-400 shrink-0" aria-hidden="true" />
              <span className="font-mono tabular-nums">
                {formatKarachiDateTime(event.startTime)} PKT
              </span>
            </div>
            <div className="flex items-center gap-2">
              <MapPin className="h-3.5 w-3.5 text-slate-400 shrink-0" aria-hidden="true" />
              <span className="truncate">{venue?.name ?? 'Campus Venue'}</span>
            </div>
            <div className="flex items-center gap-2">
              <Users className="h-3.5 w-3.5 text-slate-400 shrink-0" aria-hidden="true" />
              <span className="tabular-nums">
                {event.registeredCount} / {event.capacity} seats filled
              </span>
            </div>
          </div>
        </div>
      </div>

      <div className="px-5 py-3.5 border-t border-slate-100 flex items-center justify-between gap-3">
        {showStatus ? (
          <EventStatusIndicator status={event.status} />
        ) : (
          <span className="text-xs text-slate-500 truncate">
            {event.eligibility.departments.length === 0
              ? 'Open to all departments'
              : event.eligibility.departments.join(', ')}
          </span>
        )}

        <Link
          to={`/events/${event.id}`}
          className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-800 whitespace-nowrap shrink-0"
        >
          <span>Details</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>
    </article>
  );
}
