import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Award,
  Ban,
  Bell,
  CalendarClock,
  Check,
  CheckCheck,
  Clock,
  Megaphone,
  Search,
  ShieldCheck,
  Ticket,
  Trash2,
  Vote,
} from 'lucide-react';
import { useAuth } from '../../../shared/auth';
import { getReadableErrorMessage } from '../../../shared/firebase';
import { formatKarachiDateTime } from '../../../shared/utils';
import type { NotificationDocument, NotificationType } from '../../../shared/types';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  ErrorBanner,
  PageLoader,
  useToast,
} from '../../../shared/ui';
import { useNotifications } from '../hooks/useNotifications';
import {
  deleteNotification,
  markAllNotificationsRead,
  markNotificationRead,
} from '../services/notificationService';
import { NOTIFICATION_TYPE_LABELS, type NotificationFilterTab } from '../types';

const FILTER_TABS: Array<{ id: NotificationFilterTab; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'unread', label: 'Unread' },
  { id: 'registration', label: 'Registrations & Waitlist' },
  { id: 'events', label: 'Event Updates' },
  { id: 'announcements', label: 'Announcements' },
];

function getNotificationIcon(type?: NotificationType) {
  switch (type) {
    case 'announcement':
      return Megaphone;
    case 'registration':
    case 'waitlist':
      return Ticket;
    case 'reschedule':
      return CalendarClock;
    case 'cancellation':
      return Ban;
    case 'event_status':
      return ShieldCheck;
    case 'reminder':
      return Clock;
    case 'certificate':
      return Award;
    case 'poll':
      return Vote;
    default:
      return Bell;
  }
}

function getNotificationAccentClass(type?: NotificationType): string {
  switch (type) {
    case 'cancellation':
      return 'bg-red-50 text-red-700 border-red-200';
    case 'reschedule':
    case 'waitlist':
      return 'bg-amber-50 text-amber-700 border-amber-200';
    case 'announcement':
    case 'registration':
    case 'event_status':
    case 'certificate':
    case 'poll':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200';
  }
}

