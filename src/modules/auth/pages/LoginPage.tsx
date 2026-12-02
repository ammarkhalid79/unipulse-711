import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { LogIn } from 'lucide-react';
import { useAuth } from '../../../shared/auth';
import { Button, ErrorBanner, Input, useToast } from '../../../shared/ui';
import { AuthLayout } from '../components/AuthLayout';
import { loginWithEmail, loginWithGoogle } from '../services/authService';

export function LoginPage() {
  const { allowedDomains } = useAuth();
  const { success, error: toastError } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTo = (location.state as { from?: string } | null)?.from || '/dashboard';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [loadingEmail, setLoadingEmail] = useState(false);
  const [loadingGoogle, setLoadingGoogle] = useState(false);

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setLoadingEmail(true);
    try {
      const user = await loginWithEmail({ email, password }, allowedDomains);
      if (!user.emailVerified) {
        navigate('/verify-email', { replace: true });
        return;
      }
      success('Signed in', `Welcome back, ${user.displayName || user.email}.`);
      navigate(redirectTo, { replace: true });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to sign in.';
      setErrorMessage(msg);
      toastError('Sign-in failed', msg);
    } finally {
      setLoadingEmail(false);
    }
  };

  const handleGoogleLogin = async () => {
    setErrorMessage(null);
    setLoadingGoogle(true);
    try {
      const user = await loginWithGoogle(allowedDomains);
      success('Signed in with Google', `Welcome, ${user.displayName || user.email}.`);
      navigate(redirectTo, { replace: true });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google sign-in failed.';
      setErrorMessage(msg);
      toastError('Google sign-in failed', msg);
    } finally {
      setLoadingGoogle(false);
    }
  };

  return (
    <AuthLayout
      title="Sign in to Campus Portal"
      subtitle={
        allowedDomains.length > 0
          ? `Use your official university email (${allowedDomains.map((d) => `@${d}`).join(', ')}).`
          : 'Sign in with your university email or Google account.'
      }
    >
      <div className="space-y-6">
        {errorMessage && <ErrorBanner title="Authentication notice" message={errorMessage} />}

        <Button
          type="button"
          variant="outline"
          size="lg"
          className="w-full"
          isLoading={loadingGoogle}
          disabled={loadingEmail}
          onClick={() => void handleGoogleLogin()}
        >
          <span className="inline-flex items-center gap-2.5">
            <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
              />
            </svg>
            <span>Continue with Google</span>
          </span>
        </Button>

        <div className="relative flex items-center py-1">
          <div className="flex-grow border-t border-slate-200" />
          <span className="shrink-0 px-3 text-xs text-slate-400">or with email and password</span>
          <div className="flex-grow border-t border-slate-200" />
        </div>

        <form onSubmit={(e) => void handleEmailLogin(e)} className="space-y-4">
          <Input
            label="University Email"
            type="email"
            autoComplete="email"
            required
            placeholder={allowedDomains[0] ? `student@${allowedDomains[0]}` : 'name@gmail.com'}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />

          <div className="space-y-1">
            <Input
              label="Password"
              type="password"
              autoComplete="current-password"
              required
              placeholder="Enter your password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <div className="flex justify-end pt-1">
              <Link
                to="/forgot-password"
                className="text-xs font-medium text-emerald-700 hover:text-emerald-800 hover:underline"
              >
                Forgot password?
              </Link>
            </div>
          </div>

          <Button
            type="submit"
            variant="primary"
            size="lg"
            className="w-full"
            isLoading={loadingEmail}
            disabled={loadingGoogle}
            leftIcon={<LogIn className="h-4 w-4" />}
          >
            Sign in
          </Button>
        </form>

        <div className="pt-2 border-t border-slate-100 space-y-2 text-center text-sm text-slate-600">
          <p>
            New student?{' '}
            <Link to="/signup" className="font-semibold text-emerald-700 hover:text-emerald-800 hover:underline">
              Student registration
            </Link>
          </p>
          <p className="text-xs text-slate-500">
            Teacher or Administrator?{' '}
            <Link to="/staff-signup" className="font-semibold text-emerald-700 hover:text-emerald-800 hover:underline">
              Faculty & Admin registration
            </Link>
          </p>
        </div>
      </div>
    </AuthLayout>
  );
}
