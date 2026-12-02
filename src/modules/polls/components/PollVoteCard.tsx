import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, BarChart3, CheckCircle2, Clock, Lock } from 'lucide-react';
import { getReadableErrorMessage } from '../../../shared/firebase';
import { formatKarachiDateTime } from '../../../shared/utils';
import type {
  PollDocument,
  PollVoteDocument,
  SocietyDocument,
  UserDocument,
} from '../../../shared/types';
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle, useToast } from '../../../shared/ui';
import {
  castOrChangeVote,
  computePollSummary,
  formatPollEligibilityLabel,
  isUserEligibleForPoll,
} from '../services/pollService';

export interface PollVoteCardProps {
  poll: PollDocument;
  user: UserDocument;
  myVote: PollVoteDocument | null;
  societyMap: Map<string, SocietyDocument>;
  onVoted?: () => void;
  showResultsLink?: boolean;
}

export function PollVoteCard({
  poll,
  user,
  myVote,
  societyMap,
  onVoted,
  showResultsLink = true,
}: PollVoteCardProps) {
  const { success, error: toastError } = useToast();
  const [selectedOptionId, setSelectedOptionId] = useState(myVote?.optionId ?? '');
  const [comment, setComment] = useState(myVote?.comment ?? '');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setSelectedOptionId(myVote?.optionId ?? '');
    setComment(myVote?.comment ?? '');
  }, [myVote?.optionId, myVote?.comment, poll.id]);

  const summary = computePollSummary(poll, user);
  const eligible = isUserEligibleForPoll(poll, user);
  const hostSociety = poll.societyId ? societyMap.get(poll.societyId)?.name : undefined;
  const eligibilityLabel = formatPollEligibilityLabel(poll, societyMap);

  const hasChangedOption = Boolean(myVote && selectedOptionId && myVote.optionId !== selectedOptionId);
  const hasChangedComment = Boolean(myVote && (myVote.comment ?? '') !== comment.trim());
  const isUnchangedExisting = Boolean(myVote && !hasChangedOption && !hasChangedComment);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOptionId) {
      toastError('Select an option', 'Choose one of the poll options before submitting.');
      return;
    }

    setSubmitting(true);
    try {
      const outcome = await castOrChangeVote(poll.id, user, {
        optionId: selectedOptionId,
        comment,
      });
      if (outcome === 'created') {
        success('Vote recorded', 'Your vote has been counted.');
      } else if (outcome === 'changed') {
        success('Vote updated', 'Your selection has been moved to the new option.');
      } else {
        success('Comment updated', 'Your vote comment has been updated.');
      }
      onVoted?.();
    } catch (err) {
      toastError('Vote could not be saved', getReadableErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Card>
      <CardHeader className="flex-col sm:flex-row sm:items-start justify-between gap-3">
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
                ? 'Open for Voting'
                : summary.effectiveState === 'scheduled'
                  ? 'Scheduled'
                  : 'Closed'}
            </span>
            <span aria-hidden="true">·</span>
            <span>{hostSociety ?? 'Campus Wide'}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{summary.totalVotes} votes</span>
          </div>

          <CardTitle className="text-base sm:text-lg">{poll.question}</CardTitle>
          {poll.description && (
            <CardDescription className="text-sm text-slate-600">
              {poll.description}
            </CardDescription>
          )}
        </div>

        {showResultsLink && (
          <Link
            to={`/polls/${poll.id}/results`}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 hover:text-emerald-800 whitespace-nowrap shrink-0"
          >
            <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Results</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        )}
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
          <span className="inline-flex items-center gap-1.5">
            <Clock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
            <span>
              Closes {formatKarachiDateTime(poll.closeAt)} PKT
            </span>
          </span>
          <span aria-hidden="true">·</span>
          <span>Eligibility: {eligibilityLabel}</span>
          <span aria-hidden="true">·</span>
          <span>
            {poll.resultsVisibility === 'live'
              ? 'Live results enabled'
              : 'Results reveal after closing'}
          </span>
        </div>

        {!eligible && (
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600 flex items-center gap-2">
            <Lock className="h-4 w-4 text-slate-500 shrink-0" aria-hidden="true" />
            <span>You are not in the eligible group for this poll ({eligibilityLabel}).</span>
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div className="space-y-2.5" role="radiogroup" aria-label={poll.question}>
            {poll.options.map((opt) => {
              const isSelected = selectedOptionId === opt.id;
              const isCurrentSaved = myVote?.optionId === opt.id;
              const disabled = !summary.canVoteNow || submitting;
              const optResult = summary.results.find((r) => r.optionId === opt.id);

              return (
                <label
                  key={opt.id}
                  className={`block rounded-lg border px-4 py-3 transition-colors ${
                    disabled ? 'cursor-default' : 'cursor-pointer'
                  } ${
                    isSelected
                      ? 'border-emerald-700 bg-emerald-50/60'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <input
                        type="radio"
                        name={`poll-${poll.id}`}
                        value={opt.id}
                        checked={isSelected}
                        disabled={disabled}
                        onChange={() => setSelectedOptionId(opt.id)}
                        className="mt-0.5 h-4 w-4 border-slate-300 text-emerald-700 focus:ring-emerald-700"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900">
                          {opt.title}
                          {isCurrentSaved && (
                            <span className="ml-2 text-xs font-medium text-emerald-700">
                              (Your vote)
                            </span>
                          )}
                        </p>
                        {opt.description && (
                          <p className="mt-0.5 text-xs text-slate-600">{opt.description}</p>
                        )}
                      </div>
                    </div>

                    {summary.canViewResults && optResult && (
                      <span className="font-mono text-xs text-slate-600 tabular-nums shrink-0">
                        {optResult.percentage.toFixed(0)}% ({optResult.votes})
                      </span>
                    )}
                  </div>
                </label>
              );
            })}
          </div>

          {summary.canVoteNow && (
            <div className="space-y-2">
              <label
                htmlFor={`vote-comment-${poll.id}`}
                className="block text-xs font-medium text-slate-700"
              >
                Optional Comment (Private to Admin)
              </label>
              <textarea
                id={`vote-comment-${poll.id}`}
                rows={2}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                maxLength={600}
                placeholder="Share a brief suggestion or reason for your choice..."
                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700"
              />
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            {myVote ? (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-800">
                <CheckCircle2 className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                <span>
                  {summary.canVoteNow
                    ? 'Vote recorded. You can change your choice before the poll closes.'
                    : 'Your vote was recorded.'}
                </span>
              </span>
            ) : (
              <span className="text-xs text-slate-500">
                {summary.canVoteNow
                  ? 'One vote per student. Individual choices stay private.'
                  : summary.effectiveState === 'scheduled'
                    ? `Voting opens ${formatKarachiDateTime(poll.startAt)} PKT.`
                    : 'Voting is closed.'}
              </span>
            )}

            {summary.canVoteNow && (
              <Button
                type="submit"
                variant="primary"
                size="sm"
                isLoading={submitting}
                disabled={!selectedOptionId || isUnchangedExisting}
              >
                {myVote ? 'Update Vote' : 'Cast Vote'}
              </Button>
            )}
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
