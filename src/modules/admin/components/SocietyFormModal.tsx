import React, { useEffect, useMemo, useState } from 'react';
import { Button, Input, Modal, Select } from '../../../shared/ui';
import { ROLE_LABELS } from '../../../shared/layout';
import type { SocietyDocument, UserDocument } from '../../../shared/types';
import { generateSocietyIdSlug } from '../services/adminService';
import type { SocietyFormInput } from '../types';

export interface SocietyFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  editingSociety: SocietyDocument | null;
  users: UserDocument[];
  currentAdminUid: string;
  isSubmitting: boolean;
  onSubmit: (input: SocietyFormInput, editingSocietyId?: string) => Promise<void>;
}

export function SocietyFormModal({
  isOpen,
  onClose,
  editingSociety,
  users,
  currentAdminUid,
  isSubmitting,
  onSubmit,
}: SocietyFormModalProps) {
  const [name, setName] = useState('');
  const [customId, setCustomId] = useState('');
  const [advisorUid, setAdvisorUid] = useState('');
  const [headUid, setHeadUid] = useState('');
  const [description, setDescription] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const advisorOptions = useMemo(() => {
    const advisorsFirst = [...users].sort((a, b) => {
      const score = (role: string) =>
        role === 'advisor' ? 0 : role === 'admin' ? 1 : 2;
      return score(a.role) - score(b.role) || a.name.localeCompare(b.name);
    });
    return advisorsFirst.map((u) => ({
      value: u.uid,
      label: `${u.name} (${ROLE_LABELS[u.role]} · ${u.department})`,
    }));
  }, [users]);

  const headOptions = useMemo(() => {
    const organizersFirst = [...users].sort((a, b) => {
      const score = (role: string) =>
        role === 'organizer' ? 0 : role === 'student' ? 1 : 2;
      return score(a.role) - score(b.role) || a.name.localeCompare(b.name);
    });
    return organizersFirst.map((u) => ({
      value: u.uid,
      label: `${u.name} (${ROLE_LABELS[u.role]} · ${u.department})`,
    }));
  }, [users]);

  useEffect(() => {
    if (!isOpen) return;
    setFormError(null);

    if (editingSociety) {
      setName(editingSociety.name);
      setCustomId(editingSociety.id);
      setAdvisorUid(editingSociety.advisorUid);
      setHeadUid(editingSociety.headUid);
      setDescription(editingSociety.description ?? '');
    } else {
      setName('');
      setCustomId('');
      const defaultAdvisor =
        users.find((u) => u.role === 'advisor')?.uid ?? currentAdminUid;
      const defaultHead =
        users.find((u) => u.role === 'organizer')?.uid ??
        users[0]?.uid ??
        currentAdminUid;
      setAdvisorUid(defaultAdvisor);
      setHeadUid(defaultHead);
      setDescription('');
    }
  }, [isOpen, editingSociety, users, currentAdminUid]);

  const effectiveSlug = editingSociety
    ? editingSociety.id
    : customId.trim() || (name.trim() ? generateSocietyIdSlug(name) : '');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (name.trim().length < 2) {
      setFormError('Society name must be at least 2 characters.');
      return;
    }
    if (!advisorUid) {
      setFormError('Select a Faculty Advisor.');
      return;
    }
    if (!headUid) {
      setFormError('Select a Society Head or Coordinator.');
      return;
    }

    try {
      await onSubmit(
        {
          id: editingSociety ? editingSociety.id : effectiveSlug,
          name: name.trim(),
          description: description.trim(),
          advisorUid,
          headUid,
        },
        editingSociety?.id
      );
      onClose();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save society.');
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={editingSociety ? `Edit Society · ${editingSociety.name}` : 'Create Campus Society'}
      description={
        editingSociety
          ? 'Update society details, assigned faculty advisor, or society coordinator.'
          : 'Register a new university club or academic chapter for campus events.'
      }
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        {formError && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800"
          >
            {formError}
          </div>
        )}

        <Input
          label="Society Name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. ACM Student Chapter"
          required
          minLength={2}
          maxLength={120}
        />

        {!editingSociety ? (
          <Input
            label="Society ID (Slug)"
            value={customId}
            onChange={(e) => setCustomId(e.target.value)}
            placeholder={name.trim() ? generateSocietyIdSlug(name) : 'e.g. acm-chapter'}
            hint="Letters, numbers, hyphens, or underscores only. Leave blank to auto-generate."
            maxLength={128}
          />
        ) : (
          <div className="space-y-1">
            <p className="text-sm font-medium text-slate-700">Society ID</p>
            <p className="font-mono text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5">
              {editingSociety.id}
            </p>
          </div>
        )}

        <Select
          label="Faculty Advisor"
          value={advisorUid}
          onChange={(e) => setAdvisorUid(e.target.value)}
          options={
            advisorOptions.length > 0
              ? advisorOptions
              : [{ value: currentAdminUid, label: 'Current Administrator' }]
          }
          required
        />

        <Select
          label="Society Head / Lead Organizer"
          value={headUid}
          onChange={(e) => setHeadUid(e.target.value)}
          options={
            headOptions.length > 0
              ? headOptions
              : [{ value: currentAdminUid, label: 'Current Administrator' }]
          }
          required
        />

        <div className="space-y-1.5">
          <label htmlFor="society-desc" className="block text-sm font-medium text-slate-700">
            Description (Optional)
          </label>
          <textarea
            id="society-desc"
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            maxLength={600}
            placeholder="Mission, focus areas, and student activities..."
            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
          />
        </div>

        <div className="flex items-center justify-end gap-3 pt-2">
          <Button variant="outline" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" isLoading={isSubmitting}>
            {editingSociety ? 'Save Changes' : 'Create Society'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
