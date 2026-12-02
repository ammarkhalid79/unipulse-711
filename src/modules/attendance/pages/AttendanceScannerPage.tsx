import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Download,
  QrCode,
  Search,
  UserCheck,
  Users,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../../../shared/auth';
import { getReadableErrorMessage } from '../../../shared/firebase';
import { formatKarachiDateTime } from '../../../shared/utils';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  DataTable,
  EmptyState,
  ErrorBanner,
  PageLoader,
  Select,
  useToast,
  type DataTableColumn,
} from '../../../shared/ui';
import { QrCameraScanner } from '../components/QrCameraScanner';
import { useEventAttendance } from '../hooks/useEventAttendance';
import {
  exportAttendanceCsv,
  performCheckInTransaction,
  verifyAndCheckInByScannedInput,
} from '../services/attendanceService';
import type { CheckInResult, RegistrationDocument } from '../types';

type AttendanceFilterTab = 'all' | 'pending' | 'checked_in';

export function AttendanceScannerPage() {
  const { eventId: routeEventId } = useParams<{ eventId?: string }>();
  const { profile } = useAuth();
  const { success, error: toastError } = useToast();
  const navigate = useNavigate();

  const [selectedEventId, setSelectedEventId] = useState(routeEventId ?? '');
  const {
    managedEvents,
    loadingEvents,
    eventsError,
    event,
    registrations,
    metrics,
    loadingAttendance,
    attendanceError,
  } = useEventAttendance(profile, selectedEventId);

  const [tokenInput, setTokenInput] = useState('');
  const [processingScan, setProcessingScan] = useState(false);
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<CheckInResult | null>(null);
  const [recentHistory, setRecentHistory] = useState<CheckInResult[]>([]);

  const [search, setSearch] = useState('');
  const [rosterTab, setRosterTab] = useState<AttendanceFilterTab>('all');

  useEffect(() => {
    if (routeEventId) {
      setSelectedEventId(routeEventId);
    }
  }, [routeEventId]);

  useEffect(() => {
    if (!selectedEventId && managedEvents.length > 0) {
      setSelectedEventId(managedEvents[0].id);
    }
  }, [selectedEventId, managedEvents]);

  const filteredConfirmed = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return metrics.confirmedList.filter((r) => {
      if (rosterTab === 'pending' && r.checkedIn) return false;
      if (rosterTab === 'checked_in' && !r.checkedIn) return false;
      if (!needle) return true;
      return (
        (r.attendeeName ?? '').toLowerCase().includes(needle) ||
        (r.attendeeEmail ?? '').toLowerCase().includes(needle) ||
        (r.attendeeDepartment ?? '').toLowerCase().includes(needle) ||
        (r.teamName ?? '').toLowerCase().includes(needle) ||
        r.ticketToken.toLowerCase().includes(needle)
      );
    });
  }, [metrics.confirmedList, rosterTab, search]);

  if (!profile) return null;
  if (loadingEvents && managedEvents.length === 0) {
    return <PageLoader message="Loading attendance scanner workspace..." />;
  }

  const recordOutcome = (outcome: CheckInResult) => {
    setLastResult(outcome);
    setRecentHistory((prev) => [outcome, ...prev].slice(0, 6));
    if (outcome.status === 'success') {
      success('Attendee checked in', outcome.message);
    } else {
      toastError(
        outcome.status === 'duplicate' ? 'Duplicate check-in rejected' : 'Invalid ticket',
        outcome.message
      );
    }
  };

  const handleQrOrTokenCheckIn = async (rawValue: string, method: 'qr' | 'token') => {
    if (!selectedEventId) return;
    setProcessingScan(true);
    try {
      const outcome = await verifyAndCheckInByScannedInput(
        profile,
        selectedEventId,
        rawValue,
        registrations,
        method
      );
      recordOutcome(outcome);
      if (method === 'token' && outcome.status === 'success') {
        setTokenInput('');
      }
    } catch (err) {
      toastError('Check-in failed', getReadableErrorMessage(err));
    } finally {
      setProcessingScan(false);
    }
  };

  const handleManualCheckIn = async (target: RegistrationDocument) => {
    if (!selectedEventId) return;
    setBusyUid(target.uid);
    try {
      const outcome = await performCheckInTransaction(profile, {
        eventId: selectedEventId,
        targetUid: target.uid,
        method: 'manual',
      });
      recordOutcome(outcome);
    } catch (err) {
      toastError('Manual check-in failed', getReadableErrorMessage(err));
    } finally {
      setBusyUid(null);
    }
  };

  const latestCheckedInEntry = metrics.checkedInList[0] ?? null;

  const columns: DataTableColumn<RegistrationDocument>[] = [
    {
      key: 'attendee',
      header: 'Confirmed Attendee',
      render: (r) => (
        <div className="min-w-[180px]">
          <p className="font-semibold text-slate-900">{r.attendeeName ?? 'Campus Participant'}</p>
          <p className="text-xs text-slate-500">{r.attendeeEmail ?? r.uid}</p>
          <p className="text-xs text-slate-400">
            {r.attendeeDepartment ?? '—'}
            {r.registrationType === 'team' ? ` · Team: ${r.teamName ?? 'Team'}` : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'token',
      header: 'Ticket Token',
      render: (r) => (
        <span className="font-mono text-xs text-slate-800 whitespace-nowrap">{r.ticketToken}</span>
      ),
    },
    {
      key: 'checkin',
      header: 'Attendance Status',
      render: (r) =>
        r.checkedIn ? (
          <div>
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Checked In</span>
            </p>
            {r.checkedInAt && (
              <p className="text-[11px] font-mono text-slate-500 tabular-nums mt-0.5">
                {formatKarachiDateTime(r.checkedInAt)} PKT
              </p>
            )}
          </div>
        ) : (
          <span className="text-xs font-medium text-slate-500">Pending Arrival</span>
        ),
    },
    {
      key: 'action',
      header: 'Manual Fallback',
      align: 'right',
      render: (r) =>
        r.checkedIn ? (
          <span className="text-xs text-slate-400 font-medium">Verified</span>
        ) : (
          <Button
            type="button"
            variant="primary"
            size="sm"
            disabled={busyUid === r.uid || processingScan}
            isLoading={busyUid === r.uid}
            leftIcon={<UserCheck className="h-3.5 w-3.5" />}
            onClick={() => void handleManualCheckIn(r)}
          >
            Check In
          </Button>
        ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          {routeEventId && (
            <Link
              to={`/events/${routeEventId}`}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>Back to Event</span>
            </Link>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {event && (
            <>
              <Link to={`/events/${event.id}/registrations`}>
                <Button variant="outline" size="sm" leftIcon={<Users className="h-4 w-4" />}>
                  Full Roster
                </Button>
              </Link>
              <Button
                variant="primary"
                size="sm"
                leftIcon={<Download className="h-4 w-4" />}
                disabled={metrics.confirmedList.length === 0}
                onClick={() => {
                  exportAttendanceCsv(event.title, metrics.confirmedList);
                  success(
                    'Attendance CSV exported',
                    `Downloaded ${metrics.confirmedList.length} confirmed attendee records.`
                  );
                }}
              >
                Export Attendance CSV
              </Button>
            </>
          )}
        </div>
      </div>

      {eventsError && <ErrorBanner title="Could not load events" message={eventsError} />}
      {attendanceError && (
        <ErrorBanner title="Attendance stream error" message={attendanceError} />
      )}

      {managedEvents.length === 0 ? (
        <Card>
          <CardContent className="p-6">
            <EmptyState
              icon={<QrCode className="h-6 w-6" />}
              title="No Active Events for Check-In"
              description="Publish an approved event first before opening the volunteer QR attendance scanner."
              actionLabel="Browse Campus Events"
              onAction={() => navigate('/events')}
            />
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Event Selector Bar */}
          <Card>
            <CardContent className="p-5 grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
              <div className="lg:col-span-7">
                <Select
                  label="Active Event for Gate Check-In"
                  value={selectedEventId}
                  onChange={(e) => {
                    setSelectedEventId(e.target.value);
                    setLastResult(null);
                  }}
                  options={managedEvents.map((ev) => ({
                    value: ev.id,
                    label: `${ev.title} (${ev.status.toUpperCase()} · ${formatKarachiDateTime(ev.startTime)} PKT)`,
                  }))}
                />
              </div>

              <div className="lg:col-span-5 flex flex-wrap items-center justify-between lg:justify-end gap-4 text-xs text-slate-600">
                {event && (
                  <div className="text-left lg:text-right">
                    <p className="font-semibold text-slate-900">
                      Status: <span className="capitalize">{event.status}</span>
                    </p>
                    <p className="font-mono tabular-nums text-slate-500 mt-0.5">
                      {event.status === 'completed'
                        ? 'Completed — read-only attendance audit'
                        : 'Live transaction check-in active'}
                    </p>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          {/* 4-Column Live Attendance Counter Strip */}
          {event && (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              <Card>
                <CardContent className="p-5">
                  <p className="text-xs font-medium text-slate-500">Live Checked In</p>
                  <p className="mt-1.5 text-2xl font-bold text-emerald-700 font-display tabular-nums">
                    {metrics.checkedInCount} / {metrics.confirmedCount}
                  </p>
                  <div className="mt-2 h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full bg-emerald-700 transition-all duration-200"
                      style={{ width: `${metrics.percentage}%` }}
                    />
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardContent className="p-5">
                  <p className="text-xs font-medium text-slate-500">Awaiting Arrival</p>
                  <p className="mt-1.5 text-2xl font-bold text-slate-900 font-display tabular-nums">
                    {metrics.pendingCount}
                  </p>
                  <p className="mt-1 text-xs text-slate-500 tabular-nums">
                    {metrics.percentage}% turnout rate
                  </p>
                </CardContent>
              </Card>

              <Card>
                <CardContent className="p-5">
                  <p className="text-xs font-medium text-slate-500">Venue Capacity Fill</p>
                  <p className="mt-1.5 text-2xl font-bold text-slate-900 font-display tabular-nums">
                    {metrics.confirmedCount} / {event.capacity}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">Confirmed registrations</p>
                </CardContent>
              </Card>

              <Card>
                <CardContent className="p-5">
                  <p className="text-xs font-medium text-slate-500">Latest Check-In</p>
                  <p className="mt-1.5 text-sm font-semibold text-slate-900 truncate">
                    {latestCheckedInEntry
                      ? latestCheckedInEntry.attendeeName ?? 'Participant'
                      : 'No check-ins yet'}
                  </p>
                  <p className="mt-1 text-xs font-mono text-slate-500 tabular-nums">
                    {latestCheckedInEntry?.checkedInAt
                      ? `${formatKarachiDateTime(latestCheckedInEntry.checkedInAt)} PKT`
                      : 'Waiting for first scan'}
                  </p>
                </CardContent>
              </Card>
            </div>
          )}

          {/* 2-Column Scanner & Manual Fallback Roster */}
          {loadingAttendance && !event ? (
            <PageLoader message="Syncing event attendance roster..." />
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Left Column: Camera QR Scanner + Token Entry + Scan Result */}
              <div className="lg:col-span-5 space-y-6">
                <Card>
                  <CardHeader>
                    <div>
                      <CardTitle className="flex items-center gap-2">
                        <QrCode className="h-5 w-5 text-emerald-700" aria-hidden="true" />
                        <span>Volunteer QR Scanner</span>
                      </CardTitle>
                      <CardDescription>
                        Uses device camera with atomic duplicate-rejection transactions.
                      </CardDescription>
                    </div>
                  </CardHeader>

                  <CardContent className="space-y-5">
                    <QrCameraScanner
                      disabled={
                        !event ||
                        (event.status !== 'published' && event.status !== 'ongoing')
                      }
                      onScanDecoded={(decoded) => handleQrOrTokenCheckIn(decoded, 'qr')}
                    />

                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void handleQrOrTokenCheckIn(tokenInput, 'token');
                      }}
                      className="pt-4 border-t border-slate-100 space-y-2.5"
                    >
                      <label className="block text-xs font-semibold text-slate-700">
                        Verify by Ticket Token or QR Payload
                      </label>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={tokenInput}
                          onChange={(e) => setTokenInput(e.target.value)}
                          placeholder="e.g. TKT-EVT-USR-9F2A..."
                          className="flex-1 min-w-0 min-h-[40px] rounded-lg border border-slate-300 bg-white px-3 text-sm font-mono text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
                        />
                        <Button
                          type="submit"
                          variant="secondary"
                          size="sm"
                          isLoading={processingScan}
                          disabled={!tokenInput.trim() || !event}
                        >
                          Verify
                        </Button>
                      </div>
                    </form>

                    {lastResult && (
                      <div
                        role="status"
                        className={`rounded-xl border p-4 space-y-1.5 ${
                          lastResult.status === 'success'
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-950'
                            : lastResult.status === 'duplicate'
                              ? 'border-amber-300 bg-amber-50 text-amber-950'
                              : 'border-red-200 bg-red-50 text-red-950'
                        }`}
                      >
                        <div className="flex items-start gap-2.5">
                          {lastResult.status === 'success' ? (
                            <CheckCircle2
                              className="h-5 w-5 text-emerald-700 shrink-0 mt-0.5"
                              aria-hidden="true"
                            />
                          ) : lastResult.status === 'duplicate' ? (
                            <AlertTriangle
                              className="h-5 w-5 text-amber-700 shrink-0 mt-0.5"
                              aria-hidden="true"
                            />
                          ) : (
                            <XCircle
                              className="h-5 w-5 text-red-700 shrink-0 mt-0.5"
                              aria-hidden="true"
                            />
                          )}
                          <div className="min-w-0 space-y-1">
                            <p className="text-sm font-semibold">
                              {lastResult.status === 'success'
                                ? 'Entry Approved'
                                : lastResult.status === 'duplicate'
                                  ? 'Duplicate Check-In Rejected'
                                  : 'Ticket Rejected'}
                            </p>
                            <p className="text-xs leading-relaxed">{lastResult.message}</p>
                            {(lastResult.attendeeDepartment || lastResult.teamName) && (
                              <p className="text-xs opacity-80">
                                {lastResult.attendeeDepartment ?? ''}
                                {lastResult.teamName ? ` · Team ${lastResult.teamName}` : ''}
                              </p>
                            )}
                            <p className="text-[11px] font-mono tabular-nums opacity-75">
                              {lastResult.timestampLabel}
                            </p>
                          </div>
                        </div>
                      </div>
                    )}
                  </CardContent>
                </Card>

                {recentHistory.length > 0 && (
                  <Card>
                    <CardHeader>
                      <div>
                        <CardTitle>Recent Scan Activity</CardTitle>
                        <CardDescription>Latest gate scan outcomes in this session</CardDescription>
                      </div>
                    </CardHeader>
                    <CardContent className="p-0">
                      <div className="divide-y divide-slate-100">
                        {recentHistory.map((item, idx) => (
                          <div
                            key={`${item.timestampLabel}_${idx}`}
                            className="px-5 py-3 flex items-center justify-between gap-3 text-xs"
                          >
                            <div className="min-w-0">
                              <p className="font-semibold text-slate-900 truncate">
                                {item.attendeeName ?? item.ticketToken ?? 'Ticket Scan'}
                              </p>
                              <p className="text-slate-500 truncate">{item.message}</p>
                            </div>
                            <span
                              className={`shrink-0 font-semibold ${
                                item.status === 'success'
                                  ? 'text-emerald-700'
                                  : item.status === 'duplicate'
                                    ? 'text-amber-700'
                                    : 'text-red-700'
                              }`}
                            >
                              {item.status === 'success'
                                ? 'Checked In'
                                : item.status === 'duplicate'
                                  ? 'Duplicate'
                                  : 'Invalid'}
                            </span>
                          </div>
                        ))}
                      </div>
                    </CardContent>
                  </Card>
                )}
              </div>

              {/* Right Column: Manual Check-In Fallback Roster */}
              <Card className="lg:col-span-7">
                <CardHeader>
                  <div>
                    <CardTitle>Manual Check-In Fallback & Live Roster</CardTitle>
                    <CardDescription>
                      Search confirmed attendees by name, email, team, or ticket token to check in
                      manually.
                    </CardDescription>
                  </div>
                </CardHeader>

                <CardContent className="space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-1">
                      {(
                        [
                          { id: 'all', label: `Confirmed (${metrics.confirmedCount})` },
                          { id: 'pending', label: `Pending (${metrics.pendingCount})` },
                          { id: 'checked_in', label: `Checked In (${metrics.checkedInCount})` },
                        ] as const
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setRosterTab(tab.id)}
                          className={`min-h-[34px] px-3 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                            rosterTab === tab.id
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>

                    <div className="relative w-full sm:w-64">
                      <Search
                        className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        type="search"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Search name, email, token..."
                        className="w-full min-h-[38px] rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
                      />
                    </div>
                  </div>

                  {filteredConfirmed.length === 0 ? (
                    <EmptyState
                      icon={<Users className="h-6 w-6" />}
                      title={
                        metrics.confirmedCount === 0
                          ? 'No confirmed attendees yet'
                          : 'No attendees match this filter'
                      }
                      description={
                        metrics.confirmedCount === 0
                          ? 'Confirmed registrations will appear here automatically for gate check-in.'
                          : 'Adjust your search query or switch roster tabs.'
                      }
                    />
                  ) : (
                    <div className="border border-slate-200 rounded-xl overflow-hidden">
                      <DataTable
                        columns={columns}
                        data={filteredConfirmed}
                        rowKey={(row) => row.uid}
                      />
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          )}
        </>
      )}
    </div>
  );
}
