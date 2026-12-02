import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Ban, CheckCircle2, ClipboardList, Clock, QrCode, Ticket, Users } from 'lucide-react';
import { getReadableErrorMessage } from '../../../shared/firebase';
import { formatKarachiDateTime } from '../../../shared/utils';
import type { EventDocument, UserDocument } from '../../../shared/types';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ConfirmDialog,
  Spinner,
  useToast,
} from '../../../shared/ui';
import { useEventRegistration } from '../hooks/useEventRegistration';
import {
  cancelRegistration,
  evaluateEventEligibility,
  registerForEvent,
} from '../services/registrationService';
import type { RegisterForEventInput } from '../types';
import { RegistrationModal } from './RegistrationModal';
import { PaymentStatusLabel, RegistrationStatusLabel } from './RegistrationStatusLabel';

interface EventRegistrationPanelProps {
  event: EventDocument;
  user: UserDocument;
  canManage: boolean;
}

export function EventRegistrationPanel({
  event,
  user,
  canManage,
}: EventRegistrationPanelProps) {
  const { success, error: toastError } = useToast();
  const { registration, waitlistPosition, loading, error } = useEventRegistration(
    event.id,
    user.uid
  );

  const [modalOpen, setModalOpen] = useState(false);
  const [cancelConfirmOpen, setCancelConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const eligibility = evaluateEventEligibility(user, event);
  const isFull = event.registeredCount >= event.capacity;
  const hasActiveReg =
    registration && (registration.status === 'confirmed' || registration.status === 'waitlisted');

  const handleRegister = async (input: RegisterForEventInput) => {
    setSubmitting(true);
    try {
      const result = await registerForEvent(user, event, input);
      success(
        result.status === 'confirmed' ? 'Registration confirmed' : 'Added to waitlist',
        result.status === 'confirmed'
          ? `Your seat is reserved. Ticket token: ${result.ticketToken}`
          : 'The event is at capacity. You will be promoted automatically if a spot opens.'
      );
      setModalOpen(false);
    } catch (err) {
      toastError('Registration failed', getReadableErrorMessage(err));
      throw err;
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancel = async () => {
    setSubmitting(true);
    try {
      const outcome = await cancelRegistration(user, event);
      success(
        'Registration cancelled',
        outcome.promotedUid
          ? 'Your seat was released and the next waitlisted student was promoted automatically.'
          : 'Your registration has been cancelled.'
      );
      setCancelConfirmOpen(false);
    } catch (err) {
      toastError('Cancellation blocked', getReadableErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Registration & Eligibility</CardTitle>
            <CardDescription>
              Capacity-controlled seats with automatic waitlist promotion
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          <div>
            <p className="text-xs text-slate-500">Eligible Departments</p>
            <p className="font-medium text-slate-900 mt-0.5">
              {event.eligibility.departments.length > 0
                ? event.eligibility.departments.join(', ')
                : 'All Departments'}
            </p>
          </div>

          <div>
            <p className="text-xs text-slate-500">Eligible Semesters</p>
            <p className="font-medium text-slate-900 mt-0.5 tabular-nums">
              {event.eligibility.semesters.length > 0
                ? event.eligibility.semesters.map((s) => `Sem ${s}`).join(', ')
                : 'All Semesters'}
            </p>
          </div>

          {event.customEligibilityNote && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1">
              <p className="text-xs font-semibold text-slate-800">Custom Requirement</p>
              <p className="text-xs text-slate-600">{event.customEligibilityNote}</p>
            </div>
          )}

          <div className="pt-2 border-t border-slate-100 space-y-1.5 text-xs">
            <div className="flex items-center justify-between gap-2 text-slate-600">
              <span>Format</span>
              <span className="font-medium text-slate-900">
                {event.registrationMode === 'team'
                  ? `Team (${event.minTeamSize ?? 2}–${event.maxTeamSize ?? 4})`
                  : event.registrationMode === 'individual'
                    ? 'Individual'
                    : `Individual or Team (${event.minTeamSize ?? 2}–${event.maxTeamSize ?? 4})`}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 text-slate-600">
              <span>Registration Closes</span>
              <span className="font-mono text-slate-900 tabular-nums">
                {formatKarachiDateTime(new Date(eligibility.registrationDeadlineMs))} PKT
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 text-slate-600">
              <span>Cancellation Cutoff</span>
              <span className="font-mono text-slate-900 tabular-nums">
                {formatKarachiDateTime(new Date(eligibility.cancellationDeadlineMs))} PKT
              </span>
            </div>
          </div>

          {/* Live User Registration Status */}
          <div className="pt-3 border-t border-slate-100 space-y-3">
            {loading ? (
              <Spinner label="Checking registration status..." className="text-xs" />
            ) : error ? (
              <p className="text-xs text-red-700">{error}</p>
            ) : hasActiveReg && registration ? (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <RegistrationStatusLabel
                    status={registration.status}
                    waitlistPosition={waitlistPosition}
                  />
                  <PaymentStatusLabel status={registration.paymentStatus} />
                </div>

                {registration.promotedAt && registration.status === 'confirmed' && (
                  <p className="text-xs font-medium text-emerald-700 flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Promoted automatically from the waitlist.</span>
                  </p>
                )}

                {registration.registrationType === 'team' && registration.teamName && (
                  <p className="text-xs text-slate-700 flex items-center gap-1.5">
                    <Users className="h-3.5 w-3.5 text-slate-500 shrink-0" aria-hidden="true" />
                    <span>
                      Team: <span className="font-semibold">{registration.teamName}</span> (
                      {1 + (registration.teamMembers?.length ?? 0)} members)
                    </span>
                  </p>
                )}

                <div className="flex items-center justify-between text-xs text-slate-600 pt-1">
                  <span className="inline-flex items-center gap-1">
                    <Ticket className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                    <span>Ticket</span>
                  </span>
                  <span className="font-mono font-semibold text-slate-900">
                    {registration.ticketToken}
                  </span>
                </div>

                <div className="pt-2 flex flex-col gap-2">
                  {registration.status === 'confirmed' && (
                    <Link to={`/events/${event.id}/ticket`}>
                      <Button
                        variant="primary"
                        size="sm"
                        className="w-full"
                        leftIcon={<QrCode className="h-3.5 w-3.5" />}
                      >
                        View QR Ticket
                      </Button>
                    </Link>
                  )}

                  <Link to="/registrations">
                    <Button variant="outline" size="sm" className="w-full">
                      View in My Events
                    </Button>
                  </Link>

                  {!registration.checkedIn && eligibility.cancellationAllowed ? (
                    <Button
                      variant="danger"
                      size="sm"
                      className="w-full"
                      leftIcon={<Ban className="h-3.5 w-3.5" />}
                      onClick={() => setCancelConfirmOpen(true)}
                    >
                      Cancel Registration
                    </Button>
                  ) : (
                    <p className="text-[11px] text-slate-500 flex items-center gap-1.5">
                      <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>
                        {registration.checkedIn
                          ? 'Checked-in registrations cannot be cancelled.'
                          : 'Cancellation deadline has passed.'}
                      </span>
                    </p>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                {!eligibility.eligible ? (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 space-y-1 text-xs text-amber-900">
                    <p className="font-semibold">Not Eligible for This Event</p>
                    {eligibility.reasons.map((r) => (
                      <p key={r}>{r}</p>
                    ))}
                  </div>
                ) : !eligibility.registrationOpen ? (
                  <p className="text-xs font-medium text-slate-600">
                    {eligibility.registrationClosedReason}
                  </p>
                ) : (
                  <>
                    <p className="text-xs font-semibold text-emerald-700">
                      Your academic profile meets eligibility requirements.
                    </p>
                    <Button
                      variant="primary"
                      size="sm"
                      className="w-full"
                      onClick={() => setModalOpen(true)}
                    >
                      {registration?.status === 'cancelled'
                        ? isFull
                          ? 'Re-join Waitlist'
                          : 'Register Again'
                        : isFull
                          ? 'Join Waitlist'
                          : 'Register Now'}
                    </Button>
                  </>
                )}
              </div>
            )}
          </div>

          {canManage && (
            <div className="pt-3 border-t border-slate-100">
              <Link to={`/events/${event.id}/registrations`}>
                <Button
                  variant="outline"
                  size="sm"
                  className="w-full"
                  leftIcon={<ClipboardList className="h-4 w-4" />}
                >
                  Manage Registrants & Export CSV
                </Button>
              </Link>
            </div>
          )}
        </CardContent>
      </Card>

      <RegistrationModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        event={event}
        user={user}
        isSubmitting={submitting}
        onSubmit={handleRegister}
      />

      <ConfirmDialog
        isOpen={cancelConfirmOpen}
        onClose={() => setCancelConfirmOpen(false)}
        onConfirm={() => void handleCancel()}
        title="Cancel Event Registration"
        description={
          registration?.status === 'confirmed'
            ? `Cancelling your confirmed registration for "${event.title}" will release your seat and automatically promote the oldest waitlisted participant if one is waiting.`
            : `Remove yourself from the waitlist for "${event.title}"?`
        }
        confirmLabel="Confirm Cancellation"
        variant="danger"
        isLoading={submitting}
      />
    </>
  );
}