export function NotificationsPage() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const { success, error: toastError } = useToast();
  const { notifications, unreadCount, loading, error } = useNotifications(profile?.uid);

  const [activeTab, setActiveTab] = useState<NotificationFilterTab>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);

  const summaryCounts = useMemo(() => {
    let announcements = 0;
    let updates = 0;
    for (const item of notifications) {
      if (item.type === 'announcement') announcements += 1;
      if (
        item.type === 'registration' ||
        item.type === 'waitlist' ||
        item.type === 'event_status' ||
        item.type === 'reschedule' ||
        item.type === 'cancellation'
      ) {
        updates += 1;
      }
    }
    return {
      total: notifications.length,
      unread: unreadCount,
      announcements,
      updates,
    };
  }, [notifications, unreadCount]);

  const filteredNotifications = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return notifications.filter((item) => {
      if (activeTab === 'unread' && item.read) return false;
      if (
        activeTab === 'registration' &&
        item.type !== 'registration' &&
        item.type !== 'waitlist'
      ) {
        return false;
      }
      if (
        activeTab === 'events' &&
        item.type !== 'event_status' &&
        item.type !== 'reschedule' &&
        item.type !== 'cancellation' &&
        item.type !== 'reminder'
      ) {
        return false;
      }
      if (activeTab === 'announcements' && item.type !== 'announcement') return false;

      if (!q) return true;
      const haystack = `${item.title ?? ''} ${item.message} ${item.senderName ?? ''}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [notifications, activeTab, searchTerm]);

  if (!profile) return null;
  if (loading) return <PageLoader message="Loading your notifications..." />;

  const handleToggleRead = async (item: NotificationDocument) => {
    setBusyId(item.id);
    try {
      await markNotificationRead(item.id, !item.read);
    } catch (err) {
      toastError('Could not update notification', getReadableErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkAllRead = async () => {
    if (unreadCount === 0) return;
    setMarkingAll(true);
    try {
      const updated = await markAllNotificationsRead(notifications);
      success('Inbox caught up', `Marked ${updated} notification${updated === 1 ? '' : 's'} as read.`);
    } catch (err) {
      toastError('Could not mark all as read', getReadableErrorMessage(err));
    } finally {
      setMarkingAll(false);
    }
  };

  const handleDelete = async (item: NotificationDocument) => {
    setBusyId(item.id);
    try {
      await deleteNotification(item.id);
      success('Notification removed');
    } catch (err) {
      toastError('Could not delete notification', getReadableErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const isManager =
    profile.role === 'organizer' || profile.role === 'advisor' || profile.role === 'admin';

  return (
    <div className="space-y-6">
      {/* 4-Column Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-5">
            <p className="text-xs font-medium text-slate-500">Total Notifications</p>
            <p className="mt-1.5 text-2xl font-bold text-slate-900 font-display tabular-nums">
              {summaryCounts.total}
            </p>
            <p className="mt-1 text-xs text-slate-500">Synced live across campus events</p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <p className="text-xs font-medium text-slate-500">Unread Alerts</p>
            <p className="mt-1.5 text-2xl font-bold text-emerald-700 font-display tabular-nums">
              {summaryCounts.unread}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {summaryCounts.unread === 0 ? 'All caught up' : 'Awaiting your review'}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <p className="text-xs font-medium text-slate-500">Organizer Announcements</p>
            <p className="mt-1.5 text-2xl font-bold text-slate-900 font-display tabular-nums">
              {summaryCounts.announcements}
            </p>
            <p className="mt-1 text-xs text-slate-500">Broadcasts from event hosts</p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <p className="text-xs font-medium text-slate-500">Registration & Schedule Updates</p>
            <p className="mt-1.5 text-2xl font-bold text-slate-900 font-display tabular-nums">
              {summaryCounts.updates}
            </p>
            <p className="mt-1 text-xs text-slate-500">Seats, waitlists & time changes</p>
          </CardContent>
        </Card>
      </div>

      {error && <ErrorBanner title="Could not load notifications" message={error} />}

      {/* Main Inbox Card */}
      <Card>
        <CardHeader className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Bell className="h-5 w-5 text-emerald-700" aria-hidden="true" />
              <span>Notification Center</span>
            </CardTitle>
            <CardDescription>
              Real-time alerts for registrations, waitlist promotions, event approvals, schedule changes, and organizer announcements.
            </CardDescription>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {isManager && (
              <Link to="/events">
                <Button variant="outline" size="sm" leftIcon={<Megaphone className="h-4 w-4" />}>
                  Broadcast on an Event
                </Button>
              </Link>
            )}
            <Button
              type="button"
              variant="primary"
              size="sm"
              disabled={unreadCount === 0}
              isLoading={markingAll}
              leftIcon={<CheckCheck className="h-4 w-4" />}
              onClick={() => void handleMarkAllRead()}
            >
              Mark All Read
            </Button>
          </div>
        </CardHeader>

        <CardContent className="space-y-5">
          {/* Filter Tabs & Search */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-4 border-b border-slate-100">
            <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Notification filters">
              {FILTER_TABS.map((tab) => {
                const isSelected = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => setActiveTab(tab.id)}
                    className={`min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      isSelected
                        ? 'bg-emerald-700 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {tab.label}
                    {tab.id === 'unread' && unreadCount > 0 ? ` (${unreadCount})` : ''}
                  </button>
                );
              })}
            </div>

            <div className="relative w-full md:w-64">
              <Search
                className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search notifications..."
                aria-label="Search notifications"
                className="w-full min-h-[38px] rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
              />
            </div>
          </div>

          {/* Notification Feed */}
          {filteredNotifications.length === 0 ? (
            <EmptyState
              icon={<Bell className="h-6 w-6" />}
              title={
                notifications.length === 0
                  ? 'No notifications yet'
                  : 'No notifications match this filter'
              }
              description={
                notifications.length === 0
                  ? 'When you register for events, get promoted from a waitlist, or receive organizer announcements, alerts will appear here immediately.'
                  : 'Try switching filter tabs or clearing your search query.'
              }
              actionLabel={notifications.length === 0 ? 'Browse Campus Events' : 'Reset Filters'}
              onAction={() => {
                if (notifications.length === 0) {
                  navigate('/events');
                } else {
                  setActiveTab('all');
                  setSearchTerm('');
                }
              }}
            />
          ) : (
            <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white overflow-hidden">
              {filteredNotifications.map((item) => {
                const Icon = getNotificationIcon(item.type);
                const typeLabel = item.type
                  ? NOTIFICATION_TYPE_LABELS[item.type] ?? 'Update'
                  : 'Update';
                const resolvedLink =
                  item.link || (item.eventId ? `/events/${item.eventId}` : undefined);

                return (
                  <div
                    key={item.id}
                    className={`p-4 sm:p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4 transition-colors ${
                      item.read ? 'bg-white' : 'bg-emerald-50/40'
                    }`}
                  >
                    <div className="flex items-start gap-3.5 min-w-0 flex-1">
                      <div
                        className={`h-9 w-9 rounded-lg border flex items-center justify-center shrink-0 mt-0.5 ${getNotificationAccentClass(
                          item.type
                        )}`}
                      >
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </div>

                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          {!item.read && (
                            <span
                              className="h-2 w-2 rounded-full bg-emerald-600 shrink-0"
                              aria-label="Unread notification"
                            />
                          )}
                          <span className="font-semibold text-slate-700">{typeLabel}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {formatKarachiDateTime(item.createdAt)} PKT
                          </span>
                          {item.senderName && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>From {item.senderName}</span>
                            </>
                          )}
                        </div>

                        {item.title && (
                          <p
                            className={`text-sm font-semibold text-slate-900 ${
                              item.read ? '' : 'text-slate-950'
                            }`}
                          >
                            {item.title}
                          </p>
                        )}

                        <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                          {item.message}
                        </p>

                        {resolvedLink && (
                          <div className="pt-1">
                            <Link
                              to={resolvedLink}
                              onClick={() => {
                                if (!item.read) {
                                  void markNotificationRead(item.id, true);
                                }
                              }}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-800 hover:underline"
                            >
                              <span>
                                {resolvedLink.endsWith('/ticket')
                                  ? 'View QR Ticket'
                                  : resolvedLink.startsWith('/polls/')
                                  ? 'Vote or View Poll'
                                  : resolvedLink.startsWith('/events/')
                                  ? 'Open Event'
                                  : 'Open Details'}
                              </span>
                              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                            </Link>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 sm:pt-0.5">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={busyId === item.id}
                        leftIcon={<Check className="h-3.5 w-3.5" />}
                        onClick={() => void handleToggleRead(item)}
                      >
                        {item.read ? 'Mark Unread' : 'Mark Read'}
                      </Button>
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() => void handleDelete(item)}
                        aria-label="Delete notification"
                        className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:text-red-700 hover:border-red-200 hover:bg-red-50 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
