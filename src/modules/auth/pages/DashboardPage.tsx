import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Calendar, CheckCircle2, Clock, ShieldCheck, UserCircle, Users, Vote } from 'lucide-react';
import { useAuth } from '../../../shared/auth';
import { ROLE_LABELS } from '../../../shared/layout';
import { formatKarachiDateTime, getCurrentKarachiTimeLabel } from '../../../shared/utils';
import type { UserRole } from '../../../shared/types';
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../../shared/ui';
import {
  canUserManagePoll,
  getEffectivePollState,
  isUserEligibleForPoll,
  usePolls,
} from '../../polls';

const AUDITORIUM_IMAGE_SRC = '/src/assets/images/auditorium_hall_stage_1796103344584.jpg';

const ROLE_CAPABILITIES: Record<UserRole, string[]> = {
  student: [
    'Browse published campus events and filter by society, category, or date',
    'Register for individual or team events with automatic waitlist placement',
    'Access your digital QR entry pass and track upcoming campus registrations',
  ],
  organizer: [
    'Create and submit society event proposals with venue slot reservations',
    'Publish approved events and run gate check-ins with the QR attendance scanner',
    'Manage event registrants, waitlist promotions, and CSV attendance exports',
  ],
  advisor: [
    'Review, approve, or return submitted society event proposals with feedback',
    'Manage campus venues, student/organizer roles, and society assignments',
    'Oversee event attendance and compliance across university societies',
  ],
  admin: [
    'Full governance over user roles, pending faculty/admin approvals, and domain policies',
    'Approve, publish, or manage campus events, venues, and institutional audit logs',
    'Oversee campus-wide event participation and attendance operations',
  ],
};

interface WorkspaceShortcut {
  name: string;
  route: string;
  summary: string;
  roles: UserRole[];
}

const WORKSPACE_SHORTCUTS: WorkspaceShortcut[] = [
  {
    name: 'Campus Events',
    route: '/events',
    summary: 'Browse upcoming events, view the campus calendar, and check eligibility',
    roles: ['student', 'organizer', 'advisor', 'admin'],
  },
  {
    name: 'My Events & Tickets',
    route: '/registrations',
    summary: 'View confirmed QR entry passes, waitlist status, and registration history',
    roles: ['student', 'organizer', 'advisor', 'admin'],
  },
  {
    name: 'Campus Polls & Surveys',
    route: '/polls',
    summary: 'Vote on upcoming campus event topics, review results, or create polls for your society',
    roles: ['student', 'organizer', 'advisor', 'admin'],
  },
  {
    name: 'Notifications & Announcements',
    route: '/notifications',
    summary: 'Read event updates, waitlist promotions, schedule changes, and organizer broadcasts',
    roles: ['student', 'organizer', 'advisor', 'admin'],
  },
  {
    name: 'Feedback & Certificates',
    route: '/certificates',
    summary: 'Rate attended events, download QR-verifiable PDF certificates, and view feedback ratings',
    roles: ['student', 'organizer', 'advisor', 'admin'],
  },
  {
    name: 'Create Event Proposal',
    route: '/events/new',
    summary: 'Draft a new society event, upload posters, and reserve an available venue',
    roles: ['organizer', 'advisor', 'admin'],
  },
  {
    name: 'Event Approvals',
    route: '/events/approvals',
    summary: 'Review submitted society event proposals and record approval decisions',
    roles: ['advisor', 'admin'],
  },
  {
    name: 'Venues & Booking',
    route: '/venues',
    summary: 'Inspect hourly venue availability calendars and manage campus facilities',
    roles: ['organizer', 'advisor', 'admin'],
  },
  {
    name: 'Attendance Scanner',
    route: '/attendance',
    summary: 'Scan attendee QR tickets, perform manual check-ins, and monitor live turnout',
    roles: ['organizer', 'advisor', 'admin'],
  },
  {
    name: 'Users & Roles',
    route: '/users',
    summary: 'Assign society roles and review pending faculty or administrator registrations',
    roles: ['advisor', 'admin'],
  },
  {
    name: 'Admin Dashboard & Reports',
    route: '/admin',
    summary: 'Inspect analytics charts, manage societies and roles, review audit logs, and export CSV/PDF reports',
    roles: ['admin'],
  },
  {
    name: 'My Profile',
    route: '/profile',
    summary: 'Update your display name, academic unit, and account details',
    roles: ['student', 'organizer', 'advisor', 'admin'],
  },
];

