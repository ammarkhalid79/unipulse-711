import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, MailCheck } from 'lucide-react';
import { useAuth } from '../../../shared/auth';
import { Button, ErrorBanner, Input, useToast } from '../../../shared/ui';
import { AuthLayout } from '../components/AuthLayout';
import { sendPasswordReset } from '../services/authService';

export function ForgotPasswordPage() {
  const { allowedDomains } = useAuth();
  const { success, error: toastError } = useToast();
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setLoading(true);
    try {
      await sendPasswordReset(email, allowedDomains);
      setSent(true);
      success('Reset email dispatched', 'Check your inbox for password reset instructions.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to send reset email.';
      setErrorMessage(msg);
      toastError('Reset failed', msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      title="Reset Account Password"
      subtitle="Enter your registered university email address to receive a password reset link."
    >
      <div className="space-y-5">
        {errorMessage && <ErrorBanner title="Password reset notice" message={errorMessage} />}

        {sent ? (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-5 space-y-3">
            <div className="flex items-center gap-2.5 text-emerald-800">
              <MailCheck className="h-5 w-5 shrink-0" aria-hidden="true" />
              <p className="text-sm font-semibold">Reset link sent</p>
            </div>
            <p className="text-sm text-emerald-900/90 leading-relaxed">
              If an account exists for <span className="font-medium">{email}</span>, a password reset link has been
              sent. Check your spam folder if it does not arrive within two minutes.
            </p>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            <Input
              label="University Email"
              type="email"
              required
              placeholder={allowedDomains[0] ? `student@${allowedDomains[0]}` : 'name@gmail.com'}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <Button type="submit" variant="primary" size="lg" className="w-full" isLoading={loading}>
              Send Reset Link
            </Button>
          </form>
        )}

        <Link
          to="/login"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to sign in</span>
        </Link>
      </div>
    </AuthLayout>
  );
}
