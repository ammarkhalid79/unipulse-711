import React, { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { getReadableErrorMessage } from '../../../shared/firebase';
import { toKarachiDateTimeInput } from '../../../shared/utils';
import type {
  PollEligibilityMode,
  PollResultsVisibility,
  SocietyDocument,
  UserDocument,
} from '../../../shared/types';
import { Button, Input, Modal, Select, useToast } from '../../../shared/ui';
import { createPoll } from '../services/pollService';
import {
  POLL_DEPARTMENTS,
  POLL_SEMESTERS,
  type PollOptionDraft,
} from '../types';

export interface CreatePollModalProps {
  isOpen: boolean;
  onClose: () => void;
  actor: UserDocument;
  societies: SocietyDocument[];
  onCreated: (pollId: string) => void;
}

export function CreatePollModal({
  isOpen,
  onClose,
  actor,
  societies,
  onCreated,
}: CreatePollModalProps) {
  const { success, error: toastError } = useToast();

  const [question, setQuestion] = useState('');
  const [description, setDescription] = useState('');
  const [options, setOptions] = useState<PollOptionDraft[]>([
    { title: '', description: '' },
    { title: '', description: '' },
  ]);
  const [startTimeLocal, setStartTimeLocal] = useState('');
  const [closeTimeLocal, setCloseTimeLocal] = useState('');
  const [resultsVisibility, setResultsVisibility] = useState<PollResultsVisibility>('live');
  const [hostSocietyId, setHostSocietyId] = useState('');
  const [eligibilityMode, setEligibilityMode] = useState<PollEligibilityMode>('all');
  const [selectedDepartments, setSelectedDepartments] = useState<string[]>([]);
  const [selectedSemesters, setSelectedSemesters] = useState<number[]>([]);
  const [eligibilitySocietyId, setEligibilitySocietyId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const manageableSocieties =
    actor.role === 'organizer'
      ? societies.filter((s) => actor.societyIds.includes(s.id))
      : societies;

  useEffect(() => {
    if (!isOpen) return;
    const now = new Date();
    const threeDaysLater = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000);
    setQuestion('');
    setDescription('');
    setOptions([
      { title: '', description: '' },
      { title: '', description: '' },
    ]);
    setStartTimeLocal(toKarachiDateTimeInput(now));
    setCloseTimeLocal(toKarachiDateTimeInput(threeDaysLater));
    setResultsVisibility('live');
    setHostSocietyId(
      actor.role === 'organizer' && manageableSocieties.length > 0
        ? manageableSocieties[0].id
        : ''
    );
    setEligibilityMode('all');
    setSelectedDepartments([]);
    setSelectedSemesters([]);
    setEligibilitySocietyId(societies[0]?.id ?? '');
    setFormError(null);
  }, [isOpen, actor.role, societies.length]);

  const handleOptionChange = (
    idx: number,
    field: keyof PollOptionDraft,
    value: string
  ) => {
    setOptions((prev) =>
      prev.map((opt, i) => (i === idx ? { ...opt, [field]: value } : opt))
    );
  };

  const addOption = () => {
    if (options.length >= 10) return;
    setOptions((prev) => [...prev, { title: '', description: '' }]);
  };

  const removeOption = (idx: number) => {
    if (options.length <= 2) return;
    setOptions((prev) => prev.filter((_, i) => i !== idx));
  };

  const toggleDept = (dept: string) => {
    setSelectedDepartments((prev) =>
      prev.includes(dept) ? prev.filter((d) => d !== dept) : [...prev, dept]
    );
  };

  const toggleSemester = (sem: number) => {
    setSelectedSemesters((prev) =>
      prev.includes(sem) ? prev.filter((s) => s !== sem) : [...prev, sem].sort((a, b) => a - b)
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSubmitting(true);

    try {
      const pollId = await createPoll(actor, {
        question,
        description,
        options,
        startTimeLocal,
        closeTimeLocal,
        resultsVisibility,
        societyId: hostSocietyId || undefined,
        eligibility: {
          mode: eligibilityMode,
          departments: selectedDepartments,
          semesters: selectedSemesters,
          societyId: eligibilityMode === 'society' ? eligibilitySocietyId : undefined,
        },
      });
      success('Poll published', 'Eligible campus voters have been notified.');
      onCreated(pollId);
      onClose();
    } catch (err) {
      const msg = getReadableErrorMessage(err, 'Could not publish poll.');
      setFormError(msg);
      toastError('Publish failed', msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Create Campus Poll or Survey"
      description="Gather student preferences and turn the winning option into an approved campus event."
      maxWidthClass="max-w-2xl"
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="space-y-5 max-h-[75vh] overflow-y-auto pr-1"
      >
        {formError && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800"
          >
            {formError}
          </div>
        )}

        <Input
          label="Poll Question"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="e.g., Which technical workshop topic should ACM host next month?"
          required
          minLength={3}
          maxLength={200}
        />

        <div className="space-y-1.5">
          <label htmlFor="poll-description" className="block text-sm font-medium text-slate-700">
            Description (Optional)
          </label>
          <textarea
            id="poll-description"
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            maxLength={1500}
            placeholder="Add context, prerequisites, or how the winning choice will be scheduled..."
            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
          />
        </div>

        {/* Options Builder (min 2, max 10) */}
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-medium text-slate-700">
              Poll Options ({options.length}/10)
            </p>
            {options.length < 10 && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                leftIcon={<Plus className="h-3.5 w-3.5" />}
                onClick={addOption}
              >
                Add Option
              </Button>
            )}
          </div>

          <div className="space-y-3">
            {options.map((opt, idx) => (
              <div
                key={idx}
                className="rounded-lg border border-slate-200 bg-slate-50/60 p-3.5 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-600">
                    Option {idx + 1}
                  </span>
                  {options.length > 2 && (
                    <button
                      type="button"
                      onClick={() => removeOption(idx)}
                      aria-label={`Remove option ${idx + 1}`}
                      className="text-xs text-red-700 hover:text-red-800 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Remove</span>
                    </button>
                  )}
                </div>
                <Input
                  placeholder={`Option ${idx + 1} title (e.g., Hands-On GenAI Bootcamp)`}
                  value={opt.title}
                  onChange={(e) => handleOptionChange(idx, 'title', e.target.value)}
                  required
                  maxLength={120}
                />
                <Input
                  placeholder="Optional short description (e.g., 3-hour weekend lab with certificates)"
                  value={opt.description}
                  onChange={(e) => handleOptionChange(idx, 'description', e.target.value)}
                  maxLength={400}
                />
              </div>
            ))}
          </div>
        </div>

        {/* Schedule (PKT) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Input
            label="Opens At (PKT)"
            type="datetime-local"
            value={startTimeLocal}
            onChange={(e) => setStartTimeLocal(e.target.value)}
            required
          />
          <Input
            label="Closes At (PKT)"
            type="datetime-local"
            value={closeTimeLocal}
            onChange={(e) => setCloseTimeLocal(e.target.value)}
            required
          />
        </div>

        {/* Society & Visibility */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Select
            label="Host Society"
            value={hostSocietyId}
            onChange={(e) => setHostSocietyId(e.target.value)}
            options={[
              ...(actor.role !== 'organizer' || manageableSocieties.length === 0
                ? [{ value: '', label: 'General Campus Poll' }]
                : []),
              ...manageableSocieties.map((s) => ({ value: s.id, label: s.name })),
            ]}
          />

          <Select
            label="Student Results Visibility"
            value={resultsVisibility}
            onChange={(e) => setResultsVisibility(e.target.value as PollResultsVisibility)}
            options={[
              { value: 'live', label: 'Live Results (visible while open)' },
              { value: 'after_close', label: 'Hidden Until Poll Closes' },
            ]}
          />
        </div>

        {/* Eligibility */}
        <div className="space-y-3 pt-1">
          <Select
            label="Voter Eligibility"
            value={eligibilityMode}
            onChange={(e) => setEligibilityMode(e.target.value as PollEligibilityMode)}
            options={[
              { value: 'all', label: 'All Campus Students & Staff' },
              { value: 'departments', label: 'Specific Departments Only' },
              { value: 'semesters', label: 'Specific Semesters Only' },
              { value: 'society', label: 'Specific Society Members Only' },
            ]}
          />

          {eligibilityMode === 'departments' && (
            <div className="rounded-lg border border-slate-200 p-3.5 space-y-2">
              <p className="text-xs font-medium text-slate-700">Select Eligible Departments</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {POLL_DEPARTMENTS.map((dept) => (
                  <label
                    key={dept}
                    className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={selectedDepartments.includes(dept)}
                      onChange={() => toggleDept(dept)}
                      className="h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-700"
                    />
                    <span>{dept}</span>
                  </label>
                ))}
              </div>
            </div>
          )}

          {eligibilityMode === 'semesters' && (
            <div className="rounded-lg border border-slate-200 p-3.5 space-y-2">
              <p className="text-xs font-medium text-slate-700">Select Eligible Semesters</p>
              <div className="flex flex-wrap gap-2">
                {POLL_SEMESTERS.map((sem) => {
                  const active = selectedSemesters.includes(sem);
                  return (
                    <button
                      key={sem}
                      type="button"
                      onClick={() => toggleSemester(sem)}
                      className={`px-3 py-1.5 rounded-md text-xs font-medium border transition-colors cursor-pointer tabular-nums ${
                        active
                          ? 'bg-emerald-700 text-white border-emerald-700'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      Sem {sem}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {eligibilityMode === 'society' && (
            <Select
              label="Eligible Society"
              value={eligibilitySocietyId}
              onChange={(e) => setEligibilitySocietyId(e.target.value)}
              options={
                societies.length > 0
                  ? societies.map((s) => ({ value: s.id, label: s.name }))
                  : [{ value: '', label: 'No societies registered yet' }]
              }
              required
            />
          )}
        </div>

        <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
          <Button variant="outline" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" isLoading={submitting}>
            Publish Poll
          </Button>
        </div>
      </form>
    </Modal>
  );
}
