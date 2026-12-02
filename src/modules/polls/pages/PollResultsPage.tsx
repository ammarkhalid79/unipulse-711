import React, { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Award,
  BarChart3,
  CalendarPlus,
  Lock,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../../../shared/auth';
import { getReadableErrorMessage } from '../../../shared/firebase';
import { formatKarachiDateTime } from '../../../shared/utils';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ConfirmDialog,
  DataTable,
  ErrorBanner,
  PageLoader,
  useToast,
  type DataTableColumn,
} from '../../../shared/ui';
import type { PollVoteDocument } from '../../../shared/types';
import { PollVoteCard } from '../components/PollVoteCard';
import { usePollDetail } from '../hooks/usePolls';
import {
  canUserManagePoll,
  closePollEarly,
  computePollSummary,
  formatPollEligibilityLabel,
} from '../services/pollService';

export function PollResultsPage() {
  const { pollId } = useParams<{ pollId: string }>();
  const { profile } = useAuth();
  const navigate = useNavigate();
  const { success, error: toastError } = useToast();

  const { poll, myVote, allVotes, societies, loading, error } = usePollDetail(pollId, profile);

  const [closeModalOpen, setCloseModalOpen] = useState(false);
  const [closingBusy, setClosingBusy] = useState(false);

  const societyMap = useMemo(
    () => new Map(societies.map((s) => [s.id, s])),
    [societies]
  );

  if (!profile) return null;
  if (loading) return <PageLoader message="Loading poll and results..." />;

  if (error || !poll) {
    return (
      <div className="space-y-4">
        <Link to="/polls">
          <Button variant="outline" size="sm" leftIcon={<ArrowLeft className="h-4 w-4" />}>
            Back to Polls
          </Button>
        </Link>
        <ErrorBanner
          title="Poll unavailable"
          message={error || 'This poll does not exist or you do not have access to it.'}
        />
      </div>
    );
  }

  const summary = computePollSummary(poll, profile);
  const isManager = canUserManagePoll(poll, profile);
  const optionTitleMap = new Map(poll.options.map((o) => [o.id, o.title]));
  const maxVotes = Math.max(1, ...summary.results.map((r) => r.votes));

  const handleCloseEarly = async () => {
    setClosingBusy(true);
    try {
      await closePollEarly(profile.uid, poll);
      success('Poll closed', 'Voting has stopped and final results are locked.');
      setCloseModalOpen(false);
    } catch (err) {
      toastError('Could not close poll', getReadableErrorMessage(err));
    } finally {
      setClosingBusy(false);
    }
  };

  const handleCreateEventFromWinner = () => {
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

  const voteColumns: DataTableColumn<PollVoteDocument>[] = [
    {
      key: 'voter',
      header: 'Voter',
      render: (row) => (
        <div>
          <p className="font-medium text-slate-900">{row.voterName || row.uid}</p>
          <p className="text-xs text-slate-500">{row.voterDepartment || 'Campus Member'}</p>
        </div>
      ),
    },
    {
      key: 'choice',
      header: 'Selected Option',
      render: (row) => (
        <span className="font-medium text-emerald-800">
          {optionTitleMap.get(row.optionId) ?? row.optionId}
        </span>
      ),
    },
    {
      key: 'comment',
      header: 'Comment',
      render: (row) => (
        <span className="text-xs text-slate-600">{row.comment?.trim() || '—'}</span>
      ),
    },
    {
      key: 'updated',
      header: 'Voted At (PKT)',
      align: 'right',
      render: (row) => (
        <span className="font-mono text-xs text-slate-600 tabular-nums">
          {formatKarachiDateTime(row.updatedAt)}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link to="/polls">
          <Button variant="outline" size="sm" leftIcon={<ArrowLeft className="h-4 w-4" />}>
            Back to Polls
          </Button>
        </Link>

        {isManager && (
          <div className="flex flex-wrap items-center gap-2.5">
            {summary.effectiveState === 'open' && (
              <Button
                variant="outline"
                size="sm"
                leftIcon={<Lock className="h-4 w-4" />}
                onClick={() => setCloseModalOpen(true)}
              >
                Close Poll Early
              </Button>
            )}
            <Button
              variant="primary"
              size="sm"
              leftIcon={<CalendarPlus className="h-4 w-4" />}
              onClick={handleCreateEventFromWinner}
              disabled={!summary.winningOption && summary.totalVotes === 0}
            >
              Create Event from Winning Option
            </Button>
          </div>
        )}
      </div>

      {/* Results Breakdown & Bar Chart */}
      <Card>
        <CardHeader>
          <div className="space-y-1">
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
                  ? 'Poll Open'
                  : summary.effectiveState === 'scheduled'
                    ? 'Scheduled'
                    : 'Poll Closed'}
              </span>
              <span aria-hidden="true">·</span>
              <span>Created by {poll.createdByName}</span>
              <span aria-hidden="true">·</span>
              <span>{formatPollEligibilityLabel(poll, societyMap)}</span>
            </div>
            <CardTitle className="text-lg sm:text-xl flex items-center gap-2">
              <BarChart3 className="h-5 w-5 text-emerald-700 shrink-0" aria-hidden="true" />
              <span>{poll.question}</span>
            </CardTitle>
            {poll.description && <CardDescription>{poll.description}</CardDescription>}
          </div>
        </CardHeader>

        <CardContent className="space-y-6">
          {!summary.canViewResults ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-6 flex items-start gap-3.5 text-amber-950">
              <Lock className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-1">
                <p className="text-sm font-semibold">Results Hidden Until Poll Closes</p>
                <p className="text-xs text-amber-900">
                  The organizer configured this survey to reveal vote counts and winning options only after closing on{' '}
                  <span className="font-mono font-semibold">
                    {formatKarachiDateTime(poll.closeAt)} PKT
                  </span>
                  .
                </p>
              </div>
            </div>
          ) : (
            <>
              {/* Executive Metrics Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                  <p className="text-xs font-medium text-slate-500">Total Votes Cast</p>
                  <p className="mt-1 text-2xl font-bold text-slate-900 font-display tabular-nums">
                    {summary.totalVotes}
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:col-span-2">
                  <p className="text-xs font-medium text-slate-500 flex items-center gap-1.5">
                    <Award className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                    <span>
                      {summary.effectiveState === 'closed'
                        ? summary.hasTie
                          ? 'Tied Winning Option'
                          : 'Winning Option'
                        : summary.hasTie
                          ? 'Tied Leading Option'
                          : 'Leading Option'}
                    </span>
                  </p>
                  {summary.winningOption ? (
                    <div className="mt-1 flex flex-wrap items-baseline justify-between gap-2">
                      <p className="text-base sm:text-lg font-bold text-emerald-900 font-display">
                        {summary.winningOption.title}
                      </p>
                      <span className="font-mono text-sm font-semibold text-emerald-700 tabular-nums">
                        {summary.winningOption.votes} votes ({summary.winningOption.percentage.toFixed(1)}%)
                      </span>
                    </div>
                  ) : (
                    <p className="mt-1 text-sm text-slate-500">No votes cast yet.</p>
                  )}
                </div>
              </div>

              {/* Horizontal Bar Chart */}
              <div className="space-y-4">
                <h3 className="text-sm font-semibold text-slate-900">Vote Distribution</h3>
                <div className="space-y-3.5">
                  {summary.results.map((item) => {
                    const relativeWidth =
                      summary.totalVotes > 0
                        ? Math.max(2, (item.votes / maxVotes) * 100)
                        : 0;

                    return (
                      <div key={item.optionId} className="space-y-1.5">
                        <div className="flex items-baseline justify-between gap-4 text-sm">
                          <div className="min-w-0">
                            <span className="font-semibold text-slate-900">{item.title}</span>
                            {item.isWinner && (
                              <span className="ml-2 text-xs font-semibold text-emerald-700">
                                {summary.effectiveState === 'closed' ? '· Winner' : '· Leading'}
                              </span>
                            )}
                            {item.description && (
                              <p className="text-xs text-slate-500">{item.description}</p>
                            )}
                          </div>
                          <span className="font-mono text-xs font-semibold text-slate-700 tabular-nums shrink-0">
                            {item.votes} ({item.percentage.toFixed(1)}%)
                          </span>
                        </div>

                        <div className="h-3.5 w-full rounded-sm bg-slate-100 overflow-hidden">
                          <div
                            className={`h-full rounded-sm transition-all duration-300 ${
                              item.isWinner ? 'bg-emerald-700' : 'bg-slate-400'
                            }`}
                            style={{ width: `${item.votes > 0 ? relativeWidth : 0}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Live Ballot (for voting / updating choice while poll is open) */}
      {summary.effectiveState === 'open' && (
        <PollVoteCard
          poll={poll}
          user={profile}
          myVote={myVote}
          societyMap={societyMap}
          showResultsLink={false}
        />
      )}

      {/* Admin-Only Individual Choices Table */}
      {profile.role === 'admin' && (
        <Card>
          <CardHeader>
            <div>
              <CardTitle className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                <span>Individual Voter Choices (Admin Only)</span>
              </CardTitle>
              <CardDescription>
                Private audit view accessible strictly to System Administrators. Student voters cannot view other participants' selections.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            {allVotes.length === 0 ? (
              <p className="px-6 py-5 text-sm text-slate-500">No individual votes recorded yet.</p>
            ) : (
              <DataTable columns={voteColumns} data={allVotes} rowKey={(v) => v.uid} />
            )}
          </CardContent>
        </Card>
      )}

      <ConfirmDialog
        isOpen={closeModalOpen}
        onClose={() => setCloseModalOpen(false)}
        onConfirm={() => void handleCloseEarly()}
        title="Close Poll Early"
        description={`Close "${poll.question}" now? Students will no longer be able to vote or change their choice.`}
        confirmLabel="Close Poll"
        isLoading={closingBusy}
      />
    </div>
  );
}
