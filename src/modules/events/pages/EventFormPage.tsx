import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, CheckCircle2, ImagePlus, Plus, Save, Send } from 'lucide-react';
import { useAuth } from '../../../shared/auth';
import { getReadableErrorMessage } from '../../../shared/firebase';
import { karachiInputToUtcDate, toKarachiDateTimeInput } from '../../../shared/utils';
import type { SocietyDocument, VenueDocument } from '../../../shared/types';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ErrorBanner,
  Input,
  PageLoader,
  Select,
  useToast,
} from '../../../shared/ui';
import { checkVenueAvailability, type SlotConflictItem } from '../../venues';
import { QuickSocietyModal, QuickVenueModal } from '../components/QuickSetupModals';
import {
  createEvent,
  listSocieties,
  listVenues,
  subscribeToEventById,
  updateEvent,
} from '../services/eventService';
import {
  DEPARTMENT_LIST,
  EVENT_CATEGORIES,
  SEMESTER_NUMBERS,
  type EventDocument,
} from '../types';

export function EventFormPage() {
  const { eventId } = useParams<{ eventId?: string }>();
  const [searchParams] = useSearchParams();
  const isEditing = Boolean(eventId);
  const queryVenueId = !isEditing ? (searchParams.get('venueId') ?? '') : '';
  const queryStart = !isEditing ? (searchParams.get('start') ?? '') : '';
  const queryEnd = !isEditing ? (searchParams.get('end') ?? '') : '';
  const queryPollTitle = !isEditing ? (searchParams.get('pollTitle') ?? '') : '';
  const queryPollDescription = !isEditing ? (searchParams.get('pollDescription') ?? '') : '';
  const queryPollSocietyId = !isEditing ? (searchParams.get('pollSocietyId') ?? '') : '';

  const { profile } = useAuth();
  const { success, error: toastError } = useToast();
  const navigate = useNavigate();

  const [existingEvent, setExistingEvent] = useState<EventDocument | null>(null);
  const [venues, setVenues] = useState<VenueDocument[]>([]);
  const [societies, setSocieties] = useState<SocietyDocument[]>([]);
  const [loadingInit, setLoadingInit] = useState(true);
  const [initError, setInitError] = useState<string | null>(null);

  const [title, setTitle] = useState(() => queryPollTitle);
  const [description, setDescription] = useState(() => queryPollDescription);
  const [category, setCategory] = useState<string>(EVENT_CATEGORIES[0]);
  const [startTimeLocal, setStartTimeLocal] = useState(() => queryStart);
  const [endTimeLocal, setEndTimeLocal] = useState(() => queryEnd);
  const [venueId, setVenueId] = useState(() => queryVenueId);
  const [societyId, setSocietyId] = useState(() => queryPollSocietyId);
  const [capacity, setCapacity] = useState('100');
  const [fee, setFee] = useState('0');
  const [selectedDepartments, setSelectedDepartments] = useState<string[]>([]);
  const [selectedSemesters, setSelectedSemesters] = useState<number[]>([]);
  const [posterUrl, setPosterUrl] = useState('');
  const [posterFile, setPosterFile] = useState<File | null>(null);
  const [posterPreview, setPosterPreview] = useState('');
  const [registrationMode, setRegistrationMode] = useState<'individual' | 'team' | 'both'>('both');
  const [minTeamSize, setMinTeamSize] = useState('2');
  const [maxTeamSize, setMaxTeamSize] = useState('4');
  const [registrationDeadlineLocal, setRegistrationDeadlineLocal] = useState('');
  const [cancellationDeadlineLocal, setCancellationDeadlineLocal] = useState('');
  const [customEligibilityNote, setCustomEligibilityNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const [slotConflicts, setSlotConflicts] = useState<SlotConflictItem[]>([]);
  const [checkingAvailability, setCheckingAvailability] = useState(false);
  const [availabilityInvalidRange, setAvailabilityInvalidRange] = useState<string | null>(null);

  const [venueModalOpen, setVenueModalOpen] = useState(false);
  const [societyModalOpen, setSocietyModalOpen] = useState(false);

  const isAdvisorOrAdmin = profile?.role === 'advisor' || profile?.role === 'admin';

  useEffect(() => {
    let active = true;
    setLoadingInit(true);
    setInitError(null);

    void Promise.all([listVenues(), listSocieties()])
      .then(([vList, sList]) => {
        if (!active) return;
        setVenues(vList);
        setSocieties(sList);
        if (!isEditing) {
          if (queryVenueId && vList.some((v) => v.id === queryVenueId)) {
            setVenueId(queryVenueId);
          } else if (vList.length > 0) {
            setVenueId((prev) => prev || vList[0].id);
          }
          const allowedSocieties =
            profile?.role === 'organizer'
              ? sList.filter((s) => profile.societyIds.includes(s.id))
              : sList;
          if (queryPollSocietyId && allowedSocieties.some((s) => s.id === queryPollSocietyId)) {
            setSocietyId(queryPollSocietyId);
          } else if (allowedSocieties.length > 0) {
            setSocietyId(allowedSocieties[0].id);
          }
          setLoadingInit(false);
        }
      })
      .catch((err) => {
        if (!active) return;
        setInitError(getReadableErrorMessage(err, 'Unable to load venues and societies.'));
        setLoadingInit(false);
      });

    return () => {
      active = false;
    };
  }, [isEditing, profile, queryVenueId, queryPollSocietyId]);

  useEffect(() => {
    if (!isEditing || !eventId) return;
    const unsub = subscribeToEventById(
      eventId,
      (docData) => {
        setExistingEvent(docData);
        if (docData) {
          setTitle(docData.title);
          setDescription(docData.description);
          setCategory(docData.category);
          setStartTimeLocal(toKarachiDateTimeInput(docData.startTime));
          setEndTimeLocal(toKarachiDateTimeInput(docData.endTime));
          setVenueId(docData.venueId);
          setSocietyId(docData.societyId);
          setCapacity(String(docData.capacity));
          setFee(String(docData.fee));
          setSelectedDepartments(docData.eligibility?.departments ?? []);
          setSelectedSemesters(docData.eligibility?.semesters ?? []);
          setPosterUrl(docData.posterUrl);
          setPosterPreview(docData.posterUrl);
          setRegistrationMode(docData.registrationMode ?? 'both');
          setMinTeamSize(String(docData.minTeamSize ?? 2));
          setMaxTeamSize(String(docData.maxTeamSize ?? 4));
          setRegistrationDeadlineLocal(
            docData.registrationDeadline ? toKarachiDateTimeInput(docData.registrationDeadline) : ''
          );
          setCancellationDeadlineLocal(
            docData.cancellationDeadline ? toKarachiDateTimeInput(docData.cancellationDeadline) : ''
          );
          setCustomEligibilityNote(docData.customEligibilityNote ?? '');
        }
        setLoadingInit(false);
      },
      (err) => {
        setInitError(getReadableErrorMessage(err));
        setLoadingInit(false);
      }
    );
    return () => unsub();
  }, [isEditing, eventId]);

  useEffect(() => {
    let active = true;
    const startDate = karachiInputToUtcDate(startTimeLocal);
    const endDate = karachiInputToUtcDate(endTimeLocal);

    if (!venueId || !startDate || !endDate) {
      setSlotConflicts([]);
      setAvailabilityInvalidRange(null);
      setCheckingAvailability(false);
      return;
    }

    if (endDate.getTime() <= startDate.getTime()) {
      setSlotConflicts([]);
      setAvailabilityInvalidRange('Event end time must be after the start time.');
      setCheckingAvailability(false);
      return;
    }

    setAvailabilityInvalidRange(null);
    const venueName = venues.find((v) => v.id === venueId)?.name ?? venueId;
    setCheckingAvailability(true);

    const timer = window.setTimeout(() => {
      checkVenueAvailability(venueId, venueName, startDate, endDate, existingEvent?.id)
        .then((conflicts) => {
          if (!active) return;
          setSlotConflicts(conflicts);
          setCheckingAvailability(false);
        })
        .catch((err) => {
          if (!active) return;
          setSlotConflicts([]);
          setAvailabilityInvalidRange(
            err instanceof Error ? err.message : 'Unable to verify venue slot availability.'
          );
          setCheckingAvailability(false);
        });
    }, 200);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [venueId, startTimeLocal, endTimeLocal, venues, existingEvent?.id]);

  if (!profile) return null;
  if (loadingInit) return <PageLoader message="Loading event form..." />;

  if (initError) {
    return <ErrorBanner title="Cannot load event form" message={initError} />;
  }

  if (isEditing && !existingEvent) {
    return (
      <ErrorBanner
        title="Event not found"
        message="This event could not be found or you do not have access to edit it."
      />
    );
  }

  const availableSocieties =
    profile.role === 'organizer'
      ? societies.filter((s) => profile.societyIds.includes(s.id))
      : societies;

  const selectedVenue = venues.find((v) => v.id === venueId);
  const parsedCapacity = Number(capacity) || 0;
  const exceedsVenueCap = Boolean(selectedVenue && parsedCapacity > selectedVenue.capacity);

  const toggleDept = (dept: string) => {
    setSelectedDepartments((prev) =>
      prev.includes(dept) ? prev.filter((d) => d !== dept) : [...prev, dept]
    );
  };

  const toggleSemester = (sem: number) => {
    setSelectedSemesters((prev) =>
      prev.includes(sem) ? prev.filter((s) => s !== sem) : [...prev, sem].sort((a, b) => a - b)
    );
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      toastError('Poster too large', 'Please select an image smaller than 5 MB.');
      return;
    }
    setPosterFile(file);
    setPosterPreview(URL.createObjectURL(file));
  };

  const submitWithStatus = async (targetStatus: 'draft' | 'submitted') => {
    setSubmitting(true);
    setSubmitError(null);
    try {
      const payload = {
        title,
        description,
        category,
        startTimeLocal,
        endTimeLocal,
        venueId,
        societyId,
        capacity: Number(capacity),
        fee: Number(fee) || 0,
        status: targetStatus,
        eligibility: {
          departments: selectedDepartments,
          semesters: selectedSemesters,
        },
        posterUrl,
        registrationMode,
        minTeamSize: Number(minTeamSize) || 2,
        maxTeamSize: Number(maxTeamSize) || 4,
        registrationDeadlineLocal,
        cancellationDeadlineLocal,
        customEligibilityNote,
      };

      if (isEditing && existingEvent) {
        await updateEvent(profile, existingEvent, payload, posterFile);
        success(
          targetStatus === 'submitted' ? 'Event submitted for approval' : 'Event changes saved',
          `"${title}" has been updated.`
        );
        navigate(`/events/${existingEvent.id}`);
      } else {
        const newId = await createEvent(profile, payload, posterFile);
        success(
          targetStatus === 'submitted' ? 'Submitted for advisor review' : 'Draft saved',
          `"${title}" has been created.`
        );
        navigate(`/events/${newId}`);
      }
    } catch (err) {
      const msg = getReadableErrorMessage(err);
      setSubmitError(msg);
      toastError('Could not save event', msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex items-center justify-between gap-4">
        <Link
          to={isEditing && existingEvent ? `/events/${existingEvent.id}` : '/events'}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>{isEditing ? 'Back to event details' : 'Back to events'}</span>
        </Link>
      </div>

      {(venues.length === 0 || availableSocieties.length === 0) && (
        <Card>
          <CardContent className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="text-sm font-semibold text-slate-900">
                {venues.length === 0 && availableSocieties.length === 0
                  ? 'Starter Venue and Society Needed'
                  : venues.length === 0
                    ? 'No Campus Venues Registered Yet'
                    : 'No Society Assigned'}
              </p>
              <p className="text-xs text-slate-600 mt-1">
                {isAdvisorOrAdmin
                  ? 'Create a venue and society below to start scheduling campus events.'
                  : 'Ask an Advisor or Admin to register a venue and assign your society ID.'}
              </p>
            </div>
            {isAdvisorOrAdmin && (
              <div className="flex flex-wrap gap-2 shrink-0">
                <Button variant="outline" size="sm" leftIcon={<Plus className="h-3.5 w-3.5" />} onClick={() => setVenueModalOpen(true)}>
                  Add Venue
                </Button>
                <Button variant="outline" size="sm" leftIcon={<Plus className="h-3.5 w-3.5" />} onClick={() => setSocietyModalOpen(true)}>
                  Add Society
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <div>
            <CardTitle>{isEditing ? 'Edit Event Proposal' : 'Create Campus Event'}</CardTitle>
            <CardDescription>
              Schedule times are entered in campus local time (Asia/Karachi, PKT) and stored in UTC.
            </CardDescription>
          </div>
        </CardHeader>

        <CardContent>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submitWithStatus('submitted');
            }}
            className="space-y-6"
          >
            {queryPollTitle && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs text-emerald-950 flex items-start gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  Pre-filled from winning poll option <span className="font-semibold">"{queryPollTitle}"</span>. Complete the venue, schedule, and capacity below to submit your event proposal.
                </span>
              </div>
            )}
            {submitError && (
              <ErrorBanner title="Cannot book venue or save event" message={submitError} />
            )}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
              <div className="md:col-span-8">
                <Input
                  label="Event Title"
                  required
                  minLength={3}
                  maxLength={160}
                  placeholder="e.g. Annual AI & Systems Hackathon"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </div>
              <div className="md:col-span-4">
                <Select
                  label="Category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  options={EVENT_CATEGORIES.map((c) => ({ value: c, label: c }))}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-slate-700">Event Description</label>
              <textarea
                required
                minLength={10}
                maxLength={4000}
                rows={4}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Outline the agenda, speakers, prerequisites, and outcomes..."
                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-slate-700">Host Society</span>
                  {isAdvisorOrAdmin && (
                    <button
                      type="button"
                      onClick={() => setSocietyModalOpen(true)}
                      className="text-xs font-semibold text-emerald-700 hover:underline cursor-pointer"
                    >
                      + New Society
                    </button>
                  )}
                </div>
                <Select
                  value={societyId}
                  disabled={isEditing}
                  onChange={(e) => setSocietyId(e.target.value)}
                  options={
                    availableSocieties.length > 0
                      ? availableSocieties.map((s) => ({ value: s.id, label: s.name }))
                      : [{ value: '', label: 'No societies available', disabled: true }]
                  }
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-slate-700">Campus Venue</span>
                  {isAdvisorOrAdmin && (
                    <button
                      type="button"
                      onClick={() => setVenueModalOpen(true)}
                      className="text-xs font-semibold text-emerald-700 hover:underline cursor-pointer"
                    >
                      + New Venue
                    </button>
                  )}
                </div>
                <Select
                  value={venueId}
                  onChange={(e) => setVenueId(e.target.value)}
                  options={
                    venues.length > 0
                      ? venues.map((v) => ({
                          value: v.id,
                          label: `${v.name} (Cap: ${v.capacity})`,
                        }))
                      : [{ value: '', label: 'No venues available', disabled: true }]
                  }
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <Input
                label="Start Time (PKT)"
                type="datetime-local"
                required
                value={startTimeLocal}
                onChange={(e) => setStartTimeLocal(e.target.value)}
              />
              <Input
                label="End Time (PKT)"
                type="datetime-local"
                required
                value={endTimeLocal}
                onChange={(e) => setEndTimeLocal(e.target.value)}
              />
              <Input
                label="Seat Capacity"
                type="number"
                required
                min={1}
                max={50000}
                value={capacity}
                onChange={(e) => setCapacity(e.target.value)}
                error={
                  exceedsVenueCap
                    ? `Exceeds ${selectedVenue?.name} capacity (${selectedVenue?.capacity}).`
                    : undefined
                }
              />
              <Input
                label="Entry Fee (PKR)"
                type="number"
                required
                min={0}
                max={1000000}
                value={fee}
                onChange={(e) => setFee(e.target.value)}
                hint="Enter 0 for free events."
              />
            </div>

            {venueId && startTimeLocal && endTimeLocal && (
              <div>
                {availabilityInvalidRange ? (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 flex items-start gap-2.5">
                    <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-700" aria-hidden="true" />
                    <span>{availabilityInvalidRange}</span>
                  </div>
                ) : checkingAvailability ? (
                  <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-600">
                    Checking hourly venue slot locks for {selectedVenue?.name ?? 'selected venue'}...
                  </div>
                ) : slotConflicts.length > 0 ? (
                  <div className="rounded-lg border border-red-200 bg-red-50 p-4 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-red-900 flex items-center gap-1.5">
                        <AlertTriangle className="h-4 w-4 text-red-700 shrink-0" aria-hidden="true" />
                        <span>
                          Venue Conflict: {slotConflicts.length} overlapping hourly slot
                          {slotConflicts.length === 1 ? '' : 's'} already reserved at{' '}
                          {selectedVenue?.name ?? venueId}
                        </span>
                      </p>
                      <Link
                        to={`/venues?venueId=${encodeURIComponent(venueId)}`}
                        className="text-xs font-semibold text-red-800 hover:underline"
                      >
                        Open Venue Calendar
                      </Link>
                    </div>
                    <ul className="space-y-1 text-xs text-red-800 pl-5 list-disc font-mono tabular-nums">
                      {slotConflicts.map((c) => (
                        <li key={c.slotId}>
                          {c.label}
                          {c.eventTitle ? ` — ${c.eventTitle}` : ''}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-900">
                    <span className="inline-flex items-center gap-1.5 font-medium">
                      <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" aria-hidden="true" />
                      <span>
                        All requested hourly slots are open for {selectedVenue?.name ?? 'this venue'}.
                      </span>
                    </span>
                    <Link
                      to={`/venues?venueId=${encodeURIComponent(venueId)}`}
                      className="font-semibold text-emerald-800 hover:underline"
                    >
                      View Venue Schedule
                    </Link>
                  </div>
                )}
              </div>
            )}

            {/* Eligibility Controls */}
            <div className="pt-2 border-t border-slate-100 space-y-4">
              <div>
                <p className="text-sm font-medium text-slate-700">Eligible Departments</p>
                <p className="text-xs text-slate-500 mt-0.5">
                  Leave all unchecked to allow every department.
                </p>
                <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {DEPARTMENT_LIST.map((dept) => (
                    <label
                      key={dept}
                      className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={selectedDepartments.includes(dept)}
                        onChange={() => toggleDept(dept)}
                        className="h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-700"
                      />
                      <span>{dept}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div>
                <p className="text-sm font-medium text-slate-700">Eligible Semesters</p>
                <p className="text-xs text-slate-500 mt-0.5">
                  Leave all unchecked to allow all semesters.
                </p>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {SEMESTER_NUMBERS.map((sem) => {
                    const active = selectedSemesters.includes(sem);
                    return (
                      <button
                        key={sem}
                        type="button"
                        onClick={() => toggleSemester(sem)}
                        className={`min-h-[34px] px-3 py-1 rounded-md border text-xs font-medium tabular-nums transition-colors cursor-pointer ${
                          active
                            ? 'bg-emerald-700 text-white border-emerald-700'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        Sem {sem}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                <Select
                  label="Registration Format"
                  value={registrationMode}
                  onChange={(e) =>
                    setRegistrationMode(e.target.value as 'individual' | 'team' | 'both')
                  }
                  options={[
                    { value: 'both', label: 'Individual & Team Registration' },
                    { value: 'individual', label: 'Individual Only' },
                    { value: 'team', label: 'Team Only' },
                  ]}
                />
                {(registrationMode === 'team' || registrationMode === 'both') && (
                  <div className="grid grid-cols-2 gap-3">
                    <Input
                      label="Min Team Size"
                      type="number"
                      min={1}
                      max={20}
                      value={minTeamSize}
                      onChange={(e) => setMinTeamSize(e.target.value)}
                    />
                    <Input
                      label="Max Team Size"
                      type="number"
                      min={1}
                      max={20}
                      value={maxTeamSize}
                      onChange={(e) => setMaxTeamSize(e.target.value)}
                    />
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Input
                  label="Registration Deadline (PKT, optional)"
                  type="datetime-local"
                  value={registrationDeadlineLocal}
                  onChange={(e) => setRegistrationDeadlineLocal(e.target.value)}
                  hint="Defaults to event start time if left blank."
                />
                <Input
                  label="Cancellation Deadline (PKT, optional)"
                  type="datetime-local"
                  value={cancellationDeadlineLocal}
                  onChange={(e) => setCancellationDeadlineLocal(e.target.value)}
                  hint="Students cannot cancel after this cutoff."
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-sm font-medium text-slate-700">
                  Custom Eligibility Requirement (optional)
                </label>
                <input
                  type="text"
                  maxLength={500}
                  value={customEligibilityNote}
                  onChange={(e) => setCustomEligibilityNote(e.target.value)}
                  placeholder="e.g. Must bring student ID card and laptop with Git installed"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
                />
                <p className="text-xs text-slate-500">
                  If provided, registrants must explicitly confirm they satisfy this requirement before submitting.
                </p>
              </div>
            </div>

            {/* Poster Upload */}
            <div className="pt-2 border-t border-slate-100 space-y-3">
              <p className="text-sm font-medium text-slate-700">Event Poster (Firebase Storage)</p>
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
                <div className="sm:col-span-5">
                  <label className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-4 py-6 text-center hover:bg-slate-100/70 transition-colors cursor-pointer">
                    <ImagePlus className="h-6 w-6 text-slate-400 mb-2" aria-hidden="true" />
                    <span className="text-xs font-semibold text-slate-700">
                      {posterFile ? posterFile.name : 'Upload PNG, JPG, or WebP (< 5MB)'}
                    </span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleFileChange}
                      className="sr-only"
                    />
                  </label>
                </div>

                <div className="sm:col-span-7">
                  {posterPreview ? (
                    <div className="aspect-[16/9] max-h-40 rounded-lg overflow-hidden border border-slate-200 bg-slate-100">
                      <img
                        src={posterPreview}
                        alt="Poster preview"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </div>
                  ) : (
                    <Input
                      label="Or External Poster URL (optional)"
                      type="url"
                      maxLength={1000}
                      placeholder="https://..."
                      value={posterUrl}
                      onChange={(e) => {
                        setPosterUrl(e.target.value);
                        setPosterPreview(e.target.value);
                      }}
                    />
                  )}
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-end gap-3">
              <Button
                type="button"
                variant="outline"
                isLoading={submitting}
                disabled={venues.length === 0 || availableSocieties.length === 0}
                leftIcon={<Save className="h-4 w-4" />}
                onClick={() => void submitWithStatus('draft')}
              >
                Save as Draft
              </Button>
              <Button
                type="submit"
                variant="primary"
                isLoading={submitting}
                disabled={venues.length === 0 || availableSocieties.length === 0}
                leftIcon={<Send className="h-4 w-4" />}
              >
                Submit for Approval
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <QuickVenueModal
        isOpen={venueModalOpen}
        onClose={() => setVenueModalOpen(false)}
        actorUid={profile.uid}
        onCreated={(v) => {
          setVenues((prev) => [...prev, v].sort((a, b) => a.name.localeCompare(b.name)));
          setVenueId(v.id);
        }}
      />

      <QuickSocietyModal
        isOpen={societyModalOpen}
        onClose={() => setSocietyModalOpen(false)}
        actorUid={profile.uid}
        onCreated={(s) => {
          setSocieties((prev) => [...prev, s].sort((a, b) => a.name.localeCompare(b.name)));
          setSocietyId(s.id);
        }}
      />
    </div>
  );
}
