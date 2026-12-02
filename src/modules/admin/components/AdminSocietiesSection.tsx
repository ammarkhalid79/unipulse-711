import React, { useMemo, useState } from 'react';
import { Building2, Download, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { getReadableErrorMessage } from '../../../shared/firebase';
import type { SocietyDocument, UserDocument } from '../../../shared/types';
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
  useToast,
  type DataTableColumn,
} from '../../../shared/ui';
import { exportSocietiesReportCsv } from '../services/adminService';
import type { SocietyFormInput, SocietyMetric } from '../types';
import { SocietyFormModal } from './SocietyFormModal';

interface AdminSocietiesSectionProps {
  actorUid: string;
  societies: SocietyDocument[];
  societyMetrics: SocietyMetric[];
  users: UserDocument[];
  isSubmitting: boolean;
  onSaveSociety: (input: SocietyFormInput, editingSocietyId?: string) => Promise<void>;
  onDeleteSociety: (society: SocietyDocument) => Promise<void>;
}

interface SocietyTableRow {
  society: SocietyDocument;
  metric?: SocietyMetric;
}

export function AdminSocietiesSection({
  actorUid,
  societies,
  societyMetrics,
  users,
  isSubmitting,
  onSaveSociety,
  onDeleteSociety,
}: AdminSocietiesSectionProps) {
  const { success, error: toastError } = useToast();
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingSociety, setEditingSociety] = useState<SocietyDocument | null>(null);
  const [deletingSociety, setDeletingSociety] = useState<SocietyDocument | null>(null);

  const userLookup = useMemo(() => new Map(users.map((u) => [u.uid, u])), [users]);
  const metricLookup = useMemo(
    () => new Map(societyMetrics.map((m) => [m.societyId, m])),
    [societyMetrics]
  );

  const rows = useMemo<SocietyTableRow[]>(() => {
    const q = search.trim().toLowerCase();
    return societies
      .filter((soc) => {
        if (!q) return true;
        const advisor = userLookup.get(soc.advisorUid)?.name.toLowerCase() ?? '';
        const head = userLookup.get(soc.headUid)?.name.toLowerCase() ?? '';
        return (
          soc.name.toLowerCase().includes(q) ||
          soc.id.toLowerCase().includes(q) ||
          advisor.includes(q) ||
          head.includes(q)
        );
      })
      .map((society) => ({
        society,
        metric: metricLookup.get(society.id),
      }));
  }, [societies, search, userLookup, metricLookup]);

  const handleConfirmDelete = async () => {
    if (!deletingSociety) return;
    try {
      await onDeleteSociety(deletingSociety);
      success('Society removed', `"${deletingSociety.name}" has been deleted.`);
      setDeletingSociety(null);
    } catch (err) {
      toastError('Cannot delete society', getReadableErrorMessage(err));
    }
  };

  const columns: DataTableColumn<SocietyTableRow>[] = [
    {
      key: 'name',
      header: 'Society',
      render: ({ society }) => (
        <div className="min-w-0 max-w-xs">
          <p className="font-semibold text-slate-900 truncate">{society.name}</p>
          <p className="text-xs font-mono text-slate-500 truncate">{society.id}</p>
        </div>
      ),
    },
    {
      key: 'advisor',
      header: 'Faculty Advisor',
      render: ({ society }) => {
        const advisor = userLookup.get(society.advisorUid);
        return (
          <div className="min-w-0">
            <p className="text-sm text-slate-800 truncate">
              {advisor?.name ?? society.advisorUid}
            </p>
            {advisor?.email && (
              <p className="text-xs text-slate-500 truncate">{advisor.email}</p>
            )}
          </div>
        );
      },
    },
    {
      key: 'head',
      header: 'Society Head',
      render: ({ society }) => {
        const head = userLookup.get(society.headUid);
        return (
          <div className="min-w-0">
            <p className="text-sm text-slate-800 truncate">{head?.name ?? society.headUid}</p>
            {head?.email && <p className="text-xs text-slate-500 truncate">{head.email}</p>}
          </div>
        );
      },
    },
    {
      key: 'members',
      header: 'Members',
      align: 'right',
      render: ({ metric }) => (
        <span className="font-mono text-xs text-slate-700 tabular-nums">
          {metric?.memberCount ?? 0}
        </span>
      ),
    },
    {
      key: 'events',
      header: 'Events',
      align: 'right',
      render: ({ metric }) => (
        <span className="font-mono text-xs font-semibold text-slate-900 tabular-nums">
          {metric?.eventsCount ?? 0}
        </span>
      ),
    },
    {
      key: 'turnout',
      header: 'Registrations',
      align: 'right',
      render: ({ metric }) => (
        <span className="font-mono text-xs text-slate-700 tabular-nums">
          {metric?.totalRegistrations ?? 0}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: ({ society }) => (
        <div className="inline-flex items-center justify-end gap-2">
          <Button
            variant="outline"
            size="sm"
            leftIcon={<Pencil className="h-3.5 w-3.5" />}
            onClick={() => {
              setEditingSociety(society);
              setModalOpen(true);
            }}
          >
            Edit
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="text-red-700 hover:bg-red-50 hover:text-red-800"
            leftIcon={<Trash2 className="h-3.5 w-3.5" />}
            onClick={() => setDeletingSociety(society)}
          >
            Delete
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <CardTitle>Campus Societies & Chapters</CardTitle>
            <CardDescription>
              Create, update, or remove recognized university societies and assign their advisor and student lead.
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <Button
              variant="outline"
              size="sm"
              leftIcon={<Download className="h-4 w-4" />}
              onClick={() => exportSocietiesReportCsv(societyMetrics, userLookup)}
              disabled={societyMetrics.length === 0}
            >
              Export CSV
            </Button>
            <Button
              variant="primary"
              size="sm"
              leftIcon={<Plus className="h-4 w-4" />}
              onClick={() => {
                setEditingSociety(null);
                setModalOpen(true);
              }}
            >
              Add Society
            </Button>
          </div>
        </CardHeader>

        <div className="px-6 py-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative w-full sm:w-80">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search society, ID, advisor, head..."
              aria-label="Search societies"
              className="w-full min-h-[38px] rounded-lg border border-slate-300 bg-white pl-9 pr-3.5 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
            />
          </div>
          <span className="text-xs font-mono text-slate-500 tabular-nums">
            {rows.length} of {societies.length} societies
          </span>
        </div>

        <CardContent className="p-0">
          {rows.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={<Building2 className="h-8 w-8" />}
                title={societies.length === 0 ? 'No societies registered yet' : 'No matching societies'}
                description={
                  societies.length === 0
                    ? 'Register your first campus society to let organizers create society events.'
                    : 'Clear your search filter to view all registered societies.'
                }
                actionLabel={societies.length === 0 ? 'Add Society' : 'Clear Search'}
                onAction={() => {
                  if (societies.length === 0) {
                    setEditingSociety(null);
                    setModalOpen(true);
                  } else {
                    setSearch('');
                  }
                }}
              />
            </div>
          ) : (
            <DataTable columns={columns} data={rows} rowKey={(r) => r.society.id} />
          )}
        </CardContent>
      </Card>

      <SocietyFormModal
        isOpen={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditingSociety(null);
        }}
        editingSociety={editingSociety}
        users={users}
        currentAdminUid={actorUid}
        isSubmitting={isSubmitting}
        onSubmit={async (input, editingId) => {
          await onSaveSociety(input, editingId);
          success(
            editingId ? 'Society updated' : 'Society created',
            `"${input.name}" saved successfully.`
          );
        }}
      />

      <ConfirmDialog
        isOpen={Boolean(deletingSociety)}
        onClose={() => setDeletingSociety(null)}
        onConfirm={() => void handleConfirmDelete()}
        title="Delete Society"
        description={
          deletingSociety
            ? `Permanently delete "${deletingSociety.name}" (${deletingSociety.id})? Deletion is blocked if events still reference this society.`
            : ''
        }
        confirmLabel="Delete Society"
        variant="danger"
        isLoading={isSubmitting}
      />
    </div>
  );
}
