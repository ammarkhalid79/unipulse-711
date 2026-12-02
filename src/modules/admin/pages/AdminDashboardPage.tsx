import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Download,
  FileText,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../../../shared/auth';
import { getReadableErrorMessage } from '../../../shared/firebase';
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
  Select,
  Spinner,
  useToast,
  type DataTableColumn,
} from '../../../shared/ui';
import { useUsers } from '../../auth';
import { AdminAuditLogsSection } from '../components/AdminAuditLogsSection';
import { AdminCharts } from '../components/AdminCharts';
import { AdminSocietiesSection } from '../components/AdminSocietiesSection';
import { AdminUsersSection } from '../components/AdminUsersSection';
import { useAdminDashboard } from '../hooks/useAdminDashboard';
import {
  exportAdminPdfReport,
  exportCategoryReportCsv,
  exportEventsReportCsv,
  exportSocietiesReportCsv,
} from '../services/adminService';
import type { AdminTab, AnalyticsDateWindow, EventMetricRow } from '../types';

const DATE_WINDOW_OPTIONS: Array<{ value: AnalyticsDateWindow; label: string }> = [
  { value: 'all', label: 'All Time' },
  { value: '30d', label: 'Last 30 Days' },
  { value: '90d', label: 'Last 90 Days' },
  { value: '365d', label: 'Last 12 Months' },
];

