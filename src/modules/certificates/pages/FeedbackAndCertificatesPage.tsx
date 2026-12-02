import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Award,
  Calendar,
  CheckCircle2,
  Download,
  ExternalLink,
  MapPin,
  MessageSquare,
  Send,
  ShieldCheck,
} from 'lucide-react';
import { collection, doc, getDoc, onSnapshot } from 'firebase/firestore';
import { useAuth } from '../../../shared/auth';
import { db, getReadableErrorMessage } from '../../../shared/firebase';
import { formatKarachiDateTime } from '../../../shared/utils';
import type {
  EventDocument,
  RegistrationDocument,
  SocietyDocument,
  VenueDocument,
} from '../../../shared/types';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  ErrorBanner,
  Modal,
  PageLoader,
  Select,
  Spinner,
  useToast,
} from '../../../shared/ui';
import { OrganizerRatingSummary } from '../components/OrganizerRatingSummary';
import { StarRatingDisplay, StarRatingInput } from '../components/StarRatingInput';
import { useEventFeedbackAndCerts } from '../hooks/useEventFeedbackAndCerts';
import { useMyCertificates } from '../hooks/useMyCertificates';
import {
  claimOrIssueCertificate,
  downloadCertificatePdf,
  issueMissingCertificatesForEvent,
  listManagedFeedbackEvents,
  submitOrUpdateFeedback,
} from '../services/certificateService';
import type { AttendedEventItem } from '../types';

type WorkspaceTab = 'my_records' | 'organizer_console';

