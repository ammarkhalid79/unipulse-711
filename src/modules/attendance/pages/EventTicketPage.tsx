import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import QRCode from 'qrcode';
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Copy,
  Download,
  MapPin,
  Printer,
  Ticket,
  Users,
} from 'lucide-react';
import { useAuth } from '../../../shared/auth';
import { getReadableErrorMessage } from '../../../shared/firebase';
import { formatKarachiDateTime } from '../../../shared/utils';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  ErrorBanner,
  PageLoader,
  useToast,
} from '../../../shared/ui';
import { useStudentTicket } from '../hooks/useStudentTicket';
import {
  downloadTicketPassPng,
  encodeTicketQrPayload,
} from '../services/attendanceService';

export function EventTicketPage() {
  const { eventId } = useParams<{ eventId: string }>();
  const { profile } = useAuth();
  const { success, error: toastError } = useToast();
  const navigate = useNavigate();
  const { bundle, loading, error } = useStudentTicket(eventId, profile?.uid);

  const qrCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [downloading, setDownloading] = useState(false);

  const confirmedTicketPayload =
    bundle?.registration?.status === 'confirmed'
      ? encodeTicketQrPayload(
          bundle.event.id,
          bundle.registration.uid,
          bundle.registration.ticketToken
        )
      : '';

  useEffect(() => {
    if (!confirmedTicketPayload || !qrCanvasRef.current) return;
    void QRCode.toCanvas(qrCanvasRef.current, confirmedTicketPayload, {
      width: 240,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
    });
  }, [confirmedTicketPayload]);

  if (!profile) return null;
  if (loading) return <PageLoader message="Loading your campus event pass..." />;
  if (error) return <ErrorBanner title="Could not load event ticket" message={error} />;

  if (!bundle) {
    return (
      <div className="space-y-4">
        <ErrorBanner
          title="Event not found"
          message="This event does not exist or is restricted."
        />
        <Link to="/registrations">
          <Button variant="outline" leftIcon={<ArrowLeft className="h-4 w-4" />}>
            Back to My Events
          </Button>
        </Link>
      </div>
    );
  }

  const { event, registration, venueName, venueLocation, societyName } = bundle;

  if (!registration || registration.status !== 'confirmed') {
    return (
      <div className="space-y-6 max-w-2xl">
        <Link
          to={`/events/${event.id}`}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to Event Details</span>
        </Link>

        <Card>
          <CardContent className="p-6">
            <EmptyState
              icon={<Ticket className="h-6 w-6" />}
              title={
                registration?.status === 'waitlisted'
                  ? 'QR Ticket Issued Upon Confirmation'
                  : registration?.status === 'cancelled'
                    ? 'Registration Cancelled'
                    : 'No Confirmed Registration Found'
              }
              description={
                registration?.status === 'waitlisted'
                  ? `You are currently on the waitlist for "${event.title}". Your QR entry pass will be generated automatically if a seat opens.`
                  : `QR entry tickets are generated only for confirmed registrations to "${event.title}".`
              }
              actionLabel="Go to Event Page"
              onAction={() => navigate(`/events/${event.id}`)}
            />
          </CardContent>
        </Card>
      </div>
    );
  }

  const handleCopyToken = async () => {
    try {
      await navigator.clipboard.writeText(registration.ticketToken);
      success('Token copied', `${registration.ticketToken} copied to clipboard.`);
    } catch {
      toastError('Copy failed', 'Select and copy the token text manually.');
    }
  };

  const handleDownloadPng = async () => {
    setDownloading(true);
    try {
      await downloadTicketPassPng({
        event,
        registration,
        venueName,
        societyName,
      });
      success('Ticket pass downloaded', 'Saved PNG entry pass with QR code.');
    } catch (err) {
      toastError('Download failed', getReadableErrorMessage(err));
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex flex-wrap items-center justify-between gap-4 print:hidden">
        <div className="flex items-center gap-4">
          <Link
            to="/registrations"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Back to My Events</span>
          </Link>
          <span className="text-slate-300" aria-hidden="true">|</span>
          <Link
            to={`/events/${event.id}`}
            className="text-sm font-medium text-emerald-700 hover:underline"
          >
            Event Details
          </Link>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            variant="outline"
            size="sm"
            leftIcon={<Printer className="h-4 w-4" />}
            onClick={() => window.print()}
          >
            Print Pass
          </Button>
          <Button
            variant="primary"
            size="sm"
            isLoading={downloading}
            leftIcon={<Download className="h-4 w-4" />}
            onClick={() => void handleDownloadPng()}
          >
            Download Ticket (PNG)
          </Button>
        </div>
      </div>

      {/* Institutional Entry Pass */}
      <Card className="overflow-hidden">
        <div className="bg-emerald-950 px-6 py-5 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-emerald-300">
              {societyName} · Campus Entry Pass
            </p>
            <h1 className="mt-1 text-xl sm:text-2xl font-bold font-display [text-wrap:balance]">
              {event.title}
            </h1>
          </div>

          <div className="shrink-0 text-left sm:text-right">
            <p className="text-xs text-emerald-200">Check-In Status</p>
            {registration.checkedIn ? (
              <p className="mt-0.5 inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-300">
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Checked In</span>
              </p>
            ) : (
              <p className="mt-0.5 text-sm font-semibold text-white">Ready for Entry</p>
            )}
          </div>
        </div>

        <CardContent className="p-6 sm:p-8">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-8 items-center">
            {/* Attendee & Event Metadata */}
            <div className="md:col-span-7 space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                <div>
                  <p className="text-xs text-slate-500">Attendee</p>
                  <p className="font-semibold text-slate-900 mt-0.5">
                    {registration.attendeeName ?? profile.name}
                  </p>
                  <p className="text-xs text-slate-500">
                    {registration.attendeeEmail ?? profile.email}
                  </p>
                </div>

                <div>
                  <p className="text-xs text-slate-500">Academic Unit</p>
                  <p className="font-semibold text-slate-900 mt-0.5">
                    {registration.attendeeDepartment ?? profile.department}
                  </p>
                  <p className="text-xs text-slate-500 tabular-nums">
                    {(registration.attendeeSemester ?? profile.semester) > 0
                      ? `Semester ${registration.attendeeSemester ?? profile.semester}`
                      : 'Faculty / Administration'}
                  </p>
                </div>
              </div>

              <div className="pt-4 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                <div>
                  <p className="text-xs text-slate-500 flex items-center gap-1.5">
                    <Calendar className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                    <span>Schedule (PKT)</span>
                  </p>
                  <p className="font-mono text-xs font-semibold text-slate-900 mt-1 tabular-nums">
                    {formatKarachiDateTime(event.startTime)} PKT
                  </p>
                  <p className="font-mono text-xs text-slate-500 tabular-nums">
                    to {formatKarachiDateTime(event.endTime)} PKT
                  </p>
                </div>

                <div>
                  <p className="text-xs text-slate-500 flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                    <span>Venue</span>
                  </p>
                  <p className="font-semibold text-slate-900 mt-1">{venueName}</p>
                  {venueLocation && <p className="text-xs text-slate-500">{venueLocation}</p>}
                </div>
              </div>

              <div className="pt-4 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                <div>
                  <p className="text-xs text-slate-500 flex items-center gap-1.5">
                    <Users className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                    <span>Entry Type</span>
                  </p>
                  <p className="font-semibold text-slate-900 mt-0.5">
                    {registration.registrationType === 'team'
                      ? `Team: ${registration.teamName ?? 'Team'} (${
                          1 + (registration.teamMembers?.length ?? 0)
                        } members)`
                      : 'Individual Pass'}
                  </p>
                </div>

                <div>
                  <p className="text-xs text-slate-500">Fee & Verification</p>
                  <p className="font-semibold text-slate-900 mt-0.5 capitalize">
                    {registration.paymentStatus} · Confirmed
                  </p>
                  {registration.checkedIn && registration.checkedInAt && (
                    <p className="text-xs text-emerald-700 font-mono tabular-nums mt-0.5">
                      Scanned {formatKarachiDateTime(registration.checkedInAt)} PKT
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* QR Code Block */}
            <div className="md:col-span-5 flex flex-col items-center justify-center md:border-l md:border-dashed md:border-slate-200 md:pl-8 space-y-3">
              <div className="rounded-xl border border-slate-200 bg-white p-3">
                <canvas
                  ref={qrCanvasRef}
                  aria-label={`QR ticket for ${event.title}`}
                  className="block"
                />
              </div>

              <div className="text-center space-y-1">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Unique Ticket Token
                </p>
                <p className="font-mono text-xs font-bold text-slate-900 break-all">
                  {registration.ticketToken}
                </p>
              </div>

              <Button
                type="button"
                variant="outline"
                size="sm"
                leftIcon={<Copy className="h-3.5 w-3.5" />}
                onClick={() => void handleCopyToken()}
                className="print:hidden"
              >
                Copy Token
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card className="print:hidden">
        <CardHeader>
          <div>
            <CardTitle>Gate Check-In Instructions</CardTitle>
            <CardDescription>
              Keep this QR pass ready at the venue entrance for instant volunteer verification.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="text-xs text-slate-600 space-y-1.5">
          <p>
            1. Download the PNG pass above before arriving at the venue in case campus Wi-Fi signal
            is weak at the entrance.
          </p>
          <p>
            2. Each ticket token is single-use: once scanned at check-in, duplicate scans are
            automatically rejected by the portal.
          </p>
          <p>
            3. Check-in unlocks post-event feedback submission and official participation
            certificates.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
