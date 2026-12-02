import React, { useState } from 'react';
import { Button, Modal } from '../../../shared/ui';
import type { EventDocument } from '../../../shared/types';

export interface ReviewEventModalProps {
  isOpen: boolean;
  onClose: () => void;
  event: EventDocument | null;
  decision: 'approved' | 'draft' | 'cancelled';
  isSubmitting: boolean;
  onConfirm: (comment: string) => Promise<void>;
}

const DECISION_COPY: Record<
  'approved' | 'draft' | 'cancelled',
  { title: string; subtitle: string; buttonLabel: string; variant: 'primary' | 'secondary' | 'danger'; requireComment: boolean }
> = {
  approved: {
    title: 'Approve Event Proposal',
    subtitle: 'Approving allows the organizer to publish this event to campus students.',
    buttonLabel: 'Approve Event',
    variant: 'primary',
    requireComment: false,
  },
  draft: {
    title: 'Return Event for Revision',
    subtitle: 'Provide clear feedback so the organizer can adjust and resubmit.',
    buttonLabel: 'Return to Draft',
    variant: 'secondary',
    requireComment: true,
  },
  cancelled: {
    title: 'Reject & Cancel Event',
    subtitle: 'Cancelling closes this proposal permanently.',
    buttonLabel: 'Reject & Cancel',
    variant: 'danger',
    requireComment: true,
  },
};

export function ReviewEventModal({
  isOpen,
  onClose,
  event,
  decision,
  isSubmitting,
  onConfirm,
}: ReviewEventModalProps) {
  const [comment, setComment] = useState('');
  if (!event) return null;

  const copy = DECISION_COPY[decision];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onConfirm(comment);
    setComment('');
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={`${copy.title} · ${event.title}`} description={copy.subtitle}>
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div className="space-y-1.5">
          <label className="block text-sm font-medium text-slate-700">
            Review Comment {copy.requireComment ? '(Required)' : '(Optional)'}
          </label>
          <textarea
            rows={4}
            required={copy.requireComment}
            maxLength={1000}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder={
              decision === 'approved'
                ? 'Optional guidance or room setup notes for the organizer...'
                : 'Specify what needs to be revised (venue, capacity, description, schedule)...'
            }
            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
          />
        </div>

        <div className="flex justify-end gap-3 pt-2">
          <Button variant="outline" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button type="submit" variant={copy.variant} isLoading={isSubmitting}>
            {copy.buttonLabel}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
