import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Search,
  ShieldCheck,
  Trash2,
  UserCog,
  Users,
  XCircle,
} from 'lucide-react';
import { getReadableErrorMessage } from '../../../shared/firebase';
import { ROLE_LABELS } from '../../../shared/layout';
import { formatKarachiDate } from '../../../shared/utils';
import type {
  RoleRequestDocument,
  SocietyDocument,
  UserDocument,
  UserRole,
} from '../../../shared/types';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ConfirmDialog,
  DataTable,
  EmptyState,
  ErrorBanner,
  TableSkeleton,
  useToast,
  type DataTableColumn,
} from '../../../shared/ui';
import { DomainSettingsPanel, RoleSelectorModal } from '../../auth';
import { exportUsersReportCsv } from '../services/adminService';

const ROLE_FILTERS: Array<{ value: UserRole | 'all'; label: string }> = [
  { value: 'all', label: 'All Roles' },
  { value: 'student', label: 'Students' },
  { value: 'organizer', label: 'Organizers' },
  { value: 'advisor', label: 'Advisors' },
  { value: 'admin', label: 'Admins' },
];

interface AdminUsersSectionProps {
  actorUid: string;
  users: UserDocument[];
  societies: SocietyDocument[];
  roleRequests: RoleRequestDocument[];
  loading: boolean;
  error: string | null;
  updatingUid: string | null;
  deletingUid: string | null;
  onAssignRole: (targetUid: string, role: UserRole, societyIds: string[]) => Promise<void>;
  onReviewRoleRequest: (req: RoleRequestDocument, decision: 'approved' | 'rejected') => Promise<void>;
  onDeleteUserProfile: (targetUser: UserDocument) => Promise<void>;
}

