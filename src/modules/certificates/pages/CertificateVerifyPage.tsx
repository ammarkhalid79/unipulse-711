import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import QRCode from 'qrcode';
import {
  AlertTriangle,
  ArrowLeft,
  Award,
  CheckCircle2,
  Copy,
  Download,
  Search,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../../../shared/auth';
import { getReadableErrorMessage } from '../../../shared/firebase';
import { formatKarachiDateTime } from '../../../shared/utils';
import type { CertificateDocument } from '../../../shared/types';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Spinner,
  useToast,
} from '../../../shared/ui';
import {
  downloadCertificatePdf,
  getPublicVerificationUrl,
  verifyCertificateByCode,
} from '../services/certificateService';

export function CertificateVerifyPage() {
  const { verifyCode: routeCode } = useParams<{ verifyCode?: string }>();
  const { firebaseUser } = useAuth();
  const navigate = useNavigate();
  const { success, error: toastError } = useToast();

  const [codeInput, setCodeInput] = useState(routeCode ?? '');
  const [loading, setLoading] = useState(false);
  const [searchedCode, setSearchedCode] = useState('');
  const [certificate, setCertificate] = useState<CertificateDocument | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);

  const qrCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const runVerification = async (rawCode: string) => {
    const clean = rawCode.trim();
    if (!clean) {
      setCertificate(null);
      setSearchedCode('');
      setLookupError('Enter a certificate verification code to inspect authenticity.');
      return;
    }

    setLoading(true);
    setLookupError(null);
    setSearchedCode(clean);

    try {
      const found = await verifyCertificateByCode(clean);
      setCertificate(found);
    } catch (err) {
      setCertificate(null);
      setLookupError(getReadableErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (routeCode) {
      setCodeInput(routeCode);
      void runVerification(routeCode);
    } else {
      setCertificate(null);
      setSearchedCode('');
      setLookupError(null);
    }
  }, [routeCode]);

  useEffect(() => {
    if (!certificate || certificate.revoked || !qrCanvasRef.current) return;
    const url = getPublicVerificationUrl(certificate.verifyCode);
    void QRCode.toCanvas(qrCanvasRef.current, url, {
      width: 176,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
    });
  }, [certificate]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = codeInput.trim();
    if (!clean) {
      setLookupError('Enter a verification code first.');
      return;
    }
    navigate(`/verify/${encodeURIComponent(clean)}`);
  };

  const handleCopyCode = async () => {
    if (!certificate) return;
    try {
      await navigator.clipboard.writeText(certificate.verifyCode);
      success('Code copied', `${certificate.verifyCode} copied to clipboard.`);
    } catch {
      toastError('Copy failed', 'Copy the code manually from the card.');
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Public Institutional Header */}
      <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5 min-w-0">
          <ShieldCheck className="h-5 w-5 text-emerald-700 shrink-0" aria-hidden="true" />
          <span className="text-base sm:text-lg font-bold text-slate-900 font-display truncate">
            UniPulse Certificate Verification
          </span>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {firebaseUser ? (
            <Link to="/certificates">
              <Button variant="outline" size="sm" leftIcon={<ArrowLeft className="h-4 w-4" />}>
                Back to Portal
              </Button>
            </Link>
          ) : (
            <Link to="/login">
              <Button variant="primary" size="sm">
                Sign In to Portal
              </Button>
            </Link>
          )}
        </div>
      </header>

      <main className="flex-1 px-4 py-8 sm:py-12 max-w-3xl w-full mx-auto space-y-6">
        <Card>
          <CardHeader>
            <div>
              <CardTitle className="flex items-center gap-2">
                <Award className="h-5 w-5 text-emerald-700" aria-hidden="true" />
                <span>Verify Campus Participation Credential</span>
              </CardTitle>
              <CardDescription>
                Enter the unique verification code printed on a UniPulse PDF certificate or scan its QR badge to confirm authenticity.
              </CardDescription>
            </div>
          </CardHeader>

          <CardContent>
            <form
              onSubmit={handleSubmit}
              className="flex flex-col sm:flex-row items-stretch sm:items-end gap-3"
            >
              <div className="flex-1">
                <Input
                  label="Verification Code"
                  value={codeInput}
                  onChange={(e) => setCodeInput(e.target.value)}
                  placeholder="e.g., CERT-ABC12-XYZ99-1A2B3C4D5E"
                  autoComplete="off"
                />
              </div>
              <Button
                type="submit"
                variant="primary"
                isLoading={loading}
                leftIcon={<Search className="h-4 w-4" />}
              >
                Verify Credential
              </Button>
            </form>
          </CardContent>
        </Card>

        {loading && (
          <Card>
            <CardContent className="p-8 flex justify-center">
              <Spinner label="Checking official certificate registry..." />
            </CardContent>
          </Card>
        )}

        {!loading && lookupError && (
          <div
            role="alert"
            className="rounded-xl border border-amber-300 bg-amber-50 p-5 flex items-start gap-3 text-amber-950"
          >
            <AlertTriangle className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="text-sm space-y-1">
              <p className="font-semibold">Invalid Verification Input</p>
              <p className="text-xs text-amber-900">{lookupError}</p>
            </div>
          </div>
        )}

        {!loading && !lookupError && searchedCode && !certificate && (
          <Card className="border-red-200">
            <CardContent className="p-6 flex items-start gap-3.5">
              <XCircle className="h-6 w-6 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-1">
                <h2 className="text-base font-semibold text-slate-900">
                  Certificate Record Not Found
                </h2>
                <p className="text-sm text-slate-600">
                  No issued participation certificate matches code{' '}
                  <span className="font-mono font-semibold text-slate-900">{searchedCode}</span>.
                  Double-check the characters or contact the issuing campus society.
                </p>
              </div>
            </CardContent>
          </Card>
        )}

        {!loading && certificate && certificate.revoked && (
          <Card className="border-red-300 bg-red-50/50">
            <CardContent className="p-6 flex items-start gap-3.5">
              <XCircle className="h-6 w-6 text-red-700 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-1">
                <h2 className="text-base font-semibold text-red-950">
                  Certificate Revoked
                </h2>
                <p className="text-sm text-red-900">
                  Credential <span className="font-mono font-semibold">{certificate.verifyCode}</span>{' '}
                  was revoked by an administrator and is no longer valid.
                </p>
              </div>
            </CardContent>
          </Card>
        )}

        {!loading && certificate && !certificate.revoked && (
          <Card className="overflow-hidden border-emerald-200">
            <div className="bg-emerald-950 px-6 py-5 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <CheckCircle2 className="h-7 w-7 text-emerald-300 shrink-0" aria-hidden="true" />
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-emerald-300">
                    Verified Authentic Credential
                  </p>
                  <h2 className="text-lg sm:text-xl font-bold font-display">
                    Official Certificate of Participation
                  </h2>
                </div>
              </div>

              <span className="font-mono text-xs text-emerald-200">
                {certificate.verifyCode}
              </span>
            </div>

            <CardContent className="p-6 sm:p-8">
              <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
                <div className="md:col-span-8 space-y-4 text-sm">
                  <div>
                    <p className="text-xs text-slate-500">Awarded To</p>
                    <p className="mt-0.5 text-xl font-bold text-slate-900 font-display">
                      {certificate.recipientName || 'Verified Campus Participant'}
                    </p>
                    {certificate.recipientDepartment && (
                      <p className="text-xs text-slate-600 mt-0.5">
                        Department of {certificate.recipientDepartment}
                      </p>
                    )}
                  </div>

                  <div className="pt-3 border-t border-slate-100">
                    <p className="text-xs text-slate-500">Campus Event</p>
                    <p className="mt-0.5 font-semibold text-slate-900">
                      {certificate.eventTitle || certificate.eventId}
                    </p>
                    {certificate.societyName && (
                      <p className="text-xs text-slate-600 mt-0.5">
                        Hosted by {certificate.societyName}
                      </p>
                    )}
                  </div>

                  <div className="pt-3 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {certificate.eventDateLabel && (
                      <div>
                        <p className="text-xs text-slate-500">Event Date</p>
                        <p className="font-medium text-slate-900 mt-0.5">
                          {certificate.eventDateLabel}
                        </p>
                      </div>
                    )}
                    {certificate.venueName && (
                      <div>
                        <p className="text-xs text-slate-500">Venue</p>
                        <p className="font-medium text-slate-900 mt-0.5">
                          {certificate.venueName}
                        </p>
                      </div>
                    )}
                    <div>
                      <p className="text-xs text-slate-500">Issued Timestamp</p>
                      <p className="font-mono text-xs font-semibold text-slate-900 mt-0.5 tabular-nums">
                        {formatKarachiDateTime(certificate.issuedAt)} PKT
                      </p>
                    </div>
                  </div>

                  <div className="pt-3 flex flex-wrap items-center gap-2.5">
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      leftIcon={<Download className="h-4 w-4" />}
                      onClick={() => void downloadCertificatePdf(certificate)}
                    >
                      Download PDF Copy
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      leftIcon={<Copy className="h-3.5 w-3.5" />}
                      onClick={() => void handleCopyCode()}
                    >
                      Copy Code
                    </Button>
                  </div>
                </div>

                <div className="md:col-span-4 flex flex-col items-center justify-center md:border-l md:border-dashed md:border-slate-200 md:pl-6 space-y-2.5">
                  <div className="rounded-xl border border-slate-200 bg-white p-2.5">
                    <canvas
                      ref={qrCanvasRef}
                      aria-label={`Verification QR for ${certificate.verifyCode}`}
                      className="block"
                    />
                  </div>
                  <p className="text-[11px] font-mono text-slate-500 text-center break-all">
                    {certificate.verifyCode}
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
        )}
      </main>
    </div>
  );
}