export function FeedbackAndCertificatesPage() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const { success, error: toastError } = useToast();

  const isManager =
    profile?.role === 'organizer' || profile?.role === 'advisor' || profile?.role === 'admin';

  const [activeTab, setActiveTab] = useState<WorkspaceTab>('my_records');
  const { items, loading, error, reload } = useMyCertificates(profile?.uid);

  // Student feedback modal state
  const [feedbackTarget, setFeedbackTarget] = useState<AttendedEventItem | null>(null);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [submittingFeedback, setSubmittingFeedback] = useState(false);
  const [downloadingEventId, setDownloadingEventId] = useState<string | null>(null);

  // Organizer console state
  const [managedEvents, setManagedEvents] = useState<EventDocument[]>([]);
  const [loadingManaged, setLoadingManaged] = useState(false);
  const [selectedEventId, setSelectedEventId] = useState('');
  const [selectedVenueName, setSelectedVenueName] = useState('');
  const [selectedSocietyName, setSelectedSocietyName] = useState('');
  const [checkedInRegs, setCheckedInRegs] = useState<RegistrationDocument[]>([]);
  const [issuingUid, setIssuingUid] = useState<string | null>(null);
  const [batchIssuing, setBatchIssuing] = useState(false);

  const selectedEvent = useMemo(
    () => managedEvents.find((e) => e.id === selectedEventId) ?? null,
    [managedEvents, selectedEventId]
  );

  const {
    feedbackList,
    eventCertificates,
    ratingSummary,
    loading: loadingEventInsights,
  } = useEventFeedbackAndCerts(selectedEvent, profile, Boolean(isManager && selectedEvent));

  useEffect(() => {
    if (!profile || !isManager) return;
    let active = true;
    setLoadingManaged(true);
    void listManagedFeedbackEvents(profile)
      .then((list) => {
        if (!active) return;
        setManagedEvents(list);
        if (list.length > 0 && !selectedEventId) {
          setSelectedEventId(list[0].id);
        }
      })
      .catch(() => {
        // Handled cleanly via empty list
      })
      .finally(() => {
        if (active) setLoadingManaged(false);
      });
    return () => {
      active = false;
    };
  }, [profile, isManager, selectedEventId]);

  useEffect(() => {
    if (!selectedEvent) {
      setCheckedInRegs([]);
      setSelectedVenueName('');
      setSelectedSocietyName('');
      return;
    }

    let active = true;
    void Promise.all([
      getDoc(doc(db, 'venues', selectedEvent.venueId)).catch(() => null),
      getDoc(doc(db, 'societies', selectedEvent.societyId)).catch(() => null),
    ]).then(([vSnap, sSnap]) => {
      if (!active) return;
      setSelectedVenueName(
        vSnap && vSnap.exists()
          ? (vSnap.data() as VenueDocument).name || selectedEvent.venueId
          : selectedEvent.venueId
      );
      setSelectedSocietyName(
        sSnap && sSnap.exists()
          ? (sSnap.data() as SocietyDocument).name || selectedEvent.societyId
          : selectedEvent.societyId
      );
    });

    const unsub = onSnapshot(
      collection(db, 'events', selectedEvent.id, 'registrations'),
      (snap) => {
        setCheckedInRegs(
          snap.docs
            .map((d) => d.data() as RegistrationDocument)
            .filter((r) => r.checkedIn === true)
            .sort((a, b) => (a.attendeeName ?? '').localeCompare(b.attendeeName ?? ''))
        );
      },
      () => {
        setCheckedInRegs([]);
      }
    );

    return () => {
      active = false;
      unsub();
    };
  }, [selectedEvent]);

  const counts = useMemo(() => {
    const attended = items.length;
    const feedbackCount = items.filter((i) => Boolean(i.feedback)).length;
    const certCount = items.filter((i) => Boolean(i.certificate)).length;
    const pendingFeedback = items.filter((i) => i.isEventEnded && !i.feedback).length;
    return { attended, feedbackCount, certCount, pendingFeedback };
  }, [items]);

  const certByUid = useMemo(() => {
    const map = new Map<string, (typeof eventCertificates)[number]>();
    for (const c of eventCertificates) {
      map.set(c.uid, c);
    }
    return map;
  }, [eventCertificates]);

  if (!profile) return null;
  if (loading && items.length === 0) {
    return <PageLoader message="Loading your attended events and certificates..." />;
  }

  const openFeedbackModal = (item: AttendedEventItem) => {
    setFeedbackTarget(item);
    setRating(item.feedback?.rating ?? 5);
    setComment(item.feedback?.comment ?? '');
    setIsAnonymous(Boolean(item.feedback?.isAnonymous));
  };

  const handleSaveFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!feedbackTarget) return;
    setSubmittingFeedback(true);
    try {
      await submitOrUpdateFeedback(profile, feedbackTarget.event, {
        rating,
        comment,
        isAnonymous,
      });
      success(
        feedbackTarget.feedback ? 'Feedback updated' : 'Feedback submitted',
        `Saved review for "${feedbackTarget.event.title}".`
      );
      setFeedbackTarget(null);
      await reload();
    } catch (err) {
      toastError('Could not submit feedback', getReadableErrorMessage(err));
    } finally {
      setSubmittingFeedback(false);
    }
  };

  const handleDownloadStudentCert = async (item: AttendedEventItem) => {
    setDownloadingEventId(item.eventId);
    try {
      const cert =
        item.certificate ??
        (await claimOrIssueCertificate(profile, {
          event: item.event,
          registration: item.registration,
          venueName: item.venueName,
          societyName: item.societyName,
        }));
      await downloadCertificatePdf(cert);
      success('Certificate PDF downloaded', `Verification code: ${cert.verifyCode}`);
      if (!item.certificate) {
        await reload();
      }
    } catch (err) {
      toastError('Certificate unavailable', getReadableErrorMessage(err));
    } finally {
      setDownloadingEventId(null);
    }
  };

  const handleIssueSingleForAttendee = async (reg: RegistrationDocument) => {
    if (!selectedEvent) return;
    setIssuingUid(reg.uid);
    try {
      const cert = await claimOrIssueCertificate(profile, {
        event: selectedEvent,
        registration: reg,
        venueName: selectedVenueName,
        societyName: selectedSocietyName,
        notifyRecipient: true,
      });
      success(
        'Certificate issued',
        `Issued to ${reg.attendeeName ?? reg.uid} (${cert.verifyCode}).`
      );
    } catch (err) {
      toastError('Could not issue certificate', getReadableErrorMessage(err));
    } finally {
      setIssuingUid(null);
    }
  };

  const handleIssueAllMissing = async () => {
    if (!selectedEvent) return;
    setBatchIssuing(true);
    try {
      const count = await issueMissingCertificatesForEvent(profile, {
        event: selectedEvent,
        checkedInRegs,
        existingCerts: eventCertificates,
        venueName: selectedVenueName,
        societyName: selectedSocietyName,
      });
      success(
        'Batch issuance complete',
        count > 0
          ? `Issued ${count} certificate${count === 1 ? '' : 's'} and notified attendees.`
          : 'All checked-in attendees already have certificates.'
      );
    } catch (err) {
      toastError('Batch issuance failed', getReadableErrorMessage(err));
    } finally {
      setBatchIssuing(false);
    }
  };

  const pendingBatchCount = checkedInRegs.filter((r) => !certByUid.has(r.uid)).length;

  return (
    <div className="space-y-6">
      {/* 4-Column Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-5">
            <p className="text-xs font-medium text-slate-500">Verified Attendances</p>
            <p className="mt-1.5 text-2xl font-bold text-slate-900 font-display tabular-nums">
              {counts.attended}
            </p>
            <p className="mt-1 text-xs text-slate-500">Checked-in campus events</p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <p className="text-xs font-medium text-slate-500">Feedback Submitted</p>
            <p className="mt-1.5 text-2xl font-bold text-slate-900 font-display tabular-nums">
              {counts.feedbackCount}
            </p>
            <p className="mt-1 text-xs text-slate-500">Ratings shared with societies</p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <p className="text-xs font-medium text-slate-500">Certificates Issued</p>
            <p className="mt-1.5 text-2xl font-bold text-emerald-700 font-display tabular-nums">
              {counts.certCount}
            </p>
            <p className="mt-1 text-xs text-slate-500">QR-verifiable PDF credentials</p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <p className="text-xs font-medium text-slate-500">Pending Reviews</p>
            <p className="mt-1.5 text-2xl font-bold text-amber-700 font-display tabular-nums">
              {counts.pendingFeedback}
            </p>
            <p className="mt-1 text-xs text-slate-500">Ended events awaiting feedback</p>
          </CardContent>
        </Card>
      </div>

      {/* Workspace Mode Switcher + Public Verification Link */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        {isManager ? (
          <div
            className="inline-flex rounded-lg border border-slate-200 bg-white p-1"
            role="tablist"
            aria-label="Feedback and certificate views"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'my_records'}
              onClick={() => setActiveTab('my_records')}
              className={`min-h-[36px] rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'my_records'
                  ? 'bg-emerald-700 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              My Certificates & Feedback
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'organizer_console'}
              onClick={() => setActiveTab('organizer_console')}
              className={`min-h-[36px] rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'organizer_console'
                  ? 'bg-emerald-700 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Organizer Ratings & Issuance
            </button>
          </div>
        ) : (
          <div />
        )}

        <Link to="/verify">
          <Button
            variant="outline"
            size="sm"
            leftIcon={<ShieldCheck className="h-4 w-4 text-emerald-700" />}
          >
            Public Certificate Verifier
          </Button>
        </Link>
      </div>

      {activeTab === 'my_records' && (
        <Card>
          <CardHeader>
            <div>
              <CardTitle className="flex items-center gap-2">
                <Award className="h-5 w-5 text-emerald-700" aria-hidden="true" />
                <span>Attended Events, Feedback & PDF Certificates</span>
              </CardTitle>
              <CardDescription>
                Rate events you checked into after completion and download official QR-verifiable PDF certificates.
              </CardDescription>
            </div>
          </CardHeader>

          <CardContent className="space-y-4">
            {error && <ErrorBanner title="Could not load attended events" message={error} />}

            {items.length === 0 ? (
              <EmptyState
                icon={<Award className="h-6 w-6" />}
                title="No verified event attendances yet"
                description="Once a volunteer checks in your QR ticket at an event entrance, that event unlocks here for feedback and certificate downloads."
                actionLabel="View My Events"
                onAction={() => navigate('/registrations')}
              />
            ) : (
              <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white overflow-hidden">
                {items.map((item) => (
                  <div
                    key={item.eventId}
                    className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-slate-50/50 transition-colors"
                  >
                    <div className="space-y-2 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Checked In
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{item.societyName}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {item.isEventEnded ? 'Completed / Ended' : 'Event In Progress / Upcoming'}
                        </span>
                      </div>

                      <Link
                        to={`/events/${item.eventId}`}
                        className="block text-base font-semibold text-slate-900 hover:text-emerald-800 truncate"
                      >
                        {item.event.title}
                      </Link>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                        <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                          <Calendar className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                          {formatKarachiDateTime(item.event.startTime)} PKT
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                          {item.venueName}
                        </span>
                      </div>

                      {item.feedback && (
                        <div className="pt-1 flex flex-wrap items-center gap-2 text-xs text-slate-700">
                          <StarRatingDisplay rating={item.feedback.rating} />
                          <span className="truncate max-w-md text-slate-600">
                            “{item.feedback.comment}”
                          </span>
                        </div>
                      )}

                      {item.certificate && (
                        <p className="text-xs font-mono text-emerald-800 pt-0.5">
                          Certificate Code: {item.certificate.verifyCode}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={!item.isEventEnded}
                        leftIcon={<MessageSquare className="h-3.5 w-3.5" />}
                        onClick={() => openFeedbackModal(item)}
                      >
                        {item.feedback ? 'Edit Feedback' : 'Submit Feedback'}
                      </Button>

                      {(item.isEventEnded || item.certificate) && (
                        <Button
                          type="button"
                          variant="primary"
                          size="sm"
                          isLoading={downloadingEventId === item.eventId}
                          leftIcon={<Download className="h-3.5 w-3.5" />}
                          onClick={() => void handleDownloadStudentCert(item)}
                        >
                          Download PDF
                        </Button>
                      )}

                      {item.certificate && (
                        <Link to={`/verify/${encodeURIComponent(item.certificate.verifyCode)}`}>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            leftIcon={<ExternalLink className="h-3.5 w-3.5" />}
                          >
                            Verify
                          </Button>
                        </Link>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {activeTab === 'organizer_console' && isManager && (
        <div className="space-y-6">
          <Card>
            <CardHeader className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <CardTitle>Organizer Rating Summary & Certificate Issuance</CardTitle>
                <CardDescription>
                  Inspect participant ratings, export feedback CSV reports, and issue QR-verified PDF certificates.
                </CardDescription>
              </div>

              {managedEvents.length > 0 && (
                <div className="w-full md:w-80">
                  <Select
                    aria-label="Select managed event"
                    value={selectedEventId}
                    onChange={(e) => setSelectedEventId(e.target.value)}
                    options={managedEvents.map((ev) => ({
                      value: ev.id,
                      label: `${ev.title} (${ev.status})`,
                    }))}
                  />
                </div>
              )}
            </CardHeader>

            <CardContent className="space-y-6">
              {loadingManaged ? (
                <Spinner label="Loading managed events..." />
              ) : !selectedEvent ? (
                <EmptyState
                  icon={<Award className="h-6 w-6" />}
                  title="No published or completed events found"
                  description="Once you host or manage published, ongoing, or completed events, their rating summaries and certificate rosters appear here."
                />
              ) : loadingEventInsights ? (
                <Spinner label="Loading feedback and certificates..." />
              ) : (
                <>
                  <OrganizerRatingSummary
                    eventTitle={selectedEvent.title}
                    feedbackList={feedbackList}
                    summary={ratingSummary}
                    checkedInCount={checkedInRegs.length}
                  />

                  <div className="pt-6 border-t border-slate-200 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <h3 className="text-sm font-semibold text-slate-900">
                          Checked-In Attendees & Certificate Status ({checkedInRegs.length})
                        </h3>
                        <p className="text-xs text-slate-500">
                          {eventCertificates.length} issued · {pendingBatchCount} pending
                        </p>
                      </div>

                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        isLoading={batchIssuing}
                        disabled={pendingBatchCount === 0}
                        leftIcon={<Award className="h-4 w-4" />}
                        onClick={() => void handleIssueAllMissing()}
                      >
                        {pendingBatchCount > 0
                          ? `Issue All Missing (${pendingBatchCount})`
                          : 'All Checked-In Issued'}
                      </Button>
                    </div>

                    {checkedInRegs.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-slate-200 px-5 py-6 text-center text-xs text-slate-500">
                        No attendees have checked in for this event yet.
                      </div>
                    ) : (
                      <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
                        {checkedInRegs.map((reg) => {
                          const cert = certByUid.get(reg.uid);
                          return (
                            <div
                              key={reg.uid}
                              className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                            >
                              <div className="min-w-0">
                                <p className="text-sm font-semibold text-slate-900 truncate">
                                  {reg.attendeeName ?? reg.uid}
                                </p>
                                <p className="text-xs text-slate-500 truncate">
                                  {reg.attendeeDepartment ?? 'Campus'} · Checked in{' '}
                                  {reg.checkedInAt
                                    ? `${formatKarachiDateTime(reg.checkedInAt)} PKT`
                                    : ''}
                                </p>
                                {cert && (
                                  <p className="text-xs font-mono text-emerald-700 mt-0.5">
                                    Code: {cert.verifyCode}
                                  </p>
                                )}
                              </div>

                              <div className="flex flex-wrap items-center gap-2 shrink-0">
                                {cert ? (
                                  <>
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="sm"
                                      leftIcon={<Download className="h-3.5 w-3.5" />}
                                      onClick={() => void downloadCertificatePdf(cert)}
                                    >
                                      PDF
                                    </Button>
                                    <Link to={`/verify/${encodeURIComponent(cert.verifyCode)}`}>
                                      <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        leftIcon={<ExternalLink className="h-3.5 w-3.5" />}
                                      >
                                        Verify
                                      </Button>
                                    </Link>
                                  </>
                                ) : (
                                  <Button
                                    type="button"
                                    variant="primary"
                                    size="sm"
                                    isLoading={issuingUid === reg.uid}
                                    leftIcon={<Award className="h-3.5 w-3.5" />}
                                    onClick={() => void handleIssueSingleForAttendee(reg)}
                                  >
                                    Issue Certificate
                                  </Button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* Feedback Modal */}
      <Modal
        isOpen={Boolean(feedbackTarget)}
        onClose={() => setFeedbackTarget(null)}
        title={
          feedbackTarget?.feedback
            ? `Edit Feedback — ${feedbackTarget.event.title}`
            : `Rate Event — ${feedbackTarget?.event.title ?? ''}`
        }
        description="Your rating helps societies improve campus programming."
      >
        <form onSubmit={(e) => void handleSaveFeedback(e)} className="space-y-4">
          <div className="space-y-1.5">
            <p className="text-sm font-medium text-slate-700">Overall Experience</p>
            <StarRatingInput
              value={rating}
              onChange={setRating}
              disabled={submittingFeedback}
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="modal-feedback-comment"
              className="block text-sm font-medium text-slate-700"
            >
              Written Feedback
            </label>
            <textarea
              id="modal-feedback-comment"
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              rows={4}
              maxLength={1500}
              required
              placeholder="Share highlights, speaker quality, organization, or suggestions..."
              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
            />
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
            <input
              type="checkbox"
              checked={isAnonymous}
              onChange={(e) => setIsAnonymous(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-700"
            />
            <span>Submit anonymously to the organizer</span>
          </label>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={submittingFeedback}
              onClick={() => setFeedbackTarget(null)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              isLoading={submittingFeedback}
              leftIcon={<Send className="h-3.5 w-3.5" />}
            >
              {feedbackTarget?.feedback ? 'Save Changes' : 'Submit Feedback'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
