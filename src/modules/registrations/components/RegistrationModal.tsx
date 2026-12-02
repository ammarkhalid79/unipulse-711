import React, { useEffect, useState } from 'react';
import { AlertTriangle, Plus, Trash2, Users } from 'lucide-react';
import { formatKarachiDateTime } from '../../../shared/utils';
import type { EventDocument, UserDocument } from '../../../shared/types';
import { Button, Input, Modal, Spinner } from '../../../shared/ui';
import { findOverlappingRegistrations } from '../services/registrationService';
import type {
  OverlappingEventConflict,
  RegisterForEventInput,
  RegistrationType,
  TeamRegistrationMemberInput,
} from '../types';

interface RegistrationModalProps {
  isOpen: boolean;
  onClose: () => void;
  event: EventDocument;
  user: UserDocument;
  isSubmitting: boolean;
  onSubmit: (input: RegisterForEventInput) => Promise<void>;
}

export function RegistrationModal({
  isOpen,
  onClose,
  event,
  user,
  isSubmitting,
  onSubmit,
}: RegistrationModalProps) {
  const allowedMode = event.registrationMode ?? 'both';
  const defaultType: RegistrationType = allowedMode === 'team' ? 'team' : 'individual';
  const minTeamSize = Math.max(1, event.minTeamSize ?? 2);
  const maxTeamSize = Math.max(minTeamSize, event.maxTeamSize ?? 4);
  const requiredExtraMembers = Math.max(0, minTeamSize - 1);
  const maxExtraMembers = Math.max(0, maxTeamSize - 1);

  const [registrationType, setRegistrationType] = useState<RegistrationType>(defaultType);
  const [teamName, setTeamName] = useState('');
  const [teamMembers, setTeamMembers] = useState<TeamRegistrationMemberInput[]>([]);
  const [eligibilityConfirmed, setEligibilityConfirmed] = useState(
    !event.customEligibilityNote?.trim()
  );
  const [checkingOverlap, setCheckingOverlap] = useState(false);
  const [overlaps, setOverlaps] = useState<OverlappingEventConflict[]>([]);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setRegistrationType(defaultType);
    setTeamName('');
    setTeamMembers(
      Array.from({ length: requiredExtraMembers }, () => ({
        name: '',
        email: '',
        department: '',
      }))
    );
    setEligibilityConfirmed(!event.customEligibilityNote?.trim());
    setFormError(null);

    let active = true;
    setCheckingOverlap(true);
    void findOverlappingRegistrations(user.uid, event)
      .then((conflicts) => {
        if (active) setOverlaps(conflicts);
      })
      .finally(() => {
        if (active) setCheckingOverlap(false);
      });

    return () => {
      active = false;
    };
  }, [isOpen, defaultType, requiredExtraMembers, event, user.uid]);

  const isFull = event.registeredCount >= event.capacity;

  const handleAddMember = () => {
    if (teamMembers.length >= maxExtraMembers) return;
    setTeamMembers((prev) => [...prev, { name: '', email: '', department: '' }]);
  };

  const handleRemoveMember = (index: number) => {
    if (teamMembers.length <= requiredExtraMembers) return;
    setTeamMembers((prev) => prev.filter((_, i) => i !== index));
  };

  const handleMemberChange = (
    index: number,
    field: keyof TeamRegistrationMemberInput,
    value: string
  ) => {
    setTeamMembers((prev) =>
      prev.map((m, i) => (i === index ? { ...m, [field]: value } : m))
    );
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (event.customEligibilityNote?.trim() && !eligibilityConfirmed) {
      setFormError('Please confirm that you meet the custom eligibility requirement.');
      return;
    }

    if (registrationType === 'team') {
      if (teamName.trim().length < 2) {
        setFormError('Team name must be at least 2 characters.');
        return;
      }
      const total = 1 + teamMembers.length;
      if (total < minTeamSize || total > maxTeamSize) {
        setFormError(`Team size including you must be between ${minTeamSize} and ${maxTeamSize}.`);
        return;
      }
    }

    try {
      await onSubmit({
        registrationType,
        teamName: registrationType === 'team' ? teamName : undefined,
        teamMembers: registrationType === 'team' ? teamMembers : [],
        eligibilityConfirmed,
      });
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to complete registration.');
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isFull ? 'Join Event Waitlist' : 'Complete Event Registration'}
      description={`${event.title} · ${formatKarachiDateTime(event.startTime)} PKT`}
      maxWidthClass="max-w-2xl"
    >
      <form onSubmit={(e) => void handleFormSubmit(e)} className="space-y-5 max-h-[75vh] overflow-y-auto pr-1">
        {/* Capacity / Waitlist Notice */}
        <div
          className={`rounded-lg border px-4 py-3 text-xs ${
            isFull
              ? 'border-amber-200 bg-amber-50 text-amber-900'
              : 'border-slate-200 bg-slate-50 text-slate-700'
          }`}
        >
          {isFull ? (
            <p className="font-medium">
              Capacity reached ({event.registeredCount} / {event.capacity}). Submitting will place you on
              the FIFO waitlist and automatically confirm your seat if a spot opens.
            </p>
          ) : (
            <p>
              Seats remaining:{' '}
              <span className="font-semibold tabular-nums">
                {event.capacity - event.registeredCount} of {event.capacity}
              </span>{' '}
              · Entry fee:{' '}
              <span className="font-semibold font-mono tabular-nums">
                {event.fee > 0 ? `PKR ${event.fee.toLocaleString()}` : 'Free'}
              </span>
            </p>
          )}
        </div>

        {/* Overlapping Event Warning */}
        {checkingOverlap ? (
          <Spinner label="Checking your schedule for overlapping events..." className="text-xs" />
        ) : overlaps.length > 0 ? (
          <div
            role="alert"
            className="rounded-lg border border-amber-300 bg-amber-50 p-4 space-y-2 text-amber-950"
          >
            <div className="flex items-center gap-2 text-xs font-semibold">
              <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0" aria-hidden="true" />
              <span>Schedule Overlap Warning</span>
            </div>
            <p className="text-xs leading-relaxed">
              This event overlaps with {overlaps.length} of your active event registrations:
            </p>
            <ul className="space-y-1 text-xs font-medium">
              {overlaps.map((c) => (
                <li key={c.eventId} className="font-mono tabular-nums">
                  {c.title} ({formatKarachiDateTime(c.startTime)} – {formatKarachiDateTime(c.endTime)} PKT · {c.registrationStatus})
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {/* Registration Type Switcher */}
        {allowedMode === 'both' ? (
          <div className="space-y-1.5">
            <span className="block text-sm font-medium text-slate-700">Registration Type</span>
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setRegistrationType('individual')}
                className={`min-h-[36px] px-4 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  registrationType === 'individual'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Individual Participant
              </button>
              <button
                type="button"
                onClick={() => setRegistrationType('team')}
                className={`min-h-[36px] px-4 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  registrationType === 'team'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Team Entry ({minTeamSize}–{maxTeamSize} members)
              </button>
            </div>
          </div>
        ) : (
          <div className="text-xs text-slate-600">
            Format:{' '}
            <span className="font-semibold text-slate-900">
              {allowedMode === 'team'
                ? `Team Registration (${minTeamSize}–${maxTeamSize} members)`
                : 'Individual Registration'}
            </span>
          </div>
        )}

        {/* Registrant Profile Summary */}
        <div className="rounded-lg border border-slate-200 p-3.5 text-xs text-slate-600 space-y-1">
          <p className="font-semibold text-slate-900">
            {registrationType === 'team' ? 'Team Leader (You)' : 'Registrant Details'}
          </p>
          <p>
            {user.name} · {user.email}
          </p>
          <p className="tabular-nums">
            {user.department}
            {user.semester > 0 ? ` · Semester ${user.semester}` : ''}
          </p>
        </div>

        {/* Team Roster Fields */}
        {registrationType === 'team' && (
          <div className="space-y-4 border-t border-slate-100 pt-4">
            <Input
              label="Team Name"
              required
              minLength={2}
              maxLength={100}
              placeholder="e.g. Binary Falcons"
              value={teamName}
              onChange={(e) => setTeamName(e.target.value)}
            />

            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-slate-700 flex items-center gap-1.5">
                    <Users className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                    <span>Additional Team Members</span>
                  </p>
                  <p className="text-xs text-slate-500 tabular-nums">
                    Total team size: {1 + teamMembers.length} / {maxTeamSize} (minimum {minTeamSize})
                  </p>
                </div>
                {teamMembers.length < maxExtraMembers && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    leftIcon={<Plus className="h-3.5 w-3.5" />}
                    onClick={handleAddMember}
                  >
                    Add Member
                  </Button>
                )}
              </div>

              {teamMembers.map((member, idx) => (
                <div
                  key={idx}
                  className="rounded-lg border border-slate-200 p-3.5 space-y-3 bg-slate-50/50"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-700 tabular-nums">
                      Teammate #{idx + 1}
                    </span>
                    {teamMembers.length > requiredExtraMembers && (
                      <button
                        type="button"
                        onClick={() => handleRemoveMember(idx)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-red-700 hover:underline cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Remove</span>
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <Input
                      label="Full Name"
                      required
                      minLength={2}
                      maxLength={100}
                      value={member.name}
                      onChange={(e) => handleMemberChange(idx, 'name', e.target.value)}
                      placeholder="Member name"
                    />
                    <Input
                      label="University Email"
                      type="email"
                      required
                      maxLength={160}
                      value={member.email}
                      onChange={(e) => handleMemberChange(idx, 'email', e.target.value)}
                      placeholder="name@uni.edu"
                    />
                    <Input
                      label="Department"
                      maxLength={100}
                      value={member.department}
                      onChange={(e) => handleMemberChange(idx, 'department', e.target.value)}
                      placeholder="e.g. CS"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Custom Eligibility Confirmation */}
        {event.customEligibilityNote?.trim() && (
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-2.5">
            <p className="text-xs font-semibold text-slate-900">Custom Eligibility Requirement</p>
            <p className="text-xs text-slate-700 leading-relaxed">{event.customEligibilityNote}</p>
            <label className="flex items-start gap-2.5 text-xs text-slate-800 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={eligibilityConfirmed}
                onChange={(e) => setEligibilityConfirmed(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-700"
              />
              <span>I confirm that I (and my team, if applicable) satisfy this requirement.</span>
            </label>
          </div>
        )}

        {formError && (
          <p role="alert" className="text-xs font-medium text-red-700">
            {formError}
          </p>
        )}

        <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-3">
          <Button type="button" variant="outline" onClick={onClose} disabled={isSubmitting}>
            Close
          </Button>
          <Button type="submit" variant="primary" isLoading={isSubmitting}>
            {isFull ? 'Confirm Waitlist Entry' : 'Confirm Registration'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
