import React, { useEffect, useState } from 'react';
import { Button, Input, Modal, Select } from '../../../shared/ui';
import { ROLE_LABELS } from '../../../shared/layout';
import type { SocietyDocument, UserDocument, UserRole } from '../../../shared/types';

export interface RoleSelectorModalProps {
  isOpen: boolean;
  onClose: () => void;
  targetUser: UserDocument | null;
  actorRole: UserRole;
  societies: SocietyDocument[];
  isSubmitting: boolean;
  onSubmit: (targetUid: string, role: UserRole, societyIds: string[]) => Promise<void>;
}

export function RoleSelectorModal({
  isOpen,
  onClose,
  targetUser,
  actorRole,
  societies,
  isSubmitting,
  onSubmit,
}: RoleSelectorModalProps) {
  const [role, setRole] = useState<UserRole>('student');
  const [societyText, setSocietyText] = useState('');
  const [selectedSocietyIds, setSelectedSocietyIds] = useState<string[]>([]);

  useEffect(() => {
    if (targetUser) {
      setRole(targetUser.role);
      setSelectedSocietyIds(targetUser.societyIds ?? []);
      setSocietyText((targetUser.societyIds ?? []).join(', '));
    }
  }, [targetUser]);

  if (!targetUser) return null;

  const isAdvisorActor = actorRole === 'advisor';
  const roleOptions: Array<{ value: UserRole; label: string; disabled?: boolean }> = [
    { value: 'student', label: ROLE_LABELS.student },
    { value: 'organizer', label: ROLE_LABELS.organizer },
    {
      value: 'advisor',
      label: ROLE_LABELS.advisor,
      disabled: isAdvisorActor,
    },
    {
      value: 'admin',
      label: ROLE_LABELS.admin,
      disabled: isAdvisorActor,
    },
  ];

  const toggleSociety = (id: string) => {
    setSelectedSocietyIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const manualIds = societyText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const mergedSocieties =
      societies.length > 0 ? Array.from(new Set([...selectedSocietyIds, ...manualIds])) : manualIds;

    await onSubmit(targetUser.uid, role, mergedSocieties);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Manage Role · ${targetUser.name}`}
      description={targetUser.email}
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5">
        <Select
          label="Institutional Role"
          value={role}
          onChange={(e) => setRole(e.target.value as UserRole)}
          options={roleOptions}
          hint={
            isAdvisorActor
              ? 'Faculty advisors can assign Student or Society Organizer roles.'
              : 'Administrators can assign any institutional role.'
          }
        />

        {societies.length > 0 && (
          <div className="space-y-2">
            <p className="text-sm font-medium text-slate-700">Assigned Societies</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-40 overflow-y-auto p-1">
              {societies.map((soc) => {
                const checked = selectedSocietyIds.includes(soc.id);
                return (
                  <label
                    key={soc.id}
                    className="flex items-center gap-2.5 rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleSociety(soc.id)}
                      className="h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-700"
                    />
                    <span className="truncate">{soc.name}</span>
                  </label>
                );
              })}
            </div>
          </div>
        )}

        <Input
          label="Society IDs (comma-separated)"
          value={societyText}
          onChange={(e) => setSocietyText(e.target.value)}
          placeholder="e.g. acm-chapter, robotics-club"
          hint="Used to authorize society event creation and management."
        />

        <div className="flex items-center justify-end gap-3 pt-2">
          <Button variant="outline" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" isLoading={isSubmitting}>
            Save Role Assignment
          </Button>
        </div>
      </form>
    </Modal>
  );
}
