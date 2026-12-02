import React, { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { Mail, RefreshCw, LogOut } from 'lucide-react';
import { useAuth } from '../../../shared/auth';
import { Button, ErrorBanner, useToast } from '../../../shared/ui';
import { AuthLayout } from '../components/AuthLayout';
import { resendVerificationEmail } from '../services/authService';

export function VerifyEmailPage() {
  const { firebaseUser, authReady, refreshAuthAndProfile, signOut } = useAuth();
  const { success, warning, error: toastError } = useToast();
  const navigate = useNavigate();

  const [checking, setChecking] = useState(false);
  const [resending, setResending] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!authReady) return null;

  if (!firebaseUser) {
    return <Navigate to="/login" replace />;
  }

  if (firebaseUser.emailVerified) {
    return <Navigate to="/dashboard" replace />;
  }

  const handleCheckVerification = async () => {
    setErrorMessage(null);
    setChecking(true);
    try {
      const verified = await refreshAuthAndProfile();
      if (verified) {
        success('Email verified', 'Your university profile has been activated.');
        navigate('/dashboard', { replace: true });
      } else {
        warning('Not verified yet', 'Click the verification link in your inbox, then check again.');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Verification check failed.';
      setErrorMessage(msg);
      toastError('Verification check failed', msg);
    } finally {
      setChecking(false);
    }
  };

  const handleResend = async () => {
    setErrorMessage(null);
    setResending(true);
    try {
      await resendVerificationEmail(firebaseUser);
      success('Verification email resent', `Sent a new verification link to ${firebaseUser.email}.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not resend verification email.';
      setErrorMessage(msg);
      toastError('Resend failed', msg);
    } finally {
      setResending(false);
    }
  };

  return (
    <AuthLayout
      title="Verify Your University Email"
      subtitle="Email verification is required before activating your campus profile and event permissions."
    >
      <div className="space-y-6">
        {errorMessage && <ErrorBanner title="Verification notice" message={errorMessage} />}

        <div className="rounded-xl border border-slate-200 bg-slate-50 p-5 space-y-2">
          <div className="flex items-center gap-2.5 text-slate-900">
            <Mail className="h-5 w-5 text-emerald-700 shrink-0" aria-hidden="true" />
            <p className="text-sm font-semibold">Verification link dispatched</p>
          </div>
          <p className="text-sm text-slate-600 leading-relaxed">
            Open the message sent to <span className="font-semibold text-slate-900">{firebaseUser.email}</span> and
            follow the verification link. Once confirmed, return here and refresh your status.
          </p>
        </div>

        <div className="space-y-3">
          <Button
            type="button"
            variant="primary"
            size="lg"
            className="w-full"
            isLoading={checking}
            leftIcon={<RefreshCw className="h-4 w-4" />}
            onClick={() => void handleCheckVerification()}
          >
            I've Verified — Continue
          </Button>

          <Button
            type="button"
            variant="outline"
            size="lg"
            className="w-full"
            isLoading={resending}
            onClick={() => void handleResend()}
          >
            Resend Verification Email
          </Button>
        </div>

        <div className="pt-2 border-t border-slate-100 flex justify-center">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            leftIcon={<LogOut className="h-4 w-4" />}
            onClick={() => void signOut()}
          >
            Sign out and use another email
          </Button>
        </div>
      </div>
    </AuthLayout>
  );
}
