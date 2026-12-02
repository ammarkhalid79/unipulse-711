import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Award,
  CheckCircle2,
  Download,
  ExternalLink,
  MessageSquare,
  Send,
} from 'lucide-react';
import { collection, doc, onSnapshot } from 'firebase/firestore';
import { db, getReadableErrorMessage } from '../../../shared/firebase';
import { formatKarachiDateTime } from '../../../shared/utils';
import type { EventDocument, RegistrationDocument, UserDocument } from '../../../shared/types';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Spinner,
  useToast,
} from '../../../shared/ui';
import { useEventFeedbackAndCerts } from '../hooks/useEventFeedbackAndCerts';
import {
  claimOrIssueCertificate,
  downloadCertificatePdf,
  isEventEndedForFeedback,
  issueMissingCertificatesForEvent,
  submitOrUpdateFeedback,
} from '../services/certificateService';
import { OrganizerRatingSummary } from './OrganizerRatingSummary';
import { StarRatingInput } from './StarRatingInput';

interface EventFeedbackAndCertPanelProps {
  event: EventDocument;
  user: UserDocument;
  canManage: boolean;
  venueName?: string;
  societyName?: string;
}

export function EventFeedbackAndCertPanel({
  event,
  user,
  canManage,
  venueName,
  societyName,
}: EventFeedbackAndCertPanelProps) {
  const { success, error: toastError } = useToast();
  const {
    myFeedback,
    myCertificate,
    feedbackList,
    eventCertificates,
    ratingSummary,
    loading,
  } = useEventFeedbackAndCerts(event, user, canManage);

  const [myReg, setMyReg] = useState<RegistrationDocument | null>(null);
  const [checkedInRegs, setCheckedInRegs] = useState<RegistrationDocument[]>([]);

  const [rating, setRating] = useState<number>(5);
  const [comment, setComment] = useState('');
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [savingFeedback, setSavingFeedback] = useState(false);
  const [claimingCert, setClaimingCert] = useState(false);
  const [issuingBatch, setIssuingBatch] = useState(false);

  useEffect(() => {
    const unsub = onSnapshot(
      doc(db, 'events', event.id, 'registrations', user.uid),
      (snap) => {
        setMyReg(snap.exists() ? (snap.data() as RegistrationDocument) : null);
      },
      () => {
        setMyReg(null);
      }
    );
    return () => unsub();
  }, [event.id, user.uid]);

  useEffect(() => {
    if (!canManage) {
      setCheckedInRegs([]);
      return;
    }
    const unsub = onSnapshot(
      collection(db, 'events', event.id, 'registrations'),
      (snap) => {
        setCheckedInRegs(
          snap.docs
            .map((d) => d.data() as RegistrationDocument)
            .filter((r) => r.checkedIn === true)
        );
      },
      () => {
        setCheckedInRegs([]);
      }
    );
    return () => unsub();
  }, [event.id, canManage]);

  useEffect(() => {
    if (myFeedback) {
      setRating(myFeedback.rating);
      setComment(myFeedback.comment);
      setIsAnonymous(Boolean(myFeedback.isAnonymous));
    }
  }, [myFeedback]);

  const isEnded = isEventEndedForFeedback(event);
  const isCheckedIn = Boolean(myReg?.checkedIn);
  const issuedUids = new Set(eventCertificates.map((c) => c.uid));
  const pendingCertCount = checkedInRegs.filter((r) => !issuedUids.has(r.uid)).length;

  // Hide panel completely if user is neither checked in nor manager
  if (!isCheckedIn && !canManage) {
    return null;
  }

  const handleSubmitFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingFeedback(true);
    try {
      await submitOrUpdateFeedback(user, event, { rating, comment, isAnonymous });
      success(
        myFeedback ? 'Feedback updated' : 'Feedback submitted',
        'Thank you for sharing your review of this campus event.'
      );
    } catch (err) {
      toastError('Could not save feedback', getReadableErrorMessage(err));
    } finally {
      setSavingFeedback(false);
    }
  };

  const handleDownloadMyCertificate = async () => {
    if (!myReg) return;
    setClaimingCert(true);
    try {
      const cert =
        myCertificate ??
        (await claimOrIssueCertificate(user, {
          event,
          registration: myReg,
          venueName,
          societyName,
        }));
      await downloadCertificatePdf(cert);
      success(
        'PDF certificate downloaded',
        `Verification code: ${cert.verifyCode}`
      );
    } catch (err) {
      toastError('Certificate unavailable', getReadableErrorMessage(err));
    } finally {
      setClaimingCert(false);
    }
  };

  const handleBatchIssue = async () => {
    setIssuingBatch(true);
    try {
      const issued = await issueMissingCertificatesForEvent(user, {
        event,
        checkedInRegs,
        existingCerts: eventCertificates,
        venueName: venueName || event.venueId,
        societyName: societyName || event.societyId,
      });
      success(
        'Certificates issued',
        issued > 0
          ? `Issued ${issued} new certificate${issued === 1 ? '' : 's'} and notified attendees.`
          : 'All checked-in attendees already have certificates issued.'
      );
    } catch (err) {
      toastError('Batch issuance failed', getReadableErrorMessage(err));
    } finally {
      setIssuingBatch(false);
    }
  };

  return (
    <div className="space-y-6">
      {isCheckedIn && (
        <Card>
          <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Award className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                <span>Your Feedback & Participation Certificate</span>
              </CardTitle>
              <CardDescription>
                Verified attendance unlocked post-event rating and your QR-verifiable PDF certificate.
              </CardDescription>
            </div>
            <Link to="/certificates">
              <Button variant="outline" size="sm">
                All Certificates
              </Button>
            </Link>
          </CardHeader>

          <CardContent className="space-y-6">
            {loading ? (
              <Spinner label="Loading feedback and certificate status..." />
            ) : !isEnded && !myCertificate ? (
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3.5 text-xs text-slate-600">
                Feedback submission and self-service certificate downloads unlock once the event ends (
                <span className="font-mono font-semibold text-slate-800">
                  {formatKarachiDateTime(event.endTime)} PKT
                </span>
                ) or is marked completed by the organizer.
              </div>
            ) : (
              <>
                {/* Certificate Block */}
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                      <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" aria-hidden="true" />
                      <span>
                        {myCertificate
                          ? 'Official Participation Certificate Issued'
                          : 'Eligible for Participation Certificate'}
                      </span>
                    </p>
                    <p className="text-xs text-slate-600 font-mono">
                      {myCertificate
                        ? `Verification Code: ${myCertificate.verifyCode}`
                        : 'Click below to generate your unique verification code, QR badge, and PDF.'}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                    {myCertificate && (
                      <Link to={`/verify/${encodeURIComponent(myCertificate.verifyCode)}`}>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          leftIcon={<ExternalLink className="h-3.5 w-3.5" />}
                        >
                          Verify Page
                        </Button>
                      </Link>
                    )}
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      isLoading={claimingCert}
                      leftIcon={<Download className="h-4 w-4" />}
                      onClick={() => void handleDownloadMyCertificate()}
                    >
                      Download PDF Certificate
                    </Button>
                  </div>
                </div>

                {/* Feedback Form */}
                {isEnded && (
                  <form
                    onSubmit={(e) => void handleSubmitFeedback(e)}
                    className="space-y-4 pt-2 border-t border-slate-100"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                        <MessageSquare className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                        <span>{myFeedback ? 'Update Your Event Feedback' : 'Rate This Event'}</span>
                      </p>
                      {myFeedback && (
                        <span className="text-xs text-emerald-700 font-medium">
                          Submitted
                        </span>
                      )}
                    </div>

                    <StarRatingInput
                      value={rating}
                      onChange={setRating}
                      disabled={savingFeedback}
                    />

                    <div className="space-y-1.5">
                      <label
                        htmlFor="event-feedback-comment"
                        className="block text-sm font-medium text-slate-700"
                      >
                        Comments & Suggestions
                      </label>
                      <textarea
                        id="event-feedback-comment"
                        value={comment}
                        onChange={(e) => setComment(e.target.value)}
                        rows={3}
                        maxLength={1500}
                        required
                        placeholder="Share what went well or what organizers could improve next time..."
                        className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={isAnonymous}
                          onChange={(e) => setIsAnonymous(e.target.checked)}
                          className="h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-700"
                        />
                        <span>Hide my name from the organizer feedback list</span>
                      </label>

                      <Button
                        type="submit"
                        variant="primary"
                        size="sm"
                        isLoading={savingFeedback}
                        leftIcon={<Send className="h-3.5 w-3.5" />}
                      >
                        {myFeedback ? 'Update Feedback' : 'Submit Feedback'}
                      </Button>
                    </div>
                  </form>
                )}
              </>
            )}
          </CardContent>
        </Card>
      )}

      {canManage && (
        <Card>
          <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Award className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                <span>Organizer Feedback Summary & Certificate Issuance</span>
              </CardTitle>
              <CardDescription>
                {checkedInRegs.length} checked-in attendees · {eventCertificates.length} certificates issued
              </CardDescription>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {checkedInRegs.length > 0 && (
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  isLoading={issuingBatch}
                  disabled={pendingCertCount === 0}
                  leftIcon={<Award className="h-4 w-4" />}
                  onClick={() => void handleBatchIssue()}
                >
                  {pendingCertCount > 0
                    ? `Issue Certificates (${pendingCertCount})`
                    : 'All Certificates Issued'}
                </Button>
              )}
              <Link to="/certificates">
                <Button variant="outline" size="sm">
                  Open Console
                </Button>
              </Link>
            </div>
          </CardHeader>

          <CardContent>
            {loading ? (
              <Spinner label="Loading rating summary..." />
            ) : (
              <OrganizerRatingSummary
                eventTitle={event.title}
                feedbackList={feedbackList}
                summary={ratingSummary}
                checkedInCount={checkedInRegs.length}
              />
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
