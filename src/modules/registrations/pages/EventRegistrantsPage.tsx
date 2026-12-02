import React, { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowUpRight,
  CheckCircle2,
  Download,
  QrCode,
  Search,
  Users,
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
import {
  PaymentStatusLabel,
  RegistrationStatusLabel,
} from '../components/RegistrationStatusLabel';
import { useEventRegistrants } from '../hooks/useEventRegistrants';
import {
  exportRegistrationsCsv,
  promoteWaitlistedAttendee,
  updateRegistrationPaymentStatus,
} from '../services/registrationService';
import type { RegistrationDocument, RegistrationStatus, RegistrationType } from '../types';

export function EventRegistrantsPage() {
  const { eventId } = useParams<{ eventId: string }>();
  const { profile } = useAuth();
  const { success, error: toastError } = useToast();
  const { event, registrations, waitlistQueue, loading, error } = useEventRegistrants(eventId);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | RegistrationStatus>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | RegistrationType>('all');
  const [busyUid, setBusyUid] = useState<string | null>(null);

  const waitlistOrderMap = useMemo(() => {
    const map = new Map<string, number>();
    waitlistQueue.forEach((entry, index) => map.set(entry.uid, index + 1));
    return map;
  }, [waitlistQueue]);

  const metrics = useMemo(() => {
    const confirmed = registrations.filter((r) => r.status === 'confirmed').length;
    const waitlisted = registrations.filter((r) => r.status === 'waitlisted').length;
    const checkedIn = registrations.filter((r) => r.checkedIn).length;
    const paidCount = registrations.filter((r) => r.paymentStatus === 'paid').length;
    const pendingCount = registrations.filter((r) => r.paymentStatus === 'pending').length;
    return { confirmed, waitlisted, checkedIn, paidCount, pendingCount };
  }, [registrations]);

  const filteredRegistrations = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return registrations.filter((r) => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (typeFilter !== 'all' && (r.registrationType ?? 'individual') !== typeFilter) return false;
      if (!needle) return true;
      const memberMatch = (r.teamMembers ?? []).some(
        (m) =>
          m.name.toLowerCase().includes(needle) ||
          m.email.toLowerCase().includes(needle)
      );
      return (
        (r.attendeeName ?? '').toLowerCase().includes(needle) ||
        (r.attendeeEmail ?? '').toLowerCase().includes(needle) ||
        (r.attendeeDepartment ?? '').toLowerCase().includes(needle) ||
        (r.teamName ?? '').toLowerCase().includes(needle) ||
        r.ticketToken.toLowerCase().includes(needle) ||
        memberMatch
      );
    });
  }, [registrations, statusFilter, typeFilter, search]);

  if (!profile) return null;
  if (loading) return <PageLoader message="Loading event registrants..." />;
  if (error) return <ErrorBanner title="Could not load registrants" message={error} />;
  if (!event) {
    return (
      <div className="space-y-4">
        <ErrorBanner title="Event not found" message="This event does not exist or is restricted." />
        <Link to="/events">
          <Button variant="outline" leftIcon={<ArrowLeft className="h-4 w-4" />}>
            Back to Events
          </Button>
        </Link>
      </div>
    );
  }

  const canAccess =
    profile.role === 'admin' ||
    profile.role === 'advisor' ||
    (profile.role === 'organizer' &&
      (profile.societyIds.includes(event.societyId) || event.createdBy === profile.uid));

  if (!canAccess) {
    return (
      <ErrorBanner
        title="Access Restricted"
        message="Only organizers of this society, faculty advisors, or administrators can inspect event registrants."
      />
    );
  }

  const hasCapacityRoom = event.registeredCount < event.capacity;

  const handlePromote = async (target: RegistrationDocument) => {
    setBusyUid(target.uid);
    try {
      await promoteWaitlistedAttendee(profile, event.id, target.uid);
      success(
        'Attendee promoted',
        `${target.attendeeName ?? target.uid} is now confirmed for this event.`
      );
    } catch (err) {
      toastError('Promotion failed', getReadableErrorMessage(err));
    } finally {
      setBusyUid(null);
    }
  };

  const handleTogglePaid = async (target: RegistrationDocument) => {
    const nextPayment = target.paymentStatus === 'paid' ? 'pending' : 'paid';
    setBusyUid(target.uid);
    try {
      await updateRegistrationPaymentStatus(profile, event.id, target.uid, nextPayment);
      success(
        'Payment updated',
        `Marked ${target.attendeeName ?? target.uid} as ${nextPayment}.`
      );
    } catch (err) {
      toastError('Payment update failed', getReadableErrorMessage(err));
    } finally {
      setBusyUid(null);
    }
  };

  const columns: DataTableColumn<RegistrationDocument>[] = [
    {
      key: 'attendee',
      header: 'Participant',
      render: (r) => (
        <div className="min-w-[180px]">
          <p className="font-semibold text-slate-900">{r.attendeeName ?? 'Campus Student'}</p>
          <p className="text-xs text-slate-500">{r.attendeeEmail ?? r.uid}</p>
          <p className="text-xs text-slate-400 tabular-nums">
            {r.attendeeDepartment ?? '—'}
            {r.attendeeSemester && r.attendeeSemester > 0 ? ` · Sem ${r.attendeeSemester}` : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'type',
      header: 'Entry Type',
      render: (r) => {
        if (r.registrationType === 'team') {
          const members = r.teamMembers ?? [];
          return (
            <div className="min-w-[170px] space-y-0.5">
              <p className="font-semibold text-slate-900 text-xs">
                Team: {r.teamName ?? 'Unnamed'} ({1 + members.length})
              </p>
              {members.length > 0 && (
                <p className="text-xs text-slate-500">
                  +{members.map((m) => m.name).join(', ')}
                </p>
              )}
            </div>
          );
        }
        return <span className="text-xs text-slate-600">Individual</span>;
      },
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => (
        <RegistrationStatusLabel
          status={r.status}
          waitlistPosition={waitlistOrderMap.get(r.uid) ?? null}
        />
      ),
    },
    {
      key: 'payment',
      header: 'Payment',
      render: (r) => <PaymentStatusLabel status={r.paymentStatus} />,
    },
    {
      key: 'ticket',
      header: 'Ticket Token',
      render: (r) => (
        <div>
          <p className="font-mono text-xs text-slate-800">{r.ticketToken}</p>
          <p className="text-[11px] text-slate-400 tabular-nums">
            {r.createdAt ? `${formatKarachiDateTime(r.createdAt)} PKT` : '—'}
          </p>
        </div>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (r) => (
        <div className="inline-flex items-center justify-end gap-2">
          {r.status === 'waitlisted' && (
            <Button
              variant="primary"
              size="sm"
              disabled={!hasCapacityRoom || busyUid === r.uid}
              isLoading={busyUid === r.uid}
              leftIcon={<ArrowUpRight className="h-3.5 w-3.5" />}
              onClick={() => void handlePromote(r)}
            >
              Promote
            </Button>
          )}
          {event.fee > 0 && r.status !== 'cancelled' && r.paymentStatus !== 'free' && (
            <Button
              variant="outline"
              size="sm"
              disabled={busyUid === r.uid}
              leftIcon={<CheckCircle2 className="h-3.5 w-3.5" />}
              onClick={() => void handleTogglePaid(r)}
            >
              {r.paymentStatus === 'paid' ? 'Mark Pending' : 'Mark Paid'}
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <Link
          to={`/events/${event.id}`}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to Event Details</span>
        </Link>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link to={`/events/${event.id}/attendance`}>
            <Button variant="outline" size="sm" leftIcon={<QrCode className="h-4 w-4" />}>
              Attendance Scanner
            </Button>
          </Link>
          <Button
            variant="primary"
            size="sm"
            leftIcon={<Download className="h-4 w-4" />}
            disabled={filteredRegistrations.length === 0}
            onClick={() => {
              exportRegistrationsCsv(event.title, filteredRegistrations);
              success(
                'CSV exported',
                `Downloaded ${filteredRegistrations.length} registrant records.`
              );
            }}
          >
            Export CSV ({filteredRegistrations.length})
          </Button>
        </div>
      </div>

      {/* 4-Column Summary KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-5">
            <p className="text-xs font-medium text-slate-500">Confirmed Capacity</p>
            <p className="mt-1.5 text-2xl font-bold text-slate-900 font-display tabular-nums">
              {event.registeredCount} / {event.capacity}
            </p>
            <p className="mt-1 text-xs text-slate-500 tabular-nums">
              {metrics.confirmed} confirmed records
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <p className="text-xs font-medium text-slate-500">Waitlist Queue</p>
            <p className="mt-1.5 text-2xl font-bold text-amber-700 font-display tabular-nums">
              {metrics.waitlisted}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {hasCapacityRoom ? 'Seats open for promotion' : 'At capacity'}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <p className="text-xs font-medium text-slate-500">Checked In</p>
            <p className="mt-1.5 text-2xl font-bold text-emerald-700 font-display tabular-nums">
              {metrics.checkedIn}
            </p>
            <p className="mt-1 text-xs text-slate-500">Verified at venue</p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <p className="text-xs font-medium text-slate-500">Fee Status</p>
            <p className="mt-1.5 text-2xl font-bold text-slate-900 font-display tabular-nums">
              {event.fee > 0 ? `${metrics.paidCount} Paid` : 'Free'}
            </p>
            <p className="mt-1 text-xs text-slate-500 tabular-nums">
              {event.fee > 0 ? `${metrics.pendingCount} pending · PKR ${event.fee}` : 'No fee required'}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Filter Bar & Registrants Table */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle>{event.title} — Registrants</CardTitle>
            <CardDescription>
              {formatKarachiDateTime(event.startTime)} PKT · Real-time roster synchronized with
              Firestore
            </CardDescription>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-6 relative">
              <Search
                className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, email, department, team, ticket..."
                className="w-full min-h-[40px] rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
              />
            </div>

            <div className="md:col-span-3">
              <Select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'all' | RegistrationStatus)}
                options={[
                  { value: 'all', label: 'All Statuses' },
                  { value: 'confirmed', label: 'Confirmed' },
                  { value: 'waitlisted', label: 'Waitlisted' },
                  { value: 'cancelled', label: 'Cancelled' },
                ]}
              />
            </div>

            <div className="md:col-span-3">
              <Select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value as 'all' | RegistrationType)}
                options={[
                  { value: 'all', label: 'All Formats' },
                  { value: 'individual', label: 'Individual Only' },
                  { value: 'team', label: 'Team Entries Only' },
                ]}
              />
            </div>
          </div>

          {filteredRegistrations.length === 0 ? (
            <EmptyState
              icon={<Users className="h-6 w-6" />}
              title={
                registrations.length === 0
                  ? 'No registrations yet'
                  : 'No matching registrants'
              }
              description={
                registrations.length === 0
                  ? 'Registrations will appear here live as students enroll in this event.'
                  : 'Adjust your search query or filters to view other records.'
              }
            />
          ) : (
            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <DataTable
                columns={columns}
                data={filteredRegistrations}
                rowKey={(row) => row.uid}
              />
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
