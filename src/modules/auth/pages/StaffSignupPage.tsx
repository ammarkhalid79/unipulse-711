import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ShieldCheck, UserCheck } from 'lucide-react';
import { useAuth } from '../../../shared/auth';
import { Button, ErrorBanner, Input, Select, useToast } from '../../../shared/ui';
import { AuthLayout } from '../components/AuthLayout';
import { signUpStaffWithEmail, signUpStaffWithGoogle } from '../services/authService';
import type { StaffRoleChoice } from '../types';

const STAFF_DEPARTMENT_OPTIONS = [
  { value: 'Computer Science', label: 'Computer Science' },
  { value: 'Software Engineering', label: 'Software Engineering' },
  { value: 'Electrical Engineering', label: 'Electrical Engineering' },
  { value: 'Artificial Intelligence', label: 'Artificial Intelligence' },
  { value: 'Data Science', label: 'Data Science' },
  { value: 'Business Administration', label: 'Business Administration' },
  { value: 'Mathematics & Sciences', label: 'Mathematics & Sciences' },
  { value: 'Student Affairs / Administration', label: 'Student Affairs / Administration' },
];

export function StaffSignupPage() {
  const { allowedDomains } = useAuth();
  const { success, error: toastError } = useToast();
  const navigate = useNavigate();

  const [requestedRole, setRequestedRole] = useState<StaffRoleChoice>('advisor');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [department, setDepartment] = useState('Computer Science');
  const [staffId, setStaffId] = useState('');
  const [designation, setDesignation] = useState('');
  const [password, setPassword] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [loadingEmail, setLoadingEmail] = useState(false);
  const [loadingGoogle, setLoadingGoogle] = useState(false);

  const handleStaffSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setLoadingEmail(true);
    try {
      await signUpStaffWithEmail(
        {
          name,
          email,
          password,
          requestedRole,
          department,
          staffId,
          designation,
        },
        allowedDomains
      );
      success(
        'Verification email sent',
        'Verify your email inbox, then an Administrator will approve your faculty/admin role.'
      );
      navigate('/verify-email', { replace: true });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to submit registration.';
      setErrorMessage(msg);
      toastError('Registration failed', msg);
    } finally {
      setLoadingEmail(false);
    }
  };

  const handleGoogleStaffSignup = async () => {
    setErrorMessage(null);
    if (staffId.trim().length < 2 || designation.trim().length < 2) {
      const msg = 'Enter your Employee / Faculty ID and Designation above before continuing with Google.';
      setErrorMessage(msg);
      toastError('Missing staff credentials', msg);
      return;
    }

    setLoadingGoogle(true);
    try {
      const user = await signUpStaffWithGoogle(
        {
          requestedRole,
          department,
          staffId,
          designation,
        },
        allowedDomains
      );
      success(
        'Request submitted',
        `Signed in as ${user.displayName || user.email}. Your ${
          requestedRole === 'admin' ? 'Administrator' : 'Faculty Advisor'
        } request is queued for verification.`
      );
      navigate('/dashboard', { replace: true });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google registration failed.';
      setErrorMessage(msg);
      toastError('Google registration failed', msg);
    } finally {
      setLoadingGoogle(false);
    }
  };

  return (
    <AuthLayout
      title="Faculty & Admin Registration"
      subtitle={
        allowedDomains.length > 0
          ? `Dedicated onboarding for Teachers (Faculty Advisors) and Administrators using ${allowedDomains.map((d) => `@${d}`).join(', ')} accounts.`
          : 'Dedicated onboarding for Teachers (Faculty Advisors) and Administrators.'
      }
    >
      <div className="space-y-5">
        {errorMessage && <ErrorBanner title="Registration notice" message={errorMessage} />}

        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-600 leading-relaxed">
          Staff and Administrator privileges remain locked until an active Administrator verifies your
          Employee ID and approves your request.
        </div>

        <form onSubmit={(e) => void handleStaffSignup(e)} className="space-y-4">
          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-slate-700">Account Role</label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setRequestedRole('advisor')}
                className={`text-left rounded-xl border p-3.5 transition-colors cursor-pointer ${
                  requestedRole === 'advisor'
                    ? 'border-emerald-700 bg-emerald-50/70 text-emerald-950'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-2 font-semibold text-sm">
                  <UserCheck className="h-4 w-4 text-emerald-700 shrink-0" aria-hidden="true" />
                  <span>Teacher / Advisor</span>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  Approve society events, oversee venues, and manage student organizers.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setRequestedRole('admin')}
                className={`text-left rounded-xl border p-3.5 transition-colors cursor-pointer ${
                  requestedRole === 'admin'
                    ? 'border-emerald-700 bg-emerald-50/70 text-emerald-950'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-2 font-semibold text-sm">
                  <ShieldCheck className="h-4 w-4 text-emerald-700 shrink-0" aria-hidden="true" />
                  <span>Administrator</span>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  Full user governance, domain policy control, venues, and institutional audit.
                </p>
              </button>
            </div>
          </div>

          <Input
            label="Full Name"
            required
            minLength={2}
            maxLength={100}
            placeholder="Dr. Tariq Mahmood"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />

          <Input
            label="Official Email"
            type="email"
            required
            placeholder={allowedDomains[0] ? `faculty@${allowedDomains[0]}` : 'name@gmail.com'}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Employee / Faculty ID"
              required
              minLength={2}
              maxLength={60}
              placeholder="e.g. FAC-2041"
              value={staffId}
              onChange={(e) => setStaffId(e.target.value)}
            />
            <Input
              label="Designation"
              required
              minLength={2}
              maxLength={100}
              placeholder="e.g. Assistant Professor"
              value={designation}
              onChange={(e) => setDesignation(e.target.value)}
            />
          </div>

          <Select
            label="Department / Administrative Unit"
            value={department}
            onChange={(e) => setDepartment(e.target.value)}
            options={STAFF_DEPARTMENT_OPTIONS}
          />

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
            leftIcon={<ShieldCheck className="h-4 w-4" />}
          >
            Submit {requestedRole === 'admin' ? 'Administrator' : 'Faculty Advisor'} Registration
          </Button>
        </form>

        <div className="relative flex items-center py-1">
          <div className="flex-grow border-t border-slate-200" />
          <span className="shrink-0 px-3 text-xs text-slate-400">or verify with Google</span>
          <div className="flex-grow border-t border-slate-200" />
        </div>

        <Button
          type="button"
          variant="outline"
          size="lg"
          className="w-full"
          isLoading={loadingGoogle}
          disabled={loadingEmail}
          onClick={() => void handleGoogleStaffSignup()}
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
            <span>Submit Staff Request with Google</span>
          </span>
        </Button>

        <div className="pt-2 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-600">
          <Link to="/signup" className="font-semibold text-emerald-700 hover:underline">
            Registering as a Student?
          </Link>
          <Link to="/login" className="font-medium text-slate-600 hover:text-slate-900 hover:underline">
            Already have an account? Sign in
          </Link>
        </div>
      </div>
    </AuthLayout>
  );
}
