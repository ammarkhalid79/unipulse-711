import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Award,
  Ban,
  Calendar,
  CheckCircle2,
  ClipboardList,
  MapPin,
  QrCode,
  Search,
  Ticket,
  Users,
} from 'lucide-react';
import { useAuth } from '../../../shared/auth';
import { getReadableErrorMessage } from '../../../shared/firebase';
import { formatKarachiDateTime } from '../../../shared/utils';
import type { EventDocument } from '../../../shared/types';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ConfirmDialog,
  EmptyState,
  ErrorBanner,
  TableSkeleton,
  useToast,
} from '../../../shared/ui';
import {
  PaymentStatusLabel,
  RegistrationStatusLabel,
} from '../components/RegistrationStatusLabel';
import { useMyRegistrations } from '../hooks/useMyRegistrations';
import {
  cancelRegistration,
  getEffectiveDeadlines,
  listManagedEventsForRoster,
} from '../services/registrationService';
import type { MyRegistrationItem } from '../types';

type DashboardTab = 'active' | 'waitlisted' | 'past' | 'cancelled';

export function MyRegistrationsPage() {
  const { profile } = useAuth();
  const { success, error: toastError } = useToast();
  const navigate = useNavigate();
  const { items, loading, error, reload } = useMyRegistrations(profile?.uid);

  const [activeTab, setActiveTab] = useState<DashboardTab>('active');
  const [search, setSearch] = useState('');
  const [cancelTarget, setCancelTarget] = useState<MyRegistrationItem | null>(null);
  const [cancelling, setCancelling] = useState(false);

  const [managedEvents, setManagedEvents] = useState<EventDocument[]>([]);
  const [loadingManaged, setLoadingManaged] = useState(false);

  const isManagerRole =
    profile?.role === 'organizer' || profile?.role === 'advisor' || profile?.role === 'admin';

  useEffect(() => {
    if (!profile || !isManagerRole) return;
    let active = true;
    setLoadingManaged(true);
    void listManagedEventsForRoster(profile)
      .then((list) => {
        if (active) setManagedEvents(list);
      })
      .catch(() => {
        // Non-blocking quick access
      })
      .finally(() => {
        if (active) setLoadingManaged(false);
      });
    return () => {
      active = false;
    };
  }, [profile, isManagerRole]);

  const counts = useMemo(() => {
    const confirmedActive = items.filter(
      (i) =>
        i.registration.status === 'confirmed' &&
        i.event.status !== 'completed' &&
        i.event.status !== 'cancelled'
    ).length;
    const waitlisted = items.filter(
      (i) => i.registration.status === 'waitlisted' && i.event.status !== 'cancelled'
    ).length;
    const past = items.filter(
      (i) => i.event.status === 'completed' && i.registration.status !== 'cancelled'
    ).length;
    const overlaps = items.filter((i) => i.overlappingWith.length > 0).length;
    return { confirmedActive, waitlisted, past, overlaps };
  }, [items]);

  const filteredItems = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return items.filter((item) => {
      const { registration, event } = item;

      if (activeTab === 'active') {
        if (registration.status === 'cancelled') return false;
        if (event.status === 'completed' || event.status === 'cancelled') return false;
      } else if (activeTab === 'waitlisted') {
        if (registration.status !== 'waitlisted' || event.status === 'cancelled') return false;
      } else if (activeTab === 'past') {
        if (event.status !== 'completed' || registration.status === 'cancelled') return false;
      } else if (activeTab === 'cancelled') {
        if (registration.status !== 'cancelled' && event.status !== 'cancelled') return false;
      }

      if (!needle) return true;
      return (
        event.title.toLowerCase().includes(needle) ||
        item.venueName.toLowerCase().includes(needle) ||
        item.societyName.toLowerCase().includes(needle) ||
        registration.ticketToken.toLowerCase().includes(needle) ||
        (registration.teamName ?? '').toLowerCase().includes(needle)
      );
    });
  }, [items, activeTab, search]);

  if (!profile) return null;

  const handleConfirmCancel = async () => {
    if (!cancelTarget) return;
    setCancelling(true);
    try {
      const outcome = await cancelRegistration(profile, cancelTarget.event);
      success(
        'Registration cancelled',
        outcome.promotedUid
          ? 'Your seat was released and the next waitlisted participant was promoted.'
          : `Cancelled registration for "${cancelTarget.event.title}".`
      );
      setCancelTarget(null);
      await reload();
    } catch (err) {
      toastError('Cancellation blocked', getReadableErrorMessage(err));
    } finally {
      setCancelling(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* 4-Column Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-5">
            <p className="text-xs font-medium text-slate-500">Confirmed Upcoming</p>
            <p className="mt-1.5 text-2xl font-bold text-slate-900 font-display tabular-nums">
              {counts.confirmedActive}
            </p>
            <p className="mt-1 text-xs text-slate-500">Active reserved seats</p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <p className="text-xs font-medium text-slate-500">Waitlisted</p>
            <p className="mt-1.5 text-2xl font-bold text-amber-700 font-display tabular-nums">
              {counts.waitlisted}
            </p>
            <p className="mt-1 text-xs text-slate-500">Auto-promoted FIFO on cancellation</p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <p className="text-xs font-medium text-slate-500">Schedule Overlaps</p>
            <p
              className={`mt-1.5 text-2xl font-bold font-display tabular-nums ${
                counts.overlaps > 0 ? 'text-amber-700' : 'text-slate-900'
              }`}
            >
              {counts.overlaps}
            </p>
            <p className="mt-1 text-xs text-slate-500">Conflicting time windows</p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <p className="text-xs font-medium text-slate-500">Completed Events</p>
            <p className="mt-1.5 text-2xl font-bold text-slate-900 font-display tabular-nums">
              {counts.past}
            </p>
            <p className="mt-1 text-xs text-slate-500">Past campus participation</p>
          </CardContent>
        </Card>
      </div>

      {/* Overlap Alert Banner if any active conflicts exist */}
      {counts.overlaps > 0 && (
        <div
          role="alert"
          className="rounded-xl border border-amber-300 bg-amber-50 px-5 py-4 flex items-start gap-3 text-amber-950"
        >
          <AlertTriangle className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="text-xs sm:text-sm space-y-1">
            <p className="font-semibold">Schedule Conflict Detected</p>
            <p className="text-amber-900">
              You have {counts.overlaps} active registrations whose schedules overlap. Consider
              cancelling one before its cancellation cutoff so waitlisted peers can take the seat.
            </p>
          </div>
        </div>
      )}

      {/* Student My Events Workspace */}
      <Card>
        <CardHeader className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <CardTitle>My Events & Tickets</CardTitle>
            <CardDescription>
              Track your confirmed tickets, live FIFO waitlist positions, and cancellation cutoffs in
              Asia/Karachi (PKT).
            </CardDescription>
          </div>

          <Link to="/events" className="shrink-0">
            <Button variant="primary" size="sm" leftIcon={<Calendar className="h-4 w-4" />}>
              Browse Events
            </Button>
          </Link>
        </CardHeader>

        <CardContent className="space-y-5">
          {/* Segmented Filter Tabs + Search */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="inline-flex flex-wrap rounded-lg border border-slate-200 bg-slate-100 p-1">
              {(
                [
                  { id: 'active', label: 'Upcoming & Active' },
                  { id: 'waitlisted', label: 'Waitlisted' },
                  { id: 'past', label: 'Completed' },
                  { id: 'cancelled', label: 'Cancelled' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`min-h-[34px] px-3 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    activeTab === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative w-full md:w-72">
              <Search
                className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search title, venue, ticket..."
                className="w-full min-h-[38px] rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
              />
            </div>
          </div>

          {error && <ErrorBanner title="Could not load My Events" message={error} />}

          {loading ? (
            <TableSkeleton rows={4} />
          ) : filteredItems.length === 0 ? (
            <EmptyState
              icon={<Ticket className="h-6 w-6" />}
              title={
                items.length === 0
                  ? 'No event registrations yet'
                  : 'No registrations match this filter'
              }
              description={
                items.length === 0
                  ? 'Explore upcoming campus workshops, competitions, and seminars to reserve your seat.'
                  : 'Switch tabs or clear your search query to inspect other registrations.'
              }
              actionLabel="Explore Campus Events"
              onAction={() => navigate('/events')}
            />
          ) : (
            <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden bg-white">
              {filteredItems.map((item) => {
                const { event, registration, venueName, societyName, waitlistPosition, overlappingWith } =
                  item;
                const { cancellationDeadlineMs } = getEffectiveDeadlines(event);
                const canCancel =
                  (registration.status === 'confirmed' || registration.status === 'waitlisted') &&
                  !registration.checkedIn &&
                  event.status !== 'completed' &&
                  event.status !== 'cancelled' &&
                  Date.now() <= cancellationDeadlineMs;

                return (
                  <div
                    key={item.eventId}
                    className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-slate-50/50 transition-colors"
                  >
                    <div className="space-y-2 min-w-0">
                      <div className="flex flex-wrap items-center gap-2.5 text-xs text-slate-500">
                        <RegistrationStatusLabel
                          status={registration.status}
                          waitlistPosition={waitlistPosition}
                        />
                        <span aria-hidden="true">·</span>
                        <PaymentStatusLabel status={registration.paymentStatus} />
                        <span aria-hidden="true">·</span>
                        <span>{societyName}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {registration.registrationType === 'team'
                            ? `Team: ${registration.teamName ?? 'Team'} (${1 + (registration.teamMembers?.length ?? 0)})`
                            : 'Individual'}
                        </span>
                      </div>

                      <Link
                        to={`/events/${event.id}`}
                        className="block text-base font-semibold text-slate-900 hover:text-emerald-800 transition-colors truncate"
                      >
                        {event.title}
                      </Link>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                        <span className="font-mono tabular-nums">
                          {formatKarachiDateTime(event.startTime)} PKT
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                          <span>{venueName}</span>
                        </span>
                        <span className="font-mono text-slate-700">
                          Ticket: {registration.ticketToken}
                        </span>
                      </div>

                      {registration.promotedAt && registration.status === 'confirmed' && (
                        <p className="text-xs font-medium text-emerald-700 flex items-center gap-1.5">
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>Promoted from waitlist to confirmed seat.</span>
                        </p>
                      )}

                      {overlappingWith.length > 0 && (
                        <p className="text-xs font-medium text-amber-800 flex items-center gap-1.5">
                          <AlertTriangle className="h-3.5 w-3.5 text-amber-700 shrink-0" aria-hidden="true" />
                          <span>
                            Overlaps with: {overlappingWith.map((o) => o.title).join(', ')}
                          </span>
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                      {registration.checkedIn && event.status !== 'cancelled' && (
                        <Link to="/certificates">
                          <Button
                            variant="outline"
                            size="sm"
                            leftIcon={<Award className="h-3.5 w-3.5 text-emerald-700" />}
                          >
                            Feedback & Certificate
                          </Button>
                        </Link>
                      )}
                      {registration.status === 'confirmed' && event.status !== 'cancelled' && (
                        <Link to={`/events/${event.id}/ticket`}>
                          <Button
                            variant="primary"
                            size="sm"
                            leftIcon={<QrCode className="h-3.5 w-3.5" />}
                          >
                            QR Ticket
                          </Button>
                        </Link>
                      )}
                      {canCancel && (
                        <Button
                          variant="danger"
                          size="sm"
                          leftIcon={<Ban className="h-3.5 w-3.5" />}
                          onClick={() => setCancelTarget(item)}
                        >
                          Cancel
                        </Button>
                      )}
                      <Link to={`/events/${event.id}`}>
                        <Button
                          variant="outline"
                          size="sm"
                          rightIcon={<ArrowRight className="h-3.5 w-3.5" />}
                        >
                          Event Details
                        </Button>
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Quick Organizer / Advisor / Admin Rosters Section */}
      {isManagerRole && (
        <Card>
          <CardHeader>
            <div>
              <CardTitle className="flex items-center gap-2">
                <ClipboardList className="h-5 w-5 text-emerald-700" aria-hidden="true" />
                <span>Event Registrant Rosters</span>
              </CardTitle>
              <CardDescription>
                Inspect live registrations, promote waitlisted students, and export CSV attendee lists
                for events you coordinate.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            {loadingManaged ? (
              <div className="p-6">
                <TableSkeleton rows={3} />
              </div>
            ) : managedEvents.length === 0 ? (
              <div className="p-6 text-sm text-slate-500">
                No published, ongoing, or completed events available in your management scope yet.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {managedEvents.map((ev) => (
                  <div
                    key={ev.id}
                    className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">{ev.title}</p>
                      <p className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                        {formatKarachiDateTime(ev.startTime)} PKT · {ev.registeredCount} /{' '}
                        {ev.capacity} confirmed · {ev.status}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <Link to={`/events/${ev.id}/attendance`}>
                        <Button
                          variant="outline"
                          size="sm"
                          leftIcon={<QrCode className="h-3.5 w-3.5" />}
                        >
                          Attendance
                        </Button>
                      </Link>
                      <Link to={`/events/${ev.id}/registrations`}>
                        <Button
                          variant="outline"
                          size="sm"
                          leftIcon={<Users className="h-3.5 w-3.5" />}
                        >
                          View Registrants
                        </Button>
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <ConfirmDialog
        isOpen={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        onConfirm={() => void handleConfirmCancel()}
        title="Cancel Event Registration"
        description={
          cancelTarget?.registration.status === 'confirmed'
            ? `Are you sure you want to cancel "${cancelTarget.event.title}"? Your seat will be released and the oldest waitlisted student will be promoted automatically.`
            : `Remove your waitlist entry for "${cancelTarget?.event.title ?? ''}"?`
        }
        confirmLabel="Confirm Cancellation"
        variant="danger"
        isLoading={cancelling}
      />
    </div>
  );
}
