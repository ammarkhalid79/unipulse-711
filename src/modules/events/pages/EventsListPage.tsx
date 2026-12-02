import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Calendar as CalendarIcon, ClipboardCheck, LayoutGrid, Plus, Search } from 'lucide-react';
import { useAuth } from '../../../shared/auth';
import { toKarachiDateKey, toDate } from '../../../shared/utils';
import {
  Button,
  Card,
  CardContent,
  EmptyState,
  ErrorBanner,
} from '../../../shared/ui';
import { EventCard } from '../components/EventCard';
import { EventsCalendarView } from '../components/EventsCalendarView';
import { useEvents } from '../hooks/useEvents';
import { DEPARTMENT_LIST, EVENT_CATEGORIES, type EventFilters } from '../types';

const INITIAL_FILTERS: EventFilters = {
  search: '',
  category: 'all',
  department: 'all',
  feeType: 'all',
  datePreset: 'all',
  customDate: '',
  scope: 'public',
};

export function EventsListPage() {
  const { profile } = useAuth();
  const { events, venueMap, societyMap, loading, error, refresh } = useEvents();

  const [filters, setFilters] = useState<EventFilters>(INITIAL_FILTERS);
  const [viewMode, setViewMode] = useState<'grid' | 'calendar'>('grid');

  const canCreate =
    profile?.role === 'organizer' || profile?.role === 'advisor' || profile?.role === 'admin';
  const canReview = profile?.role === 'advisor' || profile?.role === 'admin';

  const todayKey = toKarachiDateKey(new Date());

  const filteredEvents = useMemo(() => {
    const q = filters.search.trim().toLowerCase();
    const now = new Date();
    const weekAhead = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    const currentMonthPrefix = todayKey.slice(0, 7);

    return events.filter((evt) => {
      const isPublicStatus =
        evt.status === 'published' || evt.status === 'ongoing' || evt.status === 'completed';

      if (filters.scope === 'public' && !isPublicStatus) return false;
      if (filters.scope === 'managed' && canCreate) {
        const isMine =
          profile?.role === 'admin' ||
          profile?.role === 'advisor' ||
          evt.createdBy === profile?.uid ||
          Boolean(profile?.societyIds.includes(evt.societyId));
        if (!isMine) return false;
      }

      if (filters.category !== 'all' && evt.category !== filters.category) return false;
      if (filters.feeType === 'free' && evt.fee > 0) return false;
      if (filters.feeType === 'paid' && evt.fee <= 0) return false;

      if (filters.department !== 'all') {
        const depts = evt.eligibility?.departments ?? [];
        if (depts.length > 0 && !depts.includes(filters.department)) return false;
      }

      const evtDateKey = toKarachiDateKey(evt.startTime);
      const evtStart = toDate(evt.startTime);
      if (filters.datePreset === 'today' && evtDateKey !== todayKey) return false;
      if (filters.datePreset === 'month' && !evtDateKey.startsWith(currentMonthPrefix)) return false;
      if (
        filters.datePreset === 'week' &&
        (!evtStart || evtStart < now || evtStart > weekAhead)
      ) {
        return false;
      }
      if (filters.datePreset === 'custom' && filters.customDate && evtDateKey !== filters.customDate) {
        return false;
      }

      if (q) {
        const venueName = venueMap.get(evt.venueId)?.name.toLowerCase() ?? '';
        const societyName = societyMap.get(evt.societyId)?.name.toLowerCase() ?? '';
        const matches =
          evt.title.toLowerCase().includes(q) ||
          evt.description.toLowerCase().includes(q) ||
          evt.category.toLowerCase().includes(q) ||
          venueName.includes(q) ||
          societyName.includes(q);
        if (!matches) return false;
      }

      return true;
    });
  }, [events, filters, canCreate, profile, todayKey, venueMap, societyMap]);

  const pendingCount = useMemo(
    () => events.filter((e) => e.status === 'submitted').length,
    [events]
  );

  const hasActiveFilters =
    filters.search !== '' ||
    filters.category !== 'all' ||
    filters.department !== 'all' ||
    filters.feeType !== 'all' ||
    filters.datePreset !== 'all';

  return (
    <div className="space-y-6">
      {/* Header Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 font-display">Campus Events Directory</h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Discover upcoming university workshops, seminars, and society activities in PKT time.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {canReview && (
            <Link to="/events/approvals">
              <Button variant="outline" size="md" leftIcon={<ClipboardCheck className="h-4 w-4" />}>
                <span>Approval Queue ({pendingCount})</span>
              </Button>
            </Link>
          )}
          {canCreate && (
            <Link to="/events/new">
              <Button variant="primary" size="md" leftIcon={<Plus className="h-4 w-4" />}>
                <span>Create Event</span>
              </Button>
            </Link>
          )}
        </div>
      </div>

      {/* Filters & View Switcher Card */}
      <Card>
        <CardContent className="p-4 sm:p-5 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3">
              {canCreate && (
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setFilters((f) => ({ ...f, scope: 'public' }))}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      filters.scope === 'public'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Published Directory
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilters((f) => ({ ...f, scope: 'managed' }))}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      filters.scope === 'managed'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    All Managed Events
                  </button>
                </div>
              )}

              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setViewMode('grid')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    viewMode === 'grid'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Grid</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('calendar')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    viewMode === 'calendar'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <CalendarIcon className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Calendar</span>
                </button>
              </div>
            </div>

            <div className="relative w-full lg:w-80">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={filters.search}
                onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))}
                placeholder="Search title, society, venue..."
                aria-label="Search campus events"
                className="w-full min-h-[38px] rounded-lg border border-slate-300 bg-white pl-9 pr-3.5 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 pt-2 border-t border-slate-100">
            <select
              aria-label="Filter by category"
              value={filters.category}
              onChange={(e) => setFilters((f) => ({ ...f, category: e.target.value }))}
              className="min-h-[38px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 focus:outline-none focus:border-emerald-700"
            >
              <option value="all">All Categories</option>
              {EVENT_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by eligible department"
              value={filters.department}
              onChange={(e) => setFilters((f) => ({ ...f, department: e.target.value }))}
              className="min-h-[38px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 focus:outline-none focus:border-emerald-700"
            >
              <option value="all">All Departments</option>
              {DEPARTMENT_LIST.map((dept) => (
                <option key={dept} value={dept}>
                  {dept}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by entry fee"
              value={filters.feeType}
              onChange={(e) =>
                setFilters((f) => ({ ...f, feeType: e.target.value as EventFilters['feeType'] }))
              }
              className="min-h-[38px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 focus:outline-none focus:border-emerald-700"
            >
              <option value="all">Free & Paid Events</option>
              <option value="free">Free Only</option>
              <option value="paid">Paid Only</option>
            </select>

            <select
              aria-label="Filter by date range"
              value={filters.datePreset}
              onChange={(e) =>
                setFilters((f) => ({
                  ...f,
                  datePreset: e.target.value as EventFilters['datePreset'],
                }))
              }
              className="min-h-[38px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 focus:outline-none focus:border-emerald-700"
            >
              <option value="all">Any Date</option>
              <option value="today">Today (PKT)</option>
              <option value="week">Next 7 Days</option>
              <option value="month">This Month</option>
              <option value="custom">Specific Date</option>
            </select>

            {filters.datePreset === 'custom' ? (
              <input
                type="date"
                aria-label="Select specific date"
                value={filters.customDate}
                onChange={(e) => setFilters((f) => ({ ...f, customDate: e.target.value }))}
                className="min-h-[38px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 focus:outline-none focus:border-emerald-700"
              />
            ) : (
              <div className="flex items-center justify-between lg:justify-end gap-2 px-1">
                <span className="text-xs text-slate-500 font-mono tabular-nums">
                  {filteredEvents.length} events
                </span>
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={() => setFilters((f) => ({ ...INITIAL_FILTERS, scope: f.scope }))}
                    className="text-xs font-semibold text-emerald-700 hover:underline cursor-pointer"
                  >
                    Reset
                  </button>
                )}
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Content Viewport */}
      {error ? (
        <ErrorBanner title="Failed to load events" message={error} onRetry={() => void refresh()} />
      ) : loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
          {[1, 2, 3].map((idx) => (
            <div key={idx} className="rounded-xl border border-slate-200 bg-white overflow-hidden">
              <div className="aspect-[16/9] bg-slate-100 animate-pulse" />
              <div className="p-5 space-y-3">
                <div className="h-3 w-1/2 bg-slate-100 rounded animate-pulse" />
                <div className="h-5 w-4/5 bg-slate-100 rounded animate-pulse" />
                <div className="h-4 w-full bg-slate-100 rounded animate-pulse" />
              </div>
            </div>
          ))}
        </div>
      ) : filteredEvents.length === 0 ? (
        <EmptyState
          icon={<CalendarIcon className="h-8 w-8" />}
          title="No matching campus events"
          description={
            hasActiveFilters
              ? 'No events match your current search or filter criteria.'
              : filters.scope === 'public'
                ? 'No published events are scheduled yet.'
                : 'No managed events created yet.'
          }
          actionLabel={hasActiveFilters ? 'Clear Filters' : canCreate ? 'Create First Event' : undefined}
          onAction={
            hasActiveFilters
              ? () => setFilters((f) => ({ ...INITIAL_FILTERS, scope: f.scope }))
              : canCreate
                ? () => {
                    window.location.href = '/events/new';
                  }
                : undefined
          }
        />
      ) : viewMode === 'calendar' ? (
        <EventsCalendarView events={filteredEvents} venueMap={venueMap} />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
          {filteredEvents.map((evt) => (
            <EventCard
              key={evt.id}
              event={evt}
              venue={venueMap.get(evt.venueId)}
              society={societyMap.get(evt.societyId)}
              showStatus={filters.scope === 'managed'}
            />
          ))}
        </div>
      )}
    </div>
  );
}