export function AdminUsersSection({
  actorUid,
  users,
  societies,
  roleRequests,
  loading,
  error,
  updatingUid,
  deletingUid,
  onAssignRole,
  onReviewRoleRequest,
  onDeleteUserProfile,
}: AdminUsersSectionProps) {
  const { success, error: toastError } = useToast();
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<UserRole | 'all'>('all');
  const [editingUser, setEditingUser] = useState<UserDocument | null>(null);
  const [deletingUser, setDeletingUser] = useState<UserDocument | null>(null);

  const pendingRoleRequests = useMemo(
    () => roleRequests.filter((r) => r.status === 'pending'),
    [roleRequests]
  );

  const societyNameMap = useMemo(
    () => new Map(societies.map((s) => [s.id, s.name])),
    [societies]
  );

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== 'all' && u.role !== roleFilter) return false;
      if (!q) return true;
      return (
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.department.toLowerCase().includes(q) ||
        u.societyIds.some((s) => s.toLowerCase().includes(q))
      );
    });
  }, [users, search, roleFilter]);

  const handleAssignRole = async (targetUid: string, role: UserRole, societyIds: string[]) => {
    try {
      await onAssignRole(targetUid, role, societyIds);
      success('Role updated', `Assigned ${ROLE_LABELS[role]} permissions.`);
      setEditingUser(null);
    } catch (err) {
      toastError('Role update denied', getReadableErrorMessage(err));
    }
  };

  const handleReviewStaffRequest = async (
    req: RoleRequestDocument,
    decision: 'approved' | 'rejected'
  ) => {
    try {
      await onReviewRoleRequest(req, decision);
      success(
        decision === 'approved' ? 'Staff account activated' : 'Request declined',
        decision === 'approved'
          ? `${req.name} now has ${ROLE_LABELS[req.requestedRole]} access.`
          : `Declined verification request for ${req.name}.`
      );
    } catch (err) {
      toastError('Review failed', getReadableErrorMessage(err));
    }
  };

  const handleConfirmDeleteUser = async () => {
    if (!deletingUser) return;
    try {
      await onDeleteUserProfile(deletingUser);
      success('Account record deleted', `Removed portal profile for ${deletingUser.name}.`);
      setDeletingUser(null);
    } catch (err) {
      toastError('Delete failed', getReadableErrorMessage(err));
    }
  };

  const columns: DataTableColumn<UserDocument>[] = [
    {
      key: 'name',
      header: 'Member',
      render: (row) => (
        <div className="min-w-0 max-w-[230px]">
          <p className="font-medium text-slate-900 truncate">{row.name}</p>
          <p className="text-xs text-slate-500 truncate">{row.email}</p>
        </div>
      ),
    },
    {
      key: 'academic',
      header: 'Department & Level',
      render: (row) => (
        <span className="text-slate-700 text-xs sm:text-sm">
          {row.department}
          <span className="text-slate-400 mx-1.5" aria-hidden="true">·</span>
          <span className="tabular-nums">{row.semester > 0 ? `Sem ${row.semester}` : 'Staff'}</span>
        </span>
      ),
    },
    {
      key: 'role',
      header: 'Role',
      render: (row) => (
        <span className="font-medium text-slate-900">{ROLE_LABELS[row.role]}</span>
      ),
    },
    {
      key: 'societies',
      header: 'Assigned Societies',
      render: (row) => (
        <span className="text-xs text-slate-600">
          {row.societyIds.length > 0
            ? row.societyIds.map((id) => societyNameMap.get(id) ?? id).join(', ')
            : '—'}
        </span>
      ),
    },
    {
      key: 'joined',
      header: 'Joined (PKT)',
      align: 'right',
      render: (row) => (
        <span className="font-mono text-xs text-slate-600 tabular-nums">
          {formatKarachiDate(row.createdAt)}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (row) => (
        <div className="inline-flex items-center justify-end gap-2">
          <Button
            variant="outline"
            size="sm"
            leftIcon={<UserCog className="h-3.5 w-3.5" />}
            onClick={() => setEditingUser(row)}
          >
            Role
          </Button>
          {row.uid !== actorUid && (
            <Button
              variant="ghost"
              size="sm"
              className="text-red-700 hover:bg-red-50 hover:text-red-800"
              leftIcon={<Trash2 className="h-3.5 w-3.5" />}
              onClick={() => setDeletingUser(row)}
            >
              Remove
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <DomainSettingsPanel />

      {pendingRoleRequests.length > 0 && (
        <Card>
          <CardHeader className="flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-emerald-700" aria-hidden="true" />
                <span>Pending Faculty & Admin Registrations</span>
              </CardTitle>
              <CardDescription>
                Verify Employee / Faculty IDs before activating Advisor or Administrator privileges.
              </CardDescription>
            </div>
            <span className="text-xs font-semibold text-amber-800 tabular-nums">
              {pendingRoleRequests.length} awaiting review
            </span>
          </CardHeader>
          <CardContent className="p-0">
            <div className="divide-y divide-slate-100">
              {pendingRoleRequests.map((req) => (
                <div
                  key={req.uid}
                  className="px-6 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-semibold text-emerald-800">
                        {ROLE_LABELS[req.requestedRole]}
                      </span>
                      <span className="text-slate-300" aria-hidden="true">·</span>
                      <span className="font-mono text-slate-600">ID: {req.staffId}</span>
                      <span className="text-slate-300" aria-hidden="true">·</span>
                      <span className="text-slate-600">{req.designation}</span>
                    </div>
                    <p className="text-sm font-semibold text-slate-900 truncate">
                      {req.name} <span className="font-normal text-slate-500">({req.email})</span>
                    </p>
                    <p className="text-xs text-slate-500">{req.department}</p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={updatingUid === req.uid}
                      isLoading={updatingUid === req.uid}
                      leftIcon={<CheckCircle2 className="h-3.5 w-3.5" />}
                      onClick={() => void handleReviewStaffRequest(req, 'approved')}
                    >
                      Approve
                    </Button>
                    <Button
                      variant="danger"
                      size="sm"
                      disabled={updatingUid === req.uid}
                      leftIcon={<XCircle className="h-3.5 w-3.5" />}
                      onClick={() => void handleReviewStaffRequest(req, 'rejected')}
                    >
                      Reject
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader className="flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <CardTitle>User Accounts & Role Assignments</CardTitle>
            <CardDescription>
              Assign institutional roles, link society organizers, or remove stale user profiles.
            </CardDescription>
          </div>
          <Button
            variant="outline"
            size="sm"
            leftIcon={<Download className="h-4 w-4" />}
            onClick={() => exportUsersReportCsv(filteredUsers)}
            disabled={filteredUsers.length === 0}
          >
            Export Users CSV
          </Button>
        </CardHeader>

        <div className="px-6 py-4 border-b border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
            {ROLE_FILTERS.map((tab) => (
              <button
                key={tab.value}
                type="button"
                onClick={() => setRoleFilter(tab.value)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  roleFilter === tab.value
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative w-full md:w-72">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, email, department..."
              aria-label="Search users"
              className="w-full min-h-[38px] rounded-lg border border-slate-300 bg-white pl-9 pr-3.5 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
            />
          </div>
        </div>

        <CardContent className="p-0">
          {error ? (
            <div className="p-6">
              <ErrorBanner title="Could not load user directory" message={error} />
            </div>
          ) : loading ? (
            <TableSkeleton rows={6} cols={5} />
          ) : filteredUsers.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={<Users className="h-8 w-8" />}
                title="No matching users found"
                description="Try clearing the search query or switching the role filter."
                actionLabel={search || roleFilter !== 'all' ? 'Reset Filters' : undefined}
                onAction={
                  search || roleFilter !== 'all'
                    ? () => {
                        setSearch('');
                        setRoleFilter('all');
                      }
                    : undefined
                }
              />
            </div>
          ) : (
            <DataTable columns={columns} data={filteredUsers} rowKey={(row) => row.uid} />
          )}
        </CardContent>
      </Card>

      <RoleSelectorModal
        isOpen={Boolean(editingUser)}
        onClose={() => setEditingUser(null)}
        targetUser={editingUser}
        actorRole="admin"
        societies={societies}
        isSubmitting={Boolean(editingUser && updatingUid === editingUser.uid)}
        onSubmit={handleAssignRole}
      />

      <ConfirmDialog
        isOpen={Boolean(deletingUser)}
        onClose={() => setDeletingUser(null)}
        onConfirm={() => void handleConfirmDeleteUser()}
        title="Remove Portal Account Record"
        description={
          deletingUser
            ? `Remove the Firestore profile and role permissions for ${deletingUser.name} (${deletingUser.email})? This action is recorded in the audit log.`
            : ''
        }
        confirmLabel="Remove Profile"
        variant="danger"
        isLoading={Boolean(deletingUser && deletingUid === deletingUser.uid)}
      />
    </div>
  );
}
