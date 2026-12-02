import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { UserPlus } from 'lucide-react';
import { useAuth } from '../../../shared/auth';
import { Button, ErrorBanner, Input, Select, useToast } from '../../../shared/ui';
import { AuthLayout } from '../components/AuthLayout';
import { loginWithGoogle, signUpWithEmail } from '../services/authService';

const STUDENT_DEPARTMENT_OPTIONS = [
  { value: 'Computer Science', label: 'Computer Science' },
  { value: 'Software Engineering', label: 'Software Engineering' },
  { value: 'Electrical Engineering', label: 'Electrical Engineering' },
  { value: 'Artificial Intelligence', label: 'Artificial Intelligence' },
  { value: 'Data Science', label: 'Data Science' },
  { value: 'Business Administration', label: 'Business Administration' },
  { value: 'Mathematics & Sciences', label: 'Mathematics & Sciences' },
];

const STUDENT_SEMESTER_OPTIONS = [
  { value: '1', label: 'Semester 1' },
  { value: '2', label: 'Semester 2' },
  { value: '3', label: 'Semester 3' },
  { value: '4', label: 'Semester 4' },
  { value: '5', label: 'Semester 5' },
  { value: '6', label: 'Semester 6' },
  { value: '7', label: 'Semester 7' },
  { value: '8', label: 'Semester 8' },
  { value: '9', label: 'Graduate / Semester 9+' },
];

export function SignupPage() {
  const { allowedDomains } = useAuth();
  const { success, error: toastError } = useToast();
  const navigate = useNavigate();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [department, setDepartment] = useState('Computer Science');
  const [semester, setSemester] = useState('1');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [loadingEmail, setLoadingEmail] = useState(false);
  const [loadingGoogle, setLoadingGoogle] = useState(false);

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setLoadingEmail(true);
    try {
      await signUpWithEmail(
        {
          name,
          email,
          password,
          department,
          semester: Number(semester),
        },
        allowedDomains
      );
      success('Verification email sent', 'Please check your university inbox to verify your account.');
      navigate('/verify-email', { replace: true });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to create account.';
      setErrorMessage(msg);
      toastError('Sign-up failed', msg);
    } finally {
      setLoadingEmail(false);
    }
  };

  const handleGoogleSignup = async () => {
    setErrorMessage(null);
    setLoadingGoogle(true);
    try {
      const user = await loginWithGoogle(allowedDomains);
      success('Account ready', `Signed in as ${user.displayName || user.email}.`);
      navigate('/dashboard', { replace: true });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google sign-up failed.';
      setErrorMessage(msg);
      toastError('Google sign-up failed', msg);
    } finally {
      setLoadingGoogle(false);
    }
  };

  return (
    <AuthLayout
      title="Student Registration"
      subtitle={
        allowedDomains.length > 0
          ? `Student accounts require a valid ${allowedDomains.map((d) => `@${d}`).join(', ')} email address.`
          : 'Register with your student academic details to access campus events.'
      }
    >
      <div className="space-y-5">
        {errorMessage && <ErrorBanner title="Registration notice" message={errorMessage} />}

        <Button
          type="button"
          variant="outline"
          size="lg"
          className="w-full"
          isLoading={loadingGoogle}
          disabled={loadingEmail}
          onClick={() => void handleGoogleSignup()}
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
            <span>Sign up with Google</span>
          </span>
        </Button>

        <div className="relative flex items-center py-1">
          <div className="flex-grow border-t border-slate-200" />
          <span className="shrink-0 px-3 text-xs text-slate-400">or register with email</span>
          <div className="flex-grow border-t border-slate-200" />
        </div>

        <form onSubmit={(e) => void handleSignup(e)} className="space-y-4">
          <Input
            label="Full Name"
            required
            minLength={2}
            maxLength={100}
            placeholder="Ayesha Khan"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />

          <Input
            label="University Email"
            type="email"
            required
            placeholder={allowedDomains[0] ? `k210001@${allowedDomains[0]}` : 'name@gmail.com'}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Select
              label="Department"
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              options={STUDENT_DEPARTMENT_OPTIONS}
            />
            <Select
              label="Semester"
              value={semester}
              onChange={(e) => setSemester(e.target.value)}
              options={STUDENT_SEMESTER_OPTIONS}
            />
          </div>

          <Input
            label="Password"
            type="password"
            required
            minLength={6}
            placeholder="Minimum 6 characters"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />

          <Button
            type="submit"
            variant="primary"
            size="lg"
            className="w-full"
            isLoading={loadingEmail}
            disabled={loadingGoogle}
            leftIcon={<UserPlus className="h-4 w-4" />}
          >
            Create Account
          </Button>
        </form>

        <div className="pt-3 border-t border-slate-100 space-y-2 text-center text-sm text-slate-600">
          <p>
            Teacher or Administrator?{' '}
            <Link to="/staff-signup" className="font-semibold text-emerald-700 hover:text-emerald-800 hover:underline">
              Use Faculty & Admin Registration
            </Link>
          </p>
          <p>
            Already registered?{' '}
            <Link to="/login" className="font-semibold text-emerald-700 hover:text-emerald-800 hover:underline">
              Sign in
            </Link>
          </p>
        </div>
      </div>
    </AuthLayout>
  );
}
