import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  BarChart3,
  CalendarPlus,
  Lock,
  Plus,
  Search,
  Vote,
} from 'lucide-react';
import { useAuth } from '../../../shared/auth';
import { getReadableErrorMessage } from '../../../shared/firebase';
import { formatKarachiDateTime } from '../../../shared/utils';
import type { PollDocument } from '../../../shared/types';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ConfirmDialog,
  EmptyState,
  ErrorBanner,
  Spinner,
  useToast,
} from '../../../shared/ui';
import { CreatePollModal } from '../components/CreatePollModal';
import { PollVoteCard } from '../components/PollVoteCard';
import { usePolls } from '../hooks/usePolls';
import {
  canUserManagePoll,
  closePollEarly,
  computePollSummary,
  formatPollEligibilityLabel,
  getEffectivePollState,
  isUserEligibleForPoll,
} from '../services/pollService';

type PollsTab = 'open' | 'closed' | 'all' | 'manage';

export function PollsPage() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const { success, error: toastError } = useToast();

  const { polls, societies, myVotes, loading, error, reloadVotes } = usePolls(profile);

  const canCreatePoll =
    profile?.role === 'organizer' ||
    profile?.role === 'advisor' ||
    profile?.role === 'admin';

  const [activeTab, setActiveTab] = useState<PollsTab>('open');
  const [search, setSearch] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [closingPoll, setClosingPoll] = useState<PollDocument | null>(null);
  const [closingBusy, setClosingBusy] = useState(false);

  const societyMap = useMemo(
    () => new Map(societies.map((s) => [s.id, s])),
    [societies]
  );

  const managedPolls = useMemo(() => {
    if (!profile) return [];
    return polls.filter((p) => canUserManagePoll(p, profile));
  }, [polls, profile]);

  const filteredPolls = useMemo(() => {
    if (!profile) return [];
    const q = search.trim().toLowerCase();

    return polls.filter((poll) => {
      const state = getEffectivePollState(poll);
      const isManager = canUserManagePoll(poll, profile);
      const eligible = isUserEligibleForPoll(poll, profile);

      if (activeTab === 'manage') {
        if (!isManager) return false;
      } else if (activeTab === 'open') {
        if (state !== 'open') return false;
        if (!isManager && !eligible) return false;
      } else if (activeTab === 'closed') {
        if (state !== 'closed') return false;
        if (!isManager && !eligible) return false;
      } else {
        if (!isManager && !eligible) return false;
      }

      if (!q) return true;
      return (
        poll.question.toLowerCase().includes(q) ||
        (poll.description ?? '').toLowerCase().includes(q)
      );
    });
  }, [polls, profile, activeTab, search]);

  if (!profile) return null;

  const handleCloseEarly = async () => {
    if (!closingPoll) return;
    setClosingBusy(true);
    try {
      await closePollEarly(profile.uid, closingPoll);
      success('Poll closed', 'Voting has ended and final results are now locked.');
      setClosingPoll(null);
    } catch (err) {
      toastError('Could not close poll', getReadableErrorMessage(err));
    } finally {
      setClosingBusy(false);
    }
  };

  const handleCreateEventFromWinner = (poll: PollDocument) => {
    const summary = computePollSummary(poll, profile);
    const targetOption = summary.winningOption ?? summary.results[0];
    if (!targetOption) return;

    const params = new URLSearchParams();
    params.set('pollTitle', targetOption.title);
    const descParts = [
      targetOption.description,
      `Created from campus poll: "${poll.question}" (${targetOption.votes} votes, ${targetOption.percentage.toFixed(0)}%).`,
    ].filter(Boolean);
    params.set('pollDescription', descParts.join('\n\n'));
    if (poll.societyId) {
      params.set('pollSocietyId', poll.societyId);
    }
    navigate(`/events/new?${params.toString()}`);
  };

  const tabItems: Array<{ id: PollsTab; label: string }> = [
    { id: 'open', label: 'Open Polls' },
    { id: 'closed', label: 'Closed & Results' },
    { id: 'all', label: 'All Polls' },
    ...(canCreatePoll ? [{ id: 'manage' as const, label: 'Organizer Polls' }] : []),
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 font-display flex items-center gap-2">
            <Vote className="h-5 w-5 text-emerald-700" aria-hidden="true" />
            <span>Campus Polls & Surveys</span>
          </h2>
          <p className="text-sm text-slate-600 mt-0.5">
            Vote on upcoming society topics, workshop schedules, and student initiatives.
          </p>
        </div>

        {canCreatePoll && (
          <Button
            variant="primary"
            size="sm"
            leftIcon={<Plus className="h-4 w-4" />}
            onClick={() => setCreateOpen(true)}
          >
            Create Poll
          </Button>
        )}
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl overflow-x-auto">
          {tabItems.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3.5 py-2 text-xs sm:text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === tab.id
                  ? 'bg-white text-slate-900 shadow-xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-72">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search poll questions..."
            aria-label="Search polls"
            className="w-full min-h-[38px] rounded-lg border border-slate-300 bg-white pl-9 pr-3.5 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
          />
        </div>
      </div>

      {error ? (
        <div className="space-y-3">
          <ErrorBanner title="Could not load polls" message={error} />
          {error.toLowerCase().includes('access denied') && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-950 space-y-1">
              <p className="font-semibold">Firestore Rules Update Required</p>
              <p>
                Your Firebase project has not yet received the updated <code className="font-mono">firestore.rules</code> for Polls & Surveys. Run <code className="font-mono">firebase deploy --only firestore:rules</code> and refresh this page.
              </p>
            </div>
          )}
        </div>
      ) : loading ? (
        <Card>
          <CardContent className="p-12 flex justify-center">
            <Spinner label="Loading campus polls..." />
          </CardContent>
        </Card>
      ) : activeTab === 'manage' && canCreatePoll ? (
        managedPolls.length === 0 ? (
          <Card>
            <CardContent className="p-6">
              <EmptyState
                icon={<Vote className="h-8 w-8" />}
                title="No polls created yet"
                description="Create a poll to collect student preferences and launch an event from the winning option."
                actionLabel="Create First Poll"
                onAction={() => setCreateOpen(true)}
              />
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-4">
            {filteredPolls.map((poll) => {
              const summary = computePollSummary(poll, profile);
              const hostName = poll.societyId
                ? societyMap.get(poll.societyId)?.name ?? poll.societyId
                : 'General Campus';

              return (
                <Card key={poll.id}>
                  <CardHeader className="flex-col lg:flex-row lg:items-start justify-between gap-4">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span
                          className={`font-semibold ${
                            summary.effectiveState === 'open'
                              ? 'text-emerald-700'
                              : summary.effectiveState === 'scheduled'
                                ? 'text-amber-700'
                                : 'text-slate-600'
                          }`}
                        >
                          {summary.effectiveState === 'open'
                            ? 'Open'
                            : summary.effectiveState === 'scheduled'
                              ? 'Scheduled'
                              : 'Closed'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{hostName}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">{summary.totalVotes} votes</span>
                        <span aria-hidden="true">·</span>
                        <span>Closes {formatKarachiDateTime(poll.closeAt)} PKT</span>
                      </div>

                      <CardTitle className="text-base sm:text-lg">{poll.question}</CardTitle>
                      <CardDescription>
                        Eligibility: {formatPollEligibilityLabel(poll, societyMap)} ·{' '}
                        {poll.resultsVisibility === 'live'
                          ? 'Live results visible'
                          : 'Results hidden until close'}
                      </CardDescription>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <Link to={`/polls/${poll.id}/results`}>
                        <Button
                          variant="outline"
                          size="sm"
                          leftIcon={<BarChart3 className="h-3.5 w-3.5" />}
                        >
                          View Results
                        </Button>
                      </Link>

                      {summary.effectiveState === 'open' && (
                        <Button
                          variant="outline"
                          size="sm"
                          leftIcon={<Lock className="h-3.5 w-3.5" />}
                          onClick={() => setClosingPoll(poll)}
                        >
                          Close Early
                        </Button>
                      )}

                      <Button
                        variant="primary"
                        size="sm"
                        leftIcon={<CalendarPlus className="h-3.5 w-3.5" />}
                        onClick={() => handleCreateEventFromWinner(poll)}
                        disabled={!summary.winningOption && summary.totalVotes === 0}
                      >
                        Create Event from Winner
                      </Button>
                    </div>
                  </CardHeader>

                  <CardContent className="pt-0">
                    {summary.winningOption ? (
                      <div className="rounded-lg bg-emerald-50/70 border border-emerald-200 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-emerald-950">
                          {summary.effectiveState === 'closed' ? 'Winning Option:' : 'Current Leader:'}{' '}
                          <span className="font-semibold">{summary.winningOption.title}</span>
                          {summary.hasTie ? ' (Tied)' : ''}
                        </span>
                        <span className="font-mono font-semibold text-emerald-800 tabular-nums">
                          {summary.winningOption.votes} votes ({summary.winningOption.percentage.toFixed(1)}%)
                        </span>
                      </div>
                    ) : (
                      <div className="rounded-lg bg-slate-50 border border-slate-200 px-4 py-2.5 text-xs text-slate-600 flex items-center justify-between">
                        <span>No votes cast yet.</span>
                        <Link
                          to={`/polls/${poll.id}/results`}
                          className="font-semibold text-emerald-700 hover:text-emerald-800 inline-flex items-center gap-1"
                        >
                          <span>Open Ballot</span>
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </Link>
                      </div>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )
      ) : filteredPolls.length === 0 ? (
        <Card>
          <CardContent className="p-6">
            <EmptyState
              icon={<Vote className="h-8 w-8" />}
              title={
                activeTab === 'open'
                  ? 'No open polls right now'
                  : 'No polls match your filter'
              }
              description={
                activeTab === 'open'
                  ? 'Check back soon or switch to Closed & Results to inspect completed polls.'
                  : 'Clear your search query or switch poll tabs.'
              }
              actionLabel={
                search
                  ? 'Clear Search'
                  : activeTab !== 'all'
                    ? 'View All Polls'
                    : canCreatePoll
                      ? 'Create Poll'
                      : undefined
              }
              onAction={() => {
                if (search) {
                  setSearch('');
                } else if (activeTab !== 'all') {
                  setActiveTab('all');
                } else if (canCreatePoll) {
                  setCreateOpen(true);
                }
              }}
            />
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-5">
          {filteredPolls.map((poll) => (
            <PollVoteCard
              key={poll.id}
              poll={poll}
              user={profile}
              myVote={myVotes.get(poll.id) ?? null}
              societyMap={societyMap}
              onVoted={() => void reloadVotes()}
            />
          ))}
        </div>
      )}

      {canCreatePoll && (
        <CreatePollModal
          isOpen={createOpen}
          onClose={() => setCreateOpen(false)}
          actor={profile}
          societies={societies}
          onCreated={() => {
            setActiveTab('open');
          }}
        />
      )}

      <ConfirmDialog
        isOpen={Boolean(closingPoll)}
        onClose={() => setClosingPoll(null)}
        onConfirm={() => void handleCloseEarly()}
        title="Close Poll Early"
        description={
          closingPoll
            ? `Close "${closingPoll.question}" immediately? Students will no longer be able to vote or change their selection, and final results will become visible.`
            : ''
        }
        confirmLabel="Close Poll"
        variant="primary"
        isLoading={closingBusy}
      />
    </div>
  );
}
