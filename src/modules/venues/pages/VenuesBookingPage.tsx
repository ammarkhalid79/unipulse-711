import React, { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Building2,
  CalendarPlus,
  Edit3,
  MapPin,
  Plus,
  Search,
  Trash2,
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
  ConfirmDialog,
  DataTable,
  EmptyState,
  ErrorBanner,
  PageLoader,
  Select,
  useToast,
  type DataTableColumn,
} from '../../../shared/ui';
import { VenueAvailabilityCalendar } from '../components/VenueAvailabilityCalendar';
import { VenueFormModal } from '../components/VenueFormModal';
import { useVenues } from '../hooks/useVenues';
import { useVenueSlots } from '../hooks/useVenueSlots';
import { createVenue, deleteVenue, updateVenue } from '../services/venueService';
import type { VenueDocument, VenueFormInput } from '../types';

export function VenuesBookingPage() {
  const { profile } = useAuth();
  const { success, error: toastError } = useToast();
  const [searchParams] = useSearchParams();

  const { venues, loading: venuesLoading, error: venuesError } = useVenues();
  const [selectedVenueId, setSelectedVenueId] = useState<string>(
    () => searchParams.get('venueId') || 'all'
  );
  const { slots, loading: slotsLoading, error: slotsError } = useVenueSlots(selectedVenueId);

  const [search, setSearch] = useState('');
  const [facilityFilter, setFacilityFilter] = useState('all');

  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingVenue, setEditingVenue] = useState<VenueDocument | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<VenueDocument | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const slotCountByVenue = useMemo(() => {
    const counts = new Map<string, number>();
    slots.forEach((s) => {
      counts.set(s.venueId, (counts.get(s.venueId) ?? 0) + 1);
    });
    return counts;
  }, [slots]);

  const allFacilities = useMemo(() => {
    const set = new Set<string>();
    venues.forEach((v) => v.facilities.forEach((f) => set.add(f)));
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [venues]);

  const filteredVenues = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return venues.filter((v) => {
      if (facilityFilter !== 'all' && !v.facilities.includes(facilityFilter)) {
        return false;
      }
      if (!needle) return true;
      return (
        v.name.toLowerCase().includes(needle) ||
        (v.location ?? '').toLowerCase().includes(needle) ||
        v.facilities.some((f) => f.toLowerCase().includes(needle))
      );
    });
  }, [venues, search, facilityFilter]);

  const stats = useMemo(() => {
    const totalCapacity = venues.reduce((acc, v) => acc + v.capacity, 0);
    const bookedVenues = new Set(slots.map((s) => s.venueId)).size;
    return {
      totalVenues: venues.length,
      totalCapacity,
      bookedHours: slots.length,
      bookedVenues,
    };
  }, [venues, slots]);

  if (!profile) return null;
  if (venuesLoading && venues.length === 0) {
    return <PageLoader message="Loading venues and booking calendar..." />;
  }

  const canCreateOrEdit = profile.role === 'advisor' || profile.role === 'admin';
  const canDelete = profile.role === 'admin';

  const handleOpenCreate = () => {
    setEditingVenue(null);
    setFormModalOpen(true);
  };

  const handleOpenEdit = (venue: VenueDocument) => {
    setEditingVenue(venue);
    setFormModalOpen(true);
  };

  const handleSaveVenue = async (input: VenueFormInput) => {
    setSubmitting(true);
    try {
      if (editingVenue) {
        await updateVenue(profile, editingVenue.id, input);
        success('Venue updated', `"${input.name}" details have been saved.`);
      } else {
        const created = await createVenue(profile, input);
        success('Venue created', `"${created.name}" is now available for booking.`);
      }
      setFormModalOpen(false);
      setEditingVenue(null);
    } catch (err) {
      toastError('Could not save venue', getReadableErrorMessage(err));
      throw err;
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setSubmitting(true);
    try {
      await deleteVenue(profile, deleteTarget);
      success('Venue removed', `"${deleteTarget.name}" has been deleted.`);
      if (selectedVenueId === deleteTarget.id) {
        setSelectedVenueId('all');
      }
      setDeleteTarget(null);
    } catch (err) {
      toastError('Cannot delete venue', getReadableErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const columns: DataTableColumn<VenueDocument>[] = [
    {
      key: 'name',
      header: 'Venue & Location',
      render: (v) => (
        <div className="min-w-[180px]">
          <p className="font-semibold text-slate-900">{v.name}</p>
          {v.location && (
            <p className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
              <MapPin className="h-3 w-3 text-slate-400 shrink-0" aria-hidden="true" />
              <span>{v.location}</span>
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'capacity',
      header: 'Capacity',
      align: 'right',
      render: (v) => (
        <span className="font-mono font-semibold text-slate-900 tabular-nums">
          {v.capacity.toLocaleString()} seats
        </span>
      ),
    },
    {
      key: 'facilities',
      header: 'Facilities',
      render: (v) => (
        <span className="text-xs text-slate-600">
          {v.facilities.length > 0 ? v.facilities.join(' · ') : 'Standard seating'}
        </span>
      ),
    },
    {
      key: 'slots',
      header: 'Booked Hours',
      align: 'right',
      render: (v) => {
        const count =
          selectedVenueId === 'all' || selectedVenueId === v.id
            ? slotCountByVenue.get(v.id) ?? 0
            : '—';
        return <span className="font-mono text-xs text-slate-700 tabular-nums">{count}</span>;
      },
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (v) => (
        <div className="inline-flex items-center justify-end gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setSelectedVenueId(v.id)}
          >
            Schedule
          </Button>
          <Link to={`/events/new?venueId=${encodeURIComponent(v.id)}`}>
            <Button
              variant="primary"
              size="sm"
              leftIcon={<CalendarPlus className="h-3.5 w-3.5" />}
            >
              Book
            </Button>
          </Link>
          {canCreateOrEdit && (
            <Button
              variant="ghost"
              size="sm"
              leftIcon={<Edit3 className="h-3.5 w-3.5" />}
              onClick={() => handleOpenEdit(v)}
            >
              Edit
            </Button>
          )}
          {canDelete && (
            <Button
              variant="ghost"
              size="sm"
              className="text-red-700 hover:bg-red-50"
              leftIcon={<Trash2 className="h-3.5 w-3.5" />}
              onClick={() => setDeleteTarget(v)}
            >
              Delete
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      {(venuesError || slotsError) && (
        <ErrorBanner
          title="Venue data sync issue"
          message={venuesError || slotsError || 'Failed to load venue data.'}
        />
      )}

      {/* 4-Column Summary KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-5">
            <p className="text-xs font-medium text-slate-500">Campus Venues</p>
            <p className="mt-1.5 text-2xl font-bold text-slate-900 font-display tabular-nums">
              {stats.totalVenues}
            </p>
            <p className="mt-1 text-xs text-slate-500">Registered event spaces</p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <p className="text-xs font-medium text-slate-500">Total Seating Capacity</p>
            <p className="mt-1.5 text-2xl font-bold text-slate-900 font-display tabular-nums">
              {stats.totalCapacity.toLocaleString()}
            </p>
            <p className="mt-1 text-xs text-slate-500">Across all campus halls</p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <p className="text-xs font-medium text-slate-500">
              {selectedVenueId === 'all' ? 'Locked Slot Hours' : 'Selected Venue Locks'}
            </p>
            <p className="mt-1.5 text-2xl font-bold text-emerald-700 font-display tabular-nums">
              {slotsLoading ? '—' : stats.bookedHours}
            </p>
            <p className="mt-1 text-xs text-slate-500">Transaction-protected hours</p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <p className="text-xs font-medium text-slate-500">Active Booked Venues</p>
            <p className="mt-1.5 text-2xl font-bold text-slate-900 font-display tabular-nums">
              {slotsLoading ? '—' : stats.bookedVenues}
            </p>
            <p className="mt-1 text-xs text-slate-500">With scheduled slot locks</p>
          </CardContent>
        </Card>
      </div>

      {/* Availability Calendar */}
      <VenueAvailabilityCalendar
        venues={venues}
        slots={slots}
        selectedVenueId={selectedVenueId}
        onSelectVenueId={setSelectedVenueId}
      />

      {/* Venue Directory & Admin Management */}
      <Card>
        <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Building2 className="h-5 w-5 text-emerald-700" aria-hidden="true" />
              <span>Campus Venue Directory</span>
            </CardTitle>
            <CardDescription>
              {canCreateOrEdit
                ? 'Manage auditoriums, seminar rooms, and labs available for event reservations.'
                : 'Inspect venue capacities, facilities, and click Book to create an event with slot locking.'}
            </CardDescription>
          </div>

          {canCreateOrEdit && (
            <Button
              variant="primary"
              size="sm"
              leftIcon={<Plus className="h-4 w-4" />}
              onClick={handleOpenCreate}
              className="shrink-0"
            >
              Add Venue
            </Button>
          )}
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-7 relative">
              <Search
                className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search venue name, block, or facility..."
                className="w-full min-h-[40px] rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
              />
            </div>

            <div className="md:col-span-5">
              <Select
                value={facilityFilter}
                onChange={(e) => setFacilityFilter(e.target.value)}
                options={[
                  { value: 'all', label: 'All Facilities' },
                  ...allFacilities.map((f) => ({ value: f, label: f })),
                ]}
              />
            </div>
          </div>

          {filteredVenues.length === 0 ? (
            <EmptyState
              icon={<Building2 className="h-6 w-6" />}
              title={venues.length === 0 ? 'No campus venues configured' : 'No matching venues'}
              description={
                venues.length === 0
                  ? 'Add your first auditorium, seminar hall, or lab to enable conflict-free venue booking.'
                  : 'Try clearing your search or selecting a different facility filter.'
              }
              actionLabel={canCreateOrEdit && venues.length === 0 ? 'Add First Venue' : undefined}
              onAction={canCreateOrEdit && venues.length === 0 ? handleOpenCreate : undefined}
            />
          ) : (
            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <DataTable
                columns={columns}
                data={filteredVenues}
                rowKey={(row) => row.id}
              />
            </div>
          )}
        </CardContent>
      </Card>

      <VenueFormModal
        isOpen={formModalOpen}
        onClose={() => {
          setFormModalOpen(false);
          setEditingVenue(null);
        }}
        initialVenue={editingVenue}
        isSubmitting={submitting}
        onSubmit={handleSaveVenue}
      />

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void handleConfirmDelete()}
        title="Delete Campus Venue"
        description={`Remove "${deleteTarget?.name ?? ''}" from the campus directory? Venues with active hourly bookings cannot be deleted until those events are cancelled or rescheduled.`}
        confirmLabel="Delete Venue"
        variant="danger"
        isLoading={submitting}
      />
    </div>
  );
}