const STATUS_LABELS: Record<string, string> = {
  draft: 'Draft',
  submitted: 'Submitted',
  approved: 'Approved',
  published: 'Published',
  ongoing: 'Ongoing',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

export function AdminDashboardPage() {
  const { profile, domainSettings } = useAuth();
  const { success, error: toastError } = useToast();
  const isAdmin = profile?.role === 'admin';

  const [activeTab, setActiveTab] = useState<AdminTab>('analytics');

  const {
    analytics,
    societies,
    auditLogs,
    loadingAnalytics,
    analyticsError,
    auditLoading,
    auditError,
    societySubmitting,
    deletingUid,
    dateWindow,
    setDateWindow,
    societyFilter,
    setSocietyFilter,
    refreshAnalytics,
    saveSociety,
    removeSociety,
    removeUserProfile,
  } = useAdminDashboard(isAdmin);

  const {
    users,
    roleRequests,
    loading: usersLoading,
    error: usersError,
    updatingUid,
    assignRole,
    reviewRoleRequest,
  } = useUsers(isAdmin, isAdmin);

  const mergedUsers = users.length > 0 ? users : analytics.users;
  const userLookup = useMemo(
    () => new Map(mergedUsers.map((u) => [u.uid, u])),
    [mergedUsers]
  );

  const pendingStaffCount = useMemo(
    () => roleRequests.filter((r) => r.status === 'pending').length,
    [roleRequests]
  );

  const societyOptions = useMemo(
    () => [
      { value: 'all', label: 'All Campus Societies' },
      ...societies.map((s) => ({ value: s.id, label: s.name })),
    ],
    [societies]
  );

  if (!profile) return null;

  const universityName = domainSettings?.universityName || 'UniPulse Campus';
  const dateWindowLabel =
    DATE_WINDOW_OPTIONS.find((opt) => opt.value === dateWindow)?.label ?? 'All Time';

  const handleExportPdf = () => {
    try {
      exportAdminPdfReport({
        universityName,
        dateWindowLabel,
        bundle: analytics,
        auditLogs,
        userLookup,
      });
      success('PDF report generated', 'Downloaded institutional governance and analytics PDF.');
    } catch (err) {
      toastError('PDF export failed', getReadableErrorMessage(err));
    }
  };

  const eventReportColumns: DataTableColumn<EventMetricRow>[] = [
    {
      key: 'title',
      header: 'Event',
      render: (row) => (
        <div className="min-w-0 max-w-[240px]">
          <Link
            to={`/events/${row.eventId}`}
            className="font-semibold text-slate-900 hover:text-emerald-700 truncate block"
          >
            {row.title}
          </Link>
          <p className="text-xs text-slate-500 truncate">
            {row.category} · {row.societyName}
          </p>
        </div>
      ),
    },
    {
      key: 'schedule',
      header: 'Schedule (PKT)',
      render: (row) => (
        <div className="text-xs">
          <p className="font-mono text-slate-700 tabular-nums">{row.startDateLabel}</p>
          <p className="text-slate-500 truncate max-w-[160px]">{row.venueName}</p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => (
        <span className="text-xs font-medium text-slate-800">
          {STATUS_LABELS[row.status] ?? row.status}
        </span>
      ),
    },
    {
      key: 'registrations',
      header: 'Reg / Cap',
      align: 'right',
      render: (row) => (
        <span className="font-mono text-xs text-slate-800 tabular-nums">
          {row.confirmedCount}
          {row.waitlistedCount > 0 ? `+${row.waitlistedCount}w` : ''} / {row.capacity}
        </span>
      ),
    },
    {
      key: 'checkedIn',
      header: 'Checked In',
      align: 'right',
      render: (row) => (
        <span className="font-mono text-xs font-semibold text-slate-900 tabular-nums">
          {row.checkedInCount}
        </span>
      ),
    },
    {
      key: 'rate',
      header: 'Attendance Rate',
      align: 'right',
      render: (row) => (
        <span className="font-mono text-xs font-semibold text-emerald-800 tabular-nums">
          {row.attendanceRate.toFixed(1)}%
        </span>
      ),
    },
    {
      key: 'certs',
      header: 'Certificates',
      align: 'right',
      render: (row) => (
        <span className="font-mono text-xs text-slate-600 tabular-nums">
          {row.certificatesCount}
        </span>
      ),
    },
  ];

  const tabs: Array<{ id: AdminTab; label: string; countLabel?: string }> = [
    { id: 'analytics', label: 'Analytics & Reports' },
    {
      id: 'users',
      label: 'Users & Roles',
      countLabel:
        pendingStaffCount > 0
          ? `${mergedUsers.length} · ${pendingStaffCount} pending`
          : String(mergedUsers.length),
    },
    {
      id: 'societies',
      label: 'Societies',
      countLabel: String(societies.length),
    },
    {
      id: 'audit',
      label: 'Audit Logs',
      countLabel: String(auditLogs.length),
    },
  ];

  return (
    <div className="space-y-6">
      {/* Top Action Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 font-display flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-emerald-700" aria-hidden="true" />
            <span>Institutional Admin & Analytics Console</span>
          </h2>
          <p className="text-sm text-slate-600 mt-0.5">
            Monitor campus participation, manage roles and societies, inspect audit logs, and export official reports.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <Button
            variant="outline"
            size="sm"
            onClick={() => void refreshAnalytics()}
            isLoading={loadingAnalytics}
            leftIcon={<RefreshCw className="h-4 w-4" />}
          >
            Refresh
          </Button>
          <Button
            variant="outline"
            size="sm"
            leftIcon={<Download className="h-4 w-4" />}
            onClick={() => exportEventsReportCsv(analytics.eventMetrics)}
            disabled={analytics.eventMetrics.length === 0}
          >
            Export Events CSV
          </Button>
          <Button
            variant="primary"
            size="sm"
            leftIcon={<FileText className="h-4 w-4" />}
            onClick={handleExportPdf}
            disabled={loadingAnalytics}
          >
            Export PDF Report
          </Button>
        </div>
      </div>

      {/* 4-Column Executive KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-5">
            <p className="text-xs font-medium text-slate-500">Campus Events</p>
            <p className="mt-1.5 text-2xl font-bold text-slate-900 font-display tabular-nums">
              {analytics.totals.totalEvents}
            </p>
            <p className="mt-1 text-xs text-slate-500 tabular-nums">
              {analytics.totals.activeEvents} active · {analytics.totals.completedEvents} completed ·{' '}
              {analytics.totals.pendingApprovalEvents} pending approval
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <p className="text-xs font-medium text-slate-500">Active Registrations</p>
            <p className="mt-1.5 text-2xl font-bold text-slate-900 font-display tabular-nums">
              {analytics.totals.totalActiveRegistrations}
            </p>
            <p className="mt-1 text-xs text-slate-500 tabular-nums">
              {analytics.totals.totalConfirmed} confirmed · {analytics.totals.totalWaitlisted} waitlisted
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <p className="text-xs font-medium text-slate-500">Attendance Turnout</p>
            <p className="mt-1.5 text-2xl font-bold text-emerald-800 font-display tabular-nums">
              {analytics.totals.overallAttendanceRate.toFixed(1)}%
            </p>
            <p className="mt-1 text-xs text-slate-500 tabular-nums">
              {analytics.totals.totalCheckedIn} checked in · {analytics.totals.totalCertificates} certificates
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <p className="text-xs font-medium text-slate-500">Campus Governance</p>
            <p className="mt-1.5 text-2xl font-bold text-slate-900 font-display tabular-nums">
              {mergedUsers.length}
            </p>
            <p className="mt-1 text-xs text-slate-500 tabular-nums">
              Verified accounts · {societies.length} societies · {pendingStaffCount} staff requests
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Segmented Workspace Navigation */}
      <div
        role="tablist"
        aria-label="Admin dashboard sections"
        className="flex items-center gap-1.5 p-1 bg-slate-200/70 rounded-xl w-full overflow-x-auto"
      >
        {tabs.map((tab) => {
          const isSelected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => setActiveTab(tab.id)}
              className={`px-4 py-2 text-xs sm:text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-2 ${
                isSelected
                  ? 'bg-white text-slate-900 shadow-xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <span>{tab.label}</span>
              {tab.countLabel && (
                <span
                  className={`font-mono text-xs tabular-nums ${
                    isSelected ? 'text-emerald-700' : 'text-slate-500'
                  }`}
                >
                  {tab.countLabel}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Tab 1: Analytics & Reports */}
      {activeTab === 'analytics' && (
        <div className="space-y-6">
          <Card>
            <CardContent className="p-4 sm:p-5 flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full md:max-w-xl">
                <Select
                  label="Reporting Period"
                  value={dateWindow}
                  onChange={(e) => setDateWindow(e.target.value as AnalyticsDateWindow)}
                  options={DATE_WINDOW_OPTIONS}
                />
                <Select
                  label="Society Scope"
                  value={societyFilter}
                  onChange={(e) => setSocietyFilter(e.target.value)}
                  options={societyOptions}
                />
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <Button
                  variant="outline"
                  size="sm"
                  leftIcon={<Download className="h-3.5 w-3.5" />}
                  onClick={() => exportCategoryReportCsv(analytics.categoryMetrics)}
                  disabled={analytics.categoryMetrics.length === 0}
                >
                  Categories CSV
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  leftIcon={<Download className="h-3.5 w-3.5" />}
                  onClick={() => exportSocietiesReportCsv(analytics.societyMetrics, userLookup)}
                  disabled={analytics.societyMetrics.length === 0}
                >
                  Societies CSV
                </Button>
              </div>
            </CardContent>
          </Card>

          {analyticsError ? (
            <ErrorBanner
              title="Analytics unavailable"
              message={analyticsError}
              onRetry={() => void refreshAnalytics()}
            />
          ) : loadingAnalytics ? (
            <Card>
              <CardContent className="p-12 flex justify-center">
                <Spinner label="Aggregating campus event and attendance metrics..." />
              </CardContent>
            </Card>
          ) : (
            <>
              <AdminCharts
                eventMetrics={analytics.eventMetrics}
                categoryMetrics={analytics.categoryMetrics}
                societyMetrics={analytics.societyMetrics}
                overallAttendanceRate={analytics.totals.overallAttendanceRate}
                totalConfirmed={analytics.totals.totalConfirmed}
                totalCheckedIn={analytics.totals.totalCheckedIn}
              />

              <Card>
                <CardHeader className="flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <CardTitle>Event Participation & Turnout Ledger</CardTitle>
                    <CardDescription>
                      Detailed registration, check-in, and certificate breakdown for the selected scope.
                    </CardDescription>
                  </div>
                  <span className="text-xs font-mono text-slate-500 tabular-nums">
                    {analytics.eventMetrics.length} event(s)
                  </span>
                </CardHeader>
                <CardContent className="p-0">
                  {analytics.eventMetrics.length === 0 ? (
                    <div className="p-6">
                      <EmptyState
                        title="No events match the current filters"
                        description="Switch to All Time or All Campus Societies to view institutional event reports."
                        actionLabel="Reset Filters"
                        onAction={() => {
                          setDateWindow('all');
                          setSocietyFilter('all');
                        }}
                      />
                    </div>
                  ) : (
                    <DataTable
                      columns={eventReportColumns}
                      data={analytics.eventMetrics}
                      rowKey={(row) => row.eventId}
                    />
                  )}
                </CardContent>
              </Card>
            </>
          )}
        </div>
      )}

      {/* Tab 2: Users & Roles */}
      {activeTab === 'users' && (
        <AdminUsersSection
          actorUid={profile.uid}
          users={mergedUsers}
          societies={societies}
          roleRequests={roleRequests}
          loading={usersLoading}
          error={usersError}
          updatingUid={updatingUid}
          deletingUid={deletingUid}
          onAssignRole={async (targetUid, role, societyIds) => {
            await assignRole(profile.uid, targetUid, role, societyIds);
            void refreshAnalytics();
          }}
          onReviewRoleRequest={async (req, decision) => {
            await reviewRoleRequest(profile.uid, req, decision);
            void refreshAnalytics();
          }}
          onDeleteUserProfile={async (targetUser) => {
            await removeUserProfile(profile.uid, targetUser);
            void refreshAnalytics();
          }}
        />
      )}

      {/* Tab 3: Societies Management */}
      {activeTab === 'societies' && (
        <AdminSocietiesSection
          actorUid={profile.uid}
          societies={societies}
          societyMetrics={analytics.societyMetrics}
          users={mergedUsers}
          isSubmitting={societySubmitting}
          onSaveSociety={async (input, editingId) => {
            await saveSociety(profile.uid, input, editingId);
            void refreshAnalytics();
          }}
          onDeleteSociety={async (soc) => {
            await removeSociety(profile.uid, soc);
            void refreshAnalytics();
          }}
        />
      )}

      {/* Tab 4: Audit Log Viewer */}
      {activeTab === 'audit' && (
        <AdminAuditLogsSection
          auditLogs={auditLogs}
          users={mergedUsers}
          loading={auditLoading}
          error={auditError}
        />
      )}
    </div>
  );
}
