import React, { useMemo, useState } from 'react';
import { Download, FileClock, Search } from 'lucide-react';
import { formatKarachiDateTime } from '../../../shared/utils';
import type { AuditLogDocument, UserDocument } from '../../../shared/types';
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
  TableSkeleton,
  type DataTableColumn,
} from '../../../shared/ui';
import { exportAuditLogsCsv } from '../services/adminService';

type AuditCategoryFilter =
  | 'all'
  | 'events'
  | 'users'
  | 'societies'
  | 'venues'
  | 'attendance'
  | 'certificates'
  | 'settings';

const AUDIT_CATEGORY_OPTIONS: Array<{ value: AuditCategoryFilter; label: string }> = [
  { value: 'all', label: 'All Actions' },
  { value: 'events', label: 'Events & Approvals' },
  { value: 'users', label: 'Users & Roles' },
  { value: 'societies', label: 'Societies' },
  { value: 'venues', label: 'Venues & Slots' },
  { value: 'attendance', label: 'Attendance & Registration' },
  { value: 'certificates', label: 'Feedback & Certificates' },
  { value: 'settings', label: 'Domain & Settings' },
];

function classifyAuditAction(action: string, target: string): AuditCategoryFilter {
  const a = action.toUpperCase();
  const t = target.toLowerCase();
  if (a.includes('SOCIETY') || t.startsWith('societies/')) return 'societies';
  if (a.includes('USER') || a.includes('ROLE') || a.includes('STAFF') || t.startsWith('rolerequests/')) {
    return 'users';
  }
  if (a.includes('VENUE') || a.includes('SLOT') || t.startsWith('venues/')) return 'venues';
  if (a.includes('CHECKIN') || a.includes('CHECK_IN') || a.includes('WAITLIST') || a.includes('REGISTER')) {
    return 'attendance';
  }
  if (a.includes('CERT') || a.includes('FEEDBACK')) return 'certificates';
  if (a.includes('DOMAIN') || a.includes('SETTINGS') || t.startsWith('settings/')) return 'settings';
  return 'events';
}

interface AdminAuditLogsSectionProps {
  auditLogs: AuditLogDocument[];
  users: UserDocument[];
  loading: boolean;
  error: string | null;
}

export function AdminAuditLogsSection({
  auditLogs,
  users,
  loading,
  error,
}: AdminAuditLogsSectionProps) {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<AuditCategoryFilter>('all');

  const userLookup = useMemo(() => new Map(users.map((u) => [u.uid, u])), [users]);

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return auditLogs.filter((log) => {
      if (category !== 'all' && classifyAuditAction(log.action, log.target) !== category) {
        return false;
      }
      if (!q) return true;
      const actor = userLookup.get(log.actorUid);
      return (
        log.action.toLowerCase().includes(q) ||
        log.target.toLowerCase().includes(q) ||
        log.actorUid.toLowerCase().includes(q) ||
        (actor?.name.toLowerCase().includes(q) ?? false) ||
        (actor?.email.toLowerCase().includes(q) ?? false)
      );
    });
  }, [auditLogs, category, search, userLookup]);

  const columns: DataTableColumn<AuditLogDocument>[] = [
    {
      key: 'timestamp',
      header: 'Timestamp (PKT)',
      render: (row) => (
        <span className="font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
          {formatKarachiDateTime(row.timestamp)}
        </span>
      ),
    },
    {
      key: 'actor',
      header: 'Actor',
      render: (row) => {
        const actor = userLookup.get(row.actorUid);
        return (
          <div className="min-w-0 max-w-[210px]">
            <p className="text-sm font-medium text-slate-900 truncate">
              {actor?.name ?? row.actorUid}
            </p>
            <p className="text-xs text-slate-500 truncate">
              {actor?.email ?? 'Verified UID'}
            </p>
          </div>
        );
      },
    },
    {
      key: 'action',
      header: 'Action',
      render: (row) => (
        <span className="font-mono text-xs font-semibold text-slate-800 whitespace-nowrap">
          {row.action}
        </span>
      ),
    },
    {
      key: 'target',
      header: 'Target Resource / Details',
      render: (row) => (
        <span className="text-xs text-slate-600 break-all">{row.target}</span>
      ),
    },
  ];

  return (
    <Card>
      <CardHeader className="flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <CardTitle>Institutional Audit Log</CardTitle>
          <CardDescription>
            Immutable chronological trail of governance actions, approvals, role edits, and system updates.
          </CardDescription>
        </div>
        <Button
          variant="outline"
          size="sm"
          leftIcon={<Download className="h-4 w-4" />}
          onClick={() => exportAuditLogsCsv(filteredLogs, userLookup)}
          disabled={filteredLogs.length === 0}
        >
          Export Audit CSV
        </Button>
      </CardHeader>

      <div className="px-6 py-4 border-b border-slate-100 grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
        <div className="md:col-span-6 relative">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search actor, action, or target resource..."
            aria-label="Search audit logs"
            className="w-full min-h-[40px] rounded-lg border border-slate-300 bg-white pl-9 pr-3.5 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
          />
        </div>

        <div className="md:col-span-4">
          <Select
            aria-label="Filter audit logs by action area"
            value={category}
            onChange={(e) => setCategory(e.target.value as AuditCategoryFilter)}
            options={AUDIT_CATEGORY_OPTIONS}
          />
        </div>

        <div className="md:col-span-2 text-right text-xs font-mono text-slate-500 tabular-nums">
          {filteredLogs.length} entries
        </div>
      </div>

      <CardContent className="p-0">
        {error ? (
          <div className="p-6">
            <ErrorBanner title="Could not load audit logs" message={error} />
          </div>
        ) : loading ? (
          <TableSkeleton rows={8} cols={4} />
        ) : filteredLogs.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={<FileClock className="h-8 w-8" />}
              title={auditLogs.length === 0 ? 'No audit events recorded yet' : 'No matching audit entries'}
              description={
                auditLogs.length === 0
                  ? 'Administrative changes, approvals, and check-ins appear here automatically.'
                  : 'Clear your search or select All Actions to see full history.'
              }
              actionLabel={search || category !== 'all' ? 'Reset Filters' : undefined}
              onAction={
                search || category !== 'all'
                  ? () => {
                      setSearch('');
                      setCategory('all');
                    }
                  : undefined
              }
            />
          </div>
        ) : (
          <DataTable columns={columns} data={filteredLogs} rowKey={(row) => row.id} />
        )}
      </CardContent>
    </Card>
  );
}
