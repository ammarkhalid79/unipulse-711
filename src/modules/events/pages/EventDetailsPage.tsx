import React, { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Ban,
  Calendar,
  CalendarClock,
  CheckCircle2,
  Edit3,
  Globe,
  MapPin,
  MessageSquare,
  PlayCircle,
  QrCode,
  RotateCcw,
  Send,
  Users,
} from 'lucide-react';
import { useAuth } from '../../../shared/auth';
import { getReadableErrorMessage } from '../../../shared/firebase';
import { formatKarachiDateTime } from '../../../shared/utils';
import type { EventStatus } from '../../../shared/types';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ConfirmDialog,
  ErrorBanner,
  PageLoader,
  useToast,
} from '../../../shared/ui';
import { EventStatusIndicator } from '../components/EventStatusIndicator';
import { RescheduleModal } from '../components/RescheduleModal';
import { ReviewEventModal } from '../components/ReviewEventModal';
import { useEventDetail } from '../hooks/useEventDetail';
import { rescheduleEvent, transitionEventStatus } from '../services/eventService';
import { canTransitionEventStatus, type RescheduleEventInput } from '../types';
import { EventRegistrationPanel } from '../../registrations';
import { EventAnnouncementsPanel } from '../../notifications';
import { EventFeedbackAndCertPanel } from '../../certificates';

