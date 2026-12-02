import React, { useState } from 'react';
import { Megaphone, Send, Users } from 'lucide-react';
import { getReadableErrorMessage } from '../../../shared/firebase';
import { formatKarachiDateTime } from '../../../shared/utils';
import type { EventDocument, UserDocument } from '../../../shared/types';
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
  Spinner,
  useToast,
} from '../../../shared/ui';
import { useEventAnnouncements } from '../hooks/useEventAnnouncements';
import { publishEventAnnouncement } from '../services/notificationService';
import { ANNOUNCEMENT_AUDIENCE_LABELS, type AnnouncementAudience } from '../types';

interface EventAnnouncementsPanelProps {
  event: EventDocument;
  user: UserDocument;
  canManage: boolean;
}

const AUDIENCE_OPTIONS: Array<{ value: AnnouncementAudience; label: string }> = [
  { value: 'all_active', label: 'All Confirmed & Waitlisted Registrants' },
  { value: 'confirmed', label: 'Confirmed Attendees Only' },
  { value: 'waitlisted', label: 'Waitlisted Applicants Only' },
];

export function EventAnnouncementsPanel({
  event,
  user,
  canManage,
}: EventAnnouncementsPanelProps) {
  const { success, error: toastError } = useToast();
  const { announcements, loading, error } = useEventAnnouncements(event.id);

  const [composerOpen, setComposerOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [targetAudience, setTargetAudience] = useState<AnnouncementAudience>('all_active');
  const [submitting, setSubmitting] = useState(false);

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const result = await publishEventAnnouncement(user, event, {
        title,
        message,
        targetAudience,
      });
      success(
        'Announcement published',
        `Delivered to ${result.recipientCount} ${
          result.recipientCount === 1 ? 'registrant' : 'registrants'
        }.`
      );
      setTitle('');
      setMessage('');
      setTargetAudience('all_active');
      setComposerOpen(false);
    } catch (err) {
      toastError('Failed to send announcement', getReadableErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Card>
      <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <CardTitle className="flex items-center gap-2">
            <Megaphone className="h-4 w-4 text-emerald-700" aria-hidden="true" />
            <span>Organizer Announcements</span>
          </CardTitle>
          <CardDescription>
            Important event updates and instructions shared with registered attendees.
          </CardDescription>
        </div>

        {canManage && (
          <Button
            type="button"
            variant={composerOpen ? 'outline' : 'primary'}
            size="sm"
            leftIcon={<Send className="h-3.5 w-3.5" />}
            onClick={() => setComposerOpen((prev) => !prev)}
          >
            {composerOpen ? 'Close Composer' : 'Post Announcement'}
          </Button>
        )}
      </CardHeader>

      <CardContent className="space-y-5">
        {canManage && composerOpen && (
          <form
            onSubmit={(e) => void handlePublish(e)}
            className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:p-5 space-y-4"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="Announcement Title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Venue gate & laptop setup instructions"
                maxLength={140}
                required
              />
              <Select
                label="Target Audience"
                value={targetAudience}
                onChange={(e) => setTargetAudience(e.target.value as AnnouncementAudience)}
                options={AUDIENCE_OPTIONS}
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="event-announcement-message"
                className="block text-sm font-medium text-slate-700"
              >
                Message
              </label>
              <textarea
                id="event-announcement-message"
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                rows={3}
                maxLength={2000}
                required
                placeholder="Share schedule reminders, check-in gate details, or required materials..."
                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
              />
              <p className="text-xs text-slate-500">
                Targeted registrants will also receive a real-time notification in their Notification Center.
              </p>
            </div>

            <div className="flex items-center justify-end gap-2.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setComposerOpen(false)}
                disabled={submitting}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                isLoading={submitting}
                leftIcon={<Send className="h-3.5 w-3.5" />}
              >
                Broadcast Announcement
              </Button>
            </div>
          </form>
        )}

        {error && <ErrorBanner title="Could not load announcements" message={error} />}

        {loading ? (
          <div className="py-4">
            <Spinner label="Loading announcements..." />
          </div>
        ) : announcements.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 px-5 py-6 text-center">
            <p className="text-sm font-medium text-slate-700">No announcements posted yet</p>
            <p className="mt-1 text-xs text-slate-500">
              {canManage
                ? 'Use "Post Announcement" above to notify confirmed or waitlisted registrants.'
                : 'Organizer updates for this event will appear here automatically.'}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
            {announcements.map((item) => (
              <article key={item.id} className="p-4 sm:p-5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-sm font-semibold text-slate-900">{item.title}</h4>
                  <span className="text-xs font-mono text-slate-500 tabular-nums">
                    {formatKarachiDateTime(item.createdAt)} PKT
                  </span>
                </div>

                <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                  {item.message}
                </p>

                <div className="flex flex-wrap items-center gap-2 pt-1 text-xs text-slate-500">
                  <span>Posted by {item.createdByName}</span>
                  <span aria-hidden="true">·</span>
                  <span>{ANNOUNCEMENT_AUDIENCE_LABELS[item.targetAudience]}</span>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <Users className="h-3 w-3 text-slate-400" aria-hidden="true" />
                    {item.recipientCount} notified
                  </span>
                </div>
              </article>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