export function DashboardPage() {
  const { profile, allowedDomains, roleRequest } = useAuth();
  const [pktClock, setPktClock] = useState(getCurrentKarachiTimeLabel);
  const [imgFailed, setImgFailed] = useState(false);
  const { polls, myVotes, loading: pollsLoading, error: pollsError } = usePolls(profile);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setPktClock(getCurrentKarachiTimeLabel());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const openDashboardPolls = useMemo(() => {
    if (!profile) return [];
    return polls
      .filter(
        (poll) =>
          getEffectivePollState(poll) === 'open' &&
          (isUserEligibleForPoll(poll, profile) || canUserManagePoll(poll, profile))
      )
      .slice(0, 4);
  }, [polls, profile]);

  if (!profile) return null;

  const canManageUsers = profile.role === 'admin' || profile.role === 'advisor';
  const capabilities = ROLE_CAPABILITIES[profile.role] ?? ROLE_CAPABILITIES.student;
  const visibleWorkspaces = WORKSPACE_SHORTCUTS.filter((item) => item.roles.includes(profile.role));

  return (
    <div className="space-y-6">
      {roleRequest && roleRequest.status !== 'approved' && (
        <div
          role="status"
          className={`rounded-xl border px-5 py-4 text-sm space-y-1 ${
            roleRequest.status === 'pending'
              ? 'border-amber-300 bg-amber-50 text-amber-950'
              : 'border-red-200 bg-red-50 text-red-950'
          }`}
        >
          <p className="font-semibold">
            {roleRequest.status === 'pending'
              ? `Pending ${roleRequest.requestedRole === 'admin' ? 'Administrator' : 'Faculty Advisor'} Approval`
              : 'Staff Role Request Declined'}
          </p>
          <p className="text-xs opacity-90">
            {roleRequest.status === 'pending'
              ? `Your registration for ${ROLE_LABELS[roleRequest.requestedRole]} (${roleRequest.designation}, ID: ${roleRequest.staffId}) is awaiting Administrator verification.`
              : `Your request for ${ROLE_LABELS[roleRequest.requestedRole]} was not approved. ${roleRequest.reviewNote ? `Reason: ${roleRequest.reviewNote}` : ''}`}
          </p>
        </div>
      )}

      {/* 4-Column Institutional Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-5">
            <p className="text-xs font-medium text-slate-500">Signed-In Role</p>
            <p className="mt-1.5 text-lg font-semibold text-slate-900 font-display">{ROLE_LABELS[profile.role]}</p>
            <p className="mt-1 text-xs text-slate-500 truncate">{profile.email}</p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <p className="text-xs font-medium text-slate-500">Academic Unit</p>
            <p className="mt-1.5 text-lg font-semibold text-slate-900 font-display truncate">{profile.department}</p>
            <p className="mt-1 text-xs text-slate-500 tabular-nums">
              {profile.semester > 0 ? `Semester ${profile.semester}` : 'Faculty / Administration'}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <p className="text-xs font-medium text-slate-500">Society Affiliations</p>
            <p className="mt-1.5 text-lg font-semibold text-slate-900 font-display tabular-nums">
              {profile.societyIds.length}
            </p>
            <p className="mt-1 text-xs text-slate-500 truncate">
              {profile.societyIds.length > 0 ? profile.societyIds.join(', ') : 'No society assigned'}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <p className="text-xs font-medium text-slate-500 flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
              <span>Campus Time (Asia/Karachi)</span>
            </p>
            <p className="mt-1.5 text-sm font-semibold text-slate-900 font-mono tabular-nums">{pktClock}</p>
            <p className="mt-1 text-xs text-slate-500">
              {allowedDomains.length > 0
                ? `Domain: ${allowedDomains.map((d) => `@${d}`).join(', ')}`
                : 'Domain policy: Open / Configurable'}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Balanced 2-Column Campus Welcome & Role Capabilities */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <Card className="lg:col-span-7 flex flex-col justify-between">
          <div>
            <CardHeader>
              <div>
                <CardTitle>Welcome, {profile.name}</CardTitle>
                <CardDescription>
                  Your campus account is active and ready for event discovery and participation.
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2.5">
                  What You Can Do as {ROLE_LABELS[profile.role]}
                </h3>
                <ul className="space-y-2 text-sm text-slate-700">
                  {capabilities.map((item) => (
                    <li key={item} className="flex items-start gap-2.5">
                      <ShieldCheck className="h-4 w-4 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </CardContent>
          </div>

          <div className="px-6 py-4 border-t border-slate-100 flex flex-wrap items-center gap-3">
            <Link to="/events">
              <Button variant="primary" size="sm" leftIcon={<Calendar className="h-4 w-4" />}>
                Browse Campus Events
              </Button>
            </Link>
            <Link to="/profile">
              <Button variant="outline" size="sm" leftIcon={<UserCircle className="h-4 w-4" />}>
                My Profile
              </Button>
            </Link>
            {canManageUsers && (
              <Link to="/users">
                <Button variant="outline" size="sm" leftIcon={<Users className="h-4 w-4" />}>
                  Manage Users & Roles
                </Button>
              </Link>
            )}
          </div>
        </Card>

        <Card className="lg:col-span-5 overflow-hidden relative min-h-[260px]">
          {!imgFailed ? (
            <img
              src={AUDITORIUM_IMAGE_SRC}
              alt="University main auditorium hall"
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="w-full h-full lg:h-full object-cover min-h-[260px]"
            />
          ) : (
            <div className="w-full h-full min-h-[260px] bg-gradient-to-br from-slate-900 to-emerald-950 flex items-center justify-center">
              <Calendar className="h-12 w-12 text-emerald-400/50" aria-hidden="true" />
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/30 to-transparent flex flex-col justify-end p-6 text-white">
            <p className="text-xs text-emerald-300 font-medium">University Event Portal</p>
            <h3 className="mt-1 text-lg font-semibold font-display">
              Campus Events & Participation
            </h3>
            <p className="mt-1 text-xs text-slate-200 leading-relaxed">
              Explore upcoming seminars, workshops, and society competitions across campus in real time.
            </p>
          </div>
        </Card>
      </div>

      {/* Open Campus Polls on Dashboard */}
      <Card>
        <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Vote className="h-5 w-5 text-emerald-700" aria-hidden="true" />
              <span>Open Campus Polls</span>
            </CardTitle>
            <CardDescription>
              Active polls open for your participation. Cast or update your vote before the deadline.
            </CardDescription>
          </div>
          <Link to="/polls" className="shrink-0">
            <Button variant="outline" size="sm" rightIcon={<ArrowRight className="h-3.5 w-3.5" />}>
              All Polls
            </Button>
          </Link>
        </CardHeader>
        <CardContent className="p-0">
          {pollsLoading ? (
            <div className="px-6 py-5 text-xs text-slate-500">Checking open campus polls...</div>
          ) : pollsError ? (
            <div className="px-6 py-5 text-xs text-amber-900 bg-amber-50/70 border-t border-amber-100 space-y-1">
              <p className="font-semibold">Campus Polls unavailable right now</p>
              <p>{pollsError}</p>
              {pollsError.toLowerCase().includes('access denied') && (
                <p className="text-amber-800">
                  Deploy the updated <code className="font-mono">firestore.rules</code> to your Firebase project (<code className="font-mono">firebase deploy --only firestore:rules</code>) to enable polls.
                </p>
              )}
            </div>
          ) : openDashboardPolls.length === 0 ? (
            <div className="px-6 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm text-slate-600">
              <span>No open polls right now. Check closed polls to view past outcomes.</span>
              <Link
                to="/polls"
                className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 inline-flex items-center gap-1 whitespace-nowrap"
              >
                <span>Open Polls Archive</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {openDashboardPolls.map((poll) => {
                const userVote = myVotes.get(poll.id);
                const selectedOption = userVote
                  ? poll.options.find((opt) => opt.id === userVote.optionId)
                  : undefined;

                return (
                  <div
                    key={poll.id}
                    className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors"
                  >
                    <div className="min-w-0 space-y-1">
                      <p className="text-sm font-semibold text-slate-900">{poll.question}</p>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                        <span className="tabular-nums">{poll.totalVotes} votes</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">
                          Closes {formatKarachiDateTime(poll.closeAt)} PKT
                        </span>
                        {userVote && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>
                                Voted{selectedOption ? `: ${selectedOption.title}` : ''}
                              </span>
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <Link to={`/polls/${poll.id}/results`}>
                        <Button variant={userVote ? 'outline' : 'primary'} size="sm">
                          {userVote ? 'View / Change Vote' : 'Vote Now'}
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

      {/* Role-Scoped Quick Workspaces */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Your Portal Shortcuts</CardTitle>
            <CardDescription>
              Direct access to tools available for your {ROLE_LABELS[profile.role].toLowerCase()} account.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <div className="divide-y divide-slate-100">
            {visibleWorkspaces.map((item) => (
              <div
                key={item.route}
                className="px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900">{item.name}</p>
                  <p className="text-xs text-slate-500 mt-0.5">{item.summary}</p>
                </div>

                <Link
                  to={item.route}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 hover:text-emerald-800 whitespace-nowrap shrink-0"
                >
                  <span>Open</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
