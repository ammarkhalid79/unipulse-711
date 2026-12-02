import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { LogOut, Save, Shield, UserCheck } from 'lucide-react';
import { useAuth } from '../../../shared/auth';
import { getReadableErrorMessage } from '../../../shared/firebase';
import { ROLE_LABELS } from '../../../shared/layout';
import { formatKarachiDateTime } from '../../../shared/utils';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ErrorBanner,
  Input,
  Select,
  useToast,
} from '../../../shared/ui';
import { updateOwnProfile } from '../services/userService';

const STUDENT_DEPARTMENT_OPTIONS = [
  { value: 'Computer Science', label: 'Computer Science' },
  { value: 'Software Engineering', label: 'Software Engineering' },
  { value: 'Electrical Engineering', label: 'Electrical Engineering' },
  { value: 'Artificial Intelligence', label: 'Artificial Intelligence' },
  { value: 'Data Science', label: 'Data Science' },
  { value: 'Business Administration', label: 'Business Administration' },
  { value: 'Mathematics & Sciences', label: 'Mathematics & Sciences' },
];

const STAFF_DEPARTMENT_OPTIONS = [
  ...STUDENT_DEPARTMENT_OPTIONS,
  { value: 'Student Affairs / Administration', label: 'Student Affairs / Administration' },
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

const STAFF_SEMESTER_OPTIONS = [
  { value: '0', label: 'Faculty / Staff (N/A)' },
  ...STUDENT_SEMESTER_OPTIONS,
];

export function ProfilePage() {
  const { profile, firebaseUser, roleRequest, signOut } = useAuth();
  const { success, error: toastError } = useToast();
  const navigate = useNavigate();

  const [name, setName] = useState(profile?.name ?? '');
  const [department, setDepartment] = useState(profile?.department ?? 'Computer Science');
  const [semester, setSemester] = useState(String(profile?.semester ?? 1));
  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (profile) {
      setName(profile.name);
      setDepartment(profile.department);
      setSemester(String(profile.semester));
    }
  }, [profile]);

  if (!profile) return null;

  const isStaffRole = profile.role === 'advisor' || profile.role === 'admin';
  const departmentOptions = isStaffRole ? STAFF_DEPARTMENT_OPTIONS : STUDENT_DEPARTMENT_OPTIONS;
  const semesterOptions = isStaffRole ? STAFF_SEMESTER_OPTIONS : STUDENT_SEMESTER_OPTIONS;
  const safeSemesterValue = !isStaffRole && semester === '0' ? '1' : semester;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSaving(true);
    try {
      await updateOwnProfile(
        profile.uid,
        {
          name,
          department,
          semester: Number(safeSemesterValue),
        },
        isStaffRole
      );
      success('Profile updated', 'Your academic details have been saved.');
    } catch (err) {
      const msg = getReadableErrorMessage(err, 'Could not update profile.');
      setErrorMessage(msg);
      toastError('Update failed', msg);
    } finally {
      setSaving(false);
    }
  };

  const handleLogout = async () => {
    await signOut();
    success('Signed out', 'Your campus session has ended.');
    navigate('/login');
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <Card className="lg:col-span-7">
          <CardHeader>
            <div>
              <CardTitle>Academic & Contact Profile</CardTitle>
              <CardDescription>
                Keep your display name, department, and current semester accurate for event eligibility checks.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            {errorMessage && (
              <div className="mb-5">
                <ErrorBanner title="Profile update failed" message={errorMessage} />
              </div>
            )}

            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5">
              <Input
                label="Full Name"
                required
                minLength={2}
                maxLength={100}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />

              <Input
                label="Verified University Email"
                value={profile.email}
                disabled
                hint="Email address is bound to your Firebase Authentication identity."
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Select
                  label="Department"
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  options={departmentOptions}
                />
                {isStaffRole ? (
                  <Input
                    label="Academic Status"
                    value="Faculty / Staff"
                    disabled
                    hint="Managed by your institutional role."
                  />
                ) : (
                  <Select
                    label="Current Semester"
                    value={safeSemesterValue}
                    onChange={(e) => setSemester(e.target.value)}
                    options={semesterOptions}
                  />
                )}
              </div>

              <div className="pt-2 flex justify-end">
                <Button
                  type="submit"
                  variant="primary"
                  isLoading={saving}
                  leftIcon={<Save className="h-4 w-4" />}
                >
                  Save Changes
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader>
            <div>
              <CardTitle className="flex items-center gap-2">
                <Shield className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                <span>Institutional Role & Audit</span>
              </CardTitle>
              <CardDescription>
                Role and society assignments are governed by Advisors and Administrators.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-5">
            <dl className="divide-y divide-slate-100 text-sm">
              <div className="py-3 flex items-center justify-between gap-4">
                <dt className="text-slate-500">Assigned Role</dt>
                <dd className="font-semibold text-slate-900">{ROLE_LABELS[profile.role]}</dd>
              </div>
              <div className="py-3 flex items-center justify-between gap-4">
                <dt className="text-slate-500">Email Verification</dt>
                <dd className="inline-flex items-center gap-1.5 font-medium text-emerald-700">
                  <UserCheck className="h-4 w-4" aria-hidden="true" />
                  <span>{firebaseUser?.emailVerified ? 'Verified' : 'Pending'}</span>
                </dd>
              </div>
              <div className="py-3 flex items-start justify-between gap-4">
                <dt className="text-slate-500">Society Memberships</dt>
                <dd className="text-right font-medium text-slate-900">
                  {profile.societyIds.length > 0 ? profile.societyIds.join(', ') : 'None assigned'}
                </dd>
              </div>
              <div className="py-3 flex items-center justify-between gap-4">
                <dt className="text-slate-500">User ID</dt>
                <dd className="font-mono text-xs text-slate-600 truncate max-w-[200px]" title={profile.uid}>
                  {profile.uid}
                </dd>
              </div>
              <div className="py-3 flex items-center justify-between gap-4">
                <dt className="text-slate-500">Member Since (PKT)</dt>
                <dd className="font-mono text-xs text-slate-700 tabular-nums">
                  {formatKarachiDateTime(profile.createdAt)}
                </dd>
              </div>
              <div className="py-3 flex items-center justify-between gap-4">
                <dt className="text-slate-500">Last Updated (PKT)</dt>
                <dd className="font-mono text-xs text-slate-700 tabular-nums">
                  {formatKarachiDateTime(profile.updatedAt)}
                </dd>
              </div>
            </dl>
            {roleRequest && roleRequest.status !== 'approved' && (
              <div
                className={`rounded-xl border p-3.5 text-xs space-y-1 ${
                  roleRequest.status === 'pending'
                    ? 'border-amber-200 bg-amber-50 text-amber-950'
                    : 'border-red-200 bg-red-50 text-red-900'
                }`}
              >
                <p className="font-semibold">
                  {roleRequest.status === 'pending'
                    ? `Pending ${roleRequest.requestedRole === 'admin' ? 'Administrator' : 'Faculty Advisor'} Verification`
                    : 'Staff Role Request Declined'}
                </p>
                <p>
                  ID: {roleRequest.staffId} · {roleRequest.designation} ({roleRequest.department})
                </p>
                {roleRequest.reviewNote && <p>Note: {roleRequest.reviewNote}</p>}
              </div>
            )}
            <div className="pt-4 border-t border-slate-100 flex justify-end">
              <Button
                type="button"
                variant="outline"
                size="sm"
                leftIcon={<LogOut className="h-4 w-4" />}
                onClick={() => void handleLogout()}
              >
                Log out
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
