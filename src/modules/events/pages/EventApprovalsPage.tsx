import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Ban, CheckCircle2, ClipboardCheck, Eye, RotateCcw } from 'lucide-react';
import { useAuth } from '../../../shared/auth';
import { getReadableErrorMessage } from '../../../shared/firebase';
import { formatKarachiDateTime } from '../../../shared/utils';
import type { EventDocument } from '../../../shared/types';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  ErrorBanner,
  TableSkeleton,
  useToast,
} from '../../../shared/ui';
import { ReviewEventModal } from '../components/ReviewEventModal';
import { useEventApprovals } from '../hooks/useEventApprovals';
import { transitionEventStatus } from '../services/eventService';

export function EventApprovalsPage() {
  const { profile } = useAuth();
  const { success, error: toastError } = useToast();
  const canReview = profile?.role === 'advisor' || profile?.role === 'admin';
  const { submittedEvents, venueMap, societyMap, loading, error } = useEventApprovals(canReview);

  const [selectedEvent, setSelectedEvent] = useState<EventDocument | null>(null);
  const [decision, setDecision] = useState<'approved' | 'draft' | 'cancelled'>('approved');
  const [submitting, setSubmitting] = useState(false);

  if (!profile) return null;

  const openDecisionModal = (
    evt: EventDocument,
    nextDecision: 'approved' | 'draft' | 'cancelled'
  ) => {
    setSelectedEvent(evt);
    setDecision(nextDecision);
  };

  const handleConfirmReview = async (comment: string) => {
    if (!selectedEvent) return;
    setSubmitting(true);
    try {
      await transitionEventStatus(profile, selectedEvent, decision, comment);
      success(
        decision === 'approved'
          ? 'Event approved'
          : decision === 'draft'
            ? 'Returned for revision'
            : 'Proposal rejected',
        `"${selectedEvent.title}" status updated.`
      );
      setSelectedEvent(null);
    } catch (err) {
      toastError('Review action failed', getReadableErrorMessage(err));
    } finally {
      setSubmitting(false);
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
          <span>Back to Events Directory</span>
        </Link>
      </div>

      <Card>
        <CardHeader>
          <div>
            <CardTitle className="flex items-center gap-2">
              <ClipboardCheck className="h-5 w-5 text-emerald-700" aria-hidden="true" />
              <span>Advisor & Admin Approval Queue</span>
            </CardTitle>
            <CardDescription>
              Review submitted event proposals, leave feedback comments, and approve for publication.
            </CardDescription>
          </div>
          <span className="font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
            {submittedEvents.length} pending
          </span>
        </CardHeader>

        <CardContent className="p-0">
          {error ? (
            <div className="p-6">
              <ErrorBanner title="Could not load approval queue" message={error} />
            </div>
          ) : loading ? (
            <TableSkeleton rows={4} cols={4} />
          ) : submittedEvents.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={<ClipboardCheck className="h-8 w-8" />}
                title="Approval queue is clear"
                description="All submitted event proposals have been reviewed."
              />
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {submittedEvents.map((evt) => {
                const venue = venueMap.get(evt.venueId);
                const society = societyMap.get(evt.societyId);
                return (
                  <div
                    key={evt.id}
                    className="p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5 hover:bg-slate-50/50 transition-colors"
                  >
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="font-semibold text-emerald-800">{evt.category}</span>
                        <span aria-hidden="true">·</span>
                        <span>{society?.name ?? evt.societyId}</span>
                        <span aria-hidden="true">·</span>
                        <span>{venue?.name ?? evt.venueId}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">Capacity {evt.capacity}</span>
                      </div>

                      <Link
                        to={`/events/${evt.id}`}
                        className="block text-base font-semibold text-slate-900 hover:text-emerald-800 font-display"
                      >
                        {evt.title}
                      </Link>

                      <p className="text-sm text-slate-600 line-clamp-2 max-w-3xl">{evt.description}</p>

                      <p className="text-xs text-slate-500 font-mono tabular-nums pt-0.5">
                        {formatKarachiDateTime(evt.startTime)} PKT → {formatKarachiDateTime(evt.endTime)} PKT
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <Link to={`/events/${evt.id}`}>
                        <Button variant="ghost" size="sm" leftIcon={<Eye className="h-3.5 w-3.5" />}>
                          Inspect
                        </Button>
                      </Link>
                      <Button
                        variant="primary"
                        size="sm"
                        leftIcon={<CheckCircle2 className="h-3.5 w-3.5" />}
                        onClick={() => openDecisionModal(evt, 'approved')}
                      >
                        Approve
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
                        onClick={() => openDecisionModal(evt, 'draft')}
                      >
                        Return
                      </Button>
                      <Button
                        variant="danger"
                        size="sm"
                        leftIcon={<Ban className="h-3.5 w-3.5" />}
                        onClick={() => openDecisionModal(evt, 'cancelled')}
                      >
                        Reject
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      <ReviewEventModal
        isOpen={Boolean(selectedEvent)}
        onClose={() => setSelectedEvent(null)}
        event={selectedEvent}
        decision={decision}
        isSubmitting={submitting}
        onConfirm={handleConfirmReview}
      />
    </div>
  );
}