export function EventDetailsPage() {
  const { eventId } = useParams<{ eventId: string }>();
  const { profile } = useAuth();
  const { success, error: toastError } = useToast();
  const { event, venue, society, venues, loading, error } = useEventDetail(eventId);

  const [imgFailed, setImgFailed] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [rescheduleOpen, setRescheduleOpen] = useState(false);
  const [cancelConfirmOpen, setCancelConfirmOpen] = useState(false);
  const [reviewDecision, setReviewDecision] = useState<'approved' | 'draft' | 'cancelled' | null>(null);

  if (!profile) return null;
  if (loading) return <PageLoader message="Loading event details..." />;
  if (error) return <ErrorBanner title="Could not load event" message={error} />;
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

  const isAdvisorOrAdmin = profile.role === 'advisor' || profile.role === 'admin';
  const isSocietyOrganizer =
    profile.role === 'organizer' && profile.societyIds.includes(event.societyId);
  const canManage = isAdvisorOrAdmin || isSocietyOrganizer;

  const canEdit =
    (profile.role === 'admin' && event.status !== 'completed') ||
    (canManage && (event.status === 'draft' || event.status === 'submitted'));

  const canReschedule =
    canManage && (event.status === 'approved' || event.status === 'published');

  const handleTransition = async (nextStatus: EventStatus, comment?: string) => {
    setActionLoading(true);
    try {
      await transitionEventStatus(profile, event, nextStatus, comment);
      success('Event status updated', `Event is now ${nextStatus}.`);
      setReviewDecision(null);
      setCancelConfirmOpen(false);
    } catch (err) {
      toastError('Transition blocked', getReadableErrorMessage(err));
    } finally {
      setActionLoading(false);
    }
  };

  const handleReschedule = async (input: RescheduleEventInput) => {
    setActionLoading(true);
    try {
      await rescheduleEvent(profile, event, input);
      success('Schedule updated', 'Event date, time, and venue have been updated.');
      setRescheduleOpen(false);
    } catch (err) {
      toastError('Could not reschedule', getReadableErrorMessage(err));
      throw err;
    } finally {
      setActionLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <Link
          to="/events"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to Events</span>
        </Link>

        <div className="flex flex-wrap items-center gap-2.5">
          {canManage &&
            (event.status === 'published' ||
              event.status === 'ongoing' ||
              event.status === 'completed') && (
              <Link to={`/events/${event.id}/attendance`}>
                <Button variant="outline" size="sm" leftIcon={<QrCode className="h-4 w-4" />}>
                  Attendance Scanner
                </Button>
              </Link>
            )}
          {canEdit && (
            <Link to={`/events/${event.id}/edit`}>
              <Button variant="outline" size="sm" leftIcon={<Edit3 className="h-4 w-4" />}>
                Edit
              </Button>
            </Link>
          )}
          {canReschedule && (
            <Button
              variant="outline"
              size="sm"
              leftIcon={<CalendarClock className="h-4 w-4" />}
              onClick={() => setRescheduleOpen(true)}
            >
              Reschedule
            </Button>
          )}
          {canManage && canTransitionEventStatus(event.status, 'cancelled', profile.role) && (
            <Button
              variant="danger"
              size="sm"
              leftIcon={<Ban className="h-4 w-4" />}
              onClick={() => setCancelConfirmOpen(true)}
            >
              Cancel Event
            </Button>
          )}
        </div>
      </div>

      {/* Main 2-Column Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 space-y-6">
          <Card className="overflow-hidden">
            <div className="aspect-[16/9] bg-slate-900 overflow-hidden">
              {event.posterUrl && !imgFailed ? (
                <img
                  src={event.posterUrl}
                  alt={`${event.title} poster`}
                  referrerPolicy="no-referrer"
                  onError={() => setImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full bg-gradient-to-br from-slate-900 via-emerald-950 to-slate-800 flex flex-col items-center justify-center p-6 text-center text-white">
                  <Calendar className="h-10 w-10 text-emerald-400/70 mb-3" aria-hidden="true" />
                  <p className="text-sm font-medium text-slate-200">{event.category}</p>
                </div>
              )}
            </div>

            <CardContent className="p-6 sm:p-8 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span className="font-semibold text-emerald-800">{event.category}</span>
                  <span aria-hidden="true">·</span>
                  <span>{society?.name ?? event.societyId}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {event.fee > 0 ? `PKR ${event.fee.toLocaleString()}` : 'Free Entry'}
                  </span>
                </div>
                <EventStatusIndicator status={event.status} />
              </div>

              <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 font-display [text-wrap:balance]">
                {event.title}
              </h1>

              <p className="text-sm sm:text-base text-slate-700 leading-relaxed whitespace-pre-line">
                {event.description}
              </p>

              {event.reviewComment && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-1.5">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                    <MessageSquare className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                    <span>Advisor / Admin Review Note</span>
                  </div>
                  <p className="text-sm text-slate-700">{event.reviewComment}</p>
                  {event.reviewedAt && (
                    <p className="text-xs text-slate-500 font-mono tabular-nums">
                      Reviewed {formatKarachiDateTime(event.reviewedAt)} PKT
                    </p>
                  )}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Workflow Controls for Organizers / Advisors / Admins */}
          {canManage && (
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Workflow & Status Transitions</CardTitle>
                  <CardDescription>
                    Validated transitions enforce institutional review before public publication.
                  </CardDescription>
                </div>
              </CardHeader>
              <CardContent className="flex flex-wrap items-center gap-3">
                {event.status === 'draft' &&
                  canTransitionEventStatus('draft', 'submitted', profile.role) && (
                    <Button
                      variant="primary"
                      isLoading={actionLoading}
                      leftIcon={<Send className="h-4 w-4" />}
                      onClick={() => void handleTransition('submitted')}
                    >
                      Submit for Approval
                    </Button>
                  )}

                {event.status === 'submitted' && isSocietyOrganizer && !isAdvisorOrAdmin && (
                  <Button
                    variant="outline"
                    isLoading={actionLoading}
                    leftIcon={<RotateCcw className="h-4 w-4" />}
                    onClick={() => void handleTransition('draft')}
                  >
                    Withdraw to Draft
                  </Button>
                )}

                {event.status === 'submitted' && isAdvisorOrAdmin && (
                  <>
                    <Button
                      variant="primary"
                      isLoading={actionLoading}
                      leftIcon={<CheckCircle2 className="h-4 w-4" />}
                      onClick={() => setReviewDecision('approved')}
                    >
                      Approve Proposal
                    </Button>
                    <Button
                      variant="outline"
                      isLoading={actionLoading}
                      leftIcon={<RotateCcw className="h-4 w-4" />}
                      onClick={() => setReviewDecision('draft')}
                    >
                      Return for Revision
                    </Button>
                    <Button
                      variant="danger"
                      isLoading={actionLoading}
                      leftIcon={<Ban className="h-4 w-4" />}
                      onClick={() => setReviewDecision('cancelled')}
                    >
                      Reject
                    </Button>
                  </>
                )}

                {event.status === 'approved' &&
                  canTransitionEventStatus('approved', 'published', profile.role) && (
                    <Button
                      variant="primary"
                      isLoading={actionLoading}
                      leftIcon={<Globe className="h-4 w-4" />}
                      onClick={() => void handleTransition('published')}
                    >
                      Publish to Campus
                    </Button>
                  )}

                {event.status === 'published' &&
                  canTransitionEventStatus('published', 'ongoing', profile.role) && (
                    <Button
                      variant="secondary"
                      isLoading={actionLoading}
                      leftIcon={<PlayCircle className="h-4 w-4" />}
                      onClick={() => void handleTransition('ongoing')}
                    >
                      Mark as Ongoing
                    </Button>
                  )}

                {event.status === 'ongoing' &&
                  canTransitionEventStatus('ongoing', 'completed', profile.role) && (
                    <Button
                      variant="primary"
                      isLoading={actionLoading}
                      leftIcon={<CheckCircle2 className="h-4 w-4" />}
                      onClick={() => void handleTransition('completed')}
                    >
                      Mark Completed
                    </Button>
                  )}

                {(event.status === 'completed' || event.status === 'cancelled') && (
                  <p className="text-sm text-slate-500">
                    This event is in terminal state ({event.status}) and no further transitions apply.
                  </p>
                )}
              </CardContent>
            </Card>
          )}

          <EventAnnouncementsPanel event={event} user={profile} canManage={canManage} />

          <EventFeedbackAndCertPanel
            event={event}
            user={profile}
            canManage={canManage}
            venueName={venue?.name}
            societyName={society?.name}
          />
        </div>

        {/* Right Metadata Sidebar */}
        <div className="lg:col-span-4 space-y-6">
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Schedule & Venue</CardTitle>
                <CardDescription>Displayed in Asia/Karachi (PKT)</CardDescription>
              </div>
            </CardHeader>
            <CardContent className="space-y-4 text-sm">
              <div className="space-y-1">
                <p className="text-xs text-slate-500">Starts</p>
                <p className="font-mono text-xs font-semibold text-slate-900 tabular-nums">
                  {formatKarachiDateTime(event.startTime)} PKT
                </p>
              </div>
              <div className="space-y-1">
                <p className="text-xs text-slate-500">Ends</p>
                <p className="font-mono text-xs font-semibold text-slate-900 tabular-nums">
                  {formatKarachiDateTime(event.endTime)} PKT
                </p>
              </div>
              <div className="pt-3 border-t border-slate-100 space-y-1">
                <p className="text-xs text-slate-500 flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                  <span>Venue</span>
                </p>
                <p className="font-semibold text-slate-900">{venue?.name ?? event.venueId}</p>
                {venue?.location && <p className="text-xs text-slate-500">{venue.location}</p>}
                {venue && venue.facilities.length > 0 && (
                  <p className="text-xs text-slate-500 pt-1">
                    Facilities: {venue.facilities.join(' · ')}
                  </p>
                )}
                {profile.role !== 'student' && event.venueId && (
                  <Link
                    to={`/venues?venueId=${encodeURIComponent(event.venueId)}`}
                    className="inline-block text-xs font-semibold text-emerald-700 hover:underline pt-1"
                  >
                    View Venue Schedule
                  </Link>
                )}
              </div>

              <div className="pt-3 border-t border-slate-100 space-y-1">
                <p className="text-xs text-slate-500 flex items-center gap-1.5">
                  <Users className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                  <span>Capacity & Seats</span>
                </p>
                <p className="font-semibold text-slate-900 tabular-nums">
                  {event.registeredCount} / {event.capacity} registered
                </p>
              </div>
            </CardContent>
          </Card>

          <EventRegistrationPanel event={event} user={profile} canManage={canManage} />
        </div>
      </div>

      <RescheduleModal
        isOpen={rescheduleOpen}
        onClose={() => setRescheduleOpen(false)}
        event={event}
        venues={venues}
        isSubmitting={actionLoading}
        onSubmit={handleReschedule}
      />

      <ReviewEventModal
        isOpen={Boolean(reviewDecision)}
        onClose={() => setReviewDecision(null)}
        event={event}
        decision={reviewDecision ?? 'approved'}
        isSubmitting={actionLoading}
        onConfirm={(comment) => handleTransition(reviewDecision ?? 'approved', comment)}
      />

      <ConfirmDialog
        isOpen={cancelConfirmOpen}
        onClose={() => setCancelConfirmOpen(false)}
        onConfirm={() => void handleTransition('cancelled')}
        title="Cancel Campus Event"
        description={`Are you sure you want to cancel "${event.title}"? Cancelled events cannot be reopened.`}
        confirmLabel="Confirm Cancellation"
        variant="danger"
        isLoading={actionLoading}
      />
    </div>
  );
}
