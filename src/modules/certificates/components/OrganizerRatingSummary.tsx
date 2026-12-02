import React from 'react';
import { Download, MessageSquareQuote, Star } from 'lucide-react';
import { formatKarachiDateTime } from '../../../shared/utils';
import type { FeedbackDocument } from '../../../shared/types';
import { Button, EmptyState } from '../../../shared/ui';
import type { RatingSummaryStats } from '../types';
import { exportFeedbackCsv } from '../services/certificateService';
import { StarRatingDisplay } from './StarRatingInput';

interface OrganizerRatingSummaryProps {
  eventTitle: string;
  feedbackList: FeedbackDocument[];
  summary: RatingSummaryStats;
  checkedInCount?: number;
}

export function OrganizerRatingSummary({
  eventTitle,
  feedbackList,
  summary,
  checkedInCount,
}: OrganizerRatingSummaryProps) {
  const responseRate =
    checkedInCount && checkedInCount > 0
      ? Math.min(100, Math.round((summary.totalResponses / checkedInCount) * 100))
      : null;

  if (feedbackList.length === 0) {
    return (
      <EmptyState
        icon={<MessageSquareQuote className="h-6 w-6" />}
        title="No attendee feedback yet"
        description="Once checked-in participants rate the event after completion, the rating breakdown and comments will appear here."
      />
    );
  }

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center rounded-xl border border-slate-200 bg-slate-50/70 p-5">
        <div className="md:col-span-4 space-y-1.5">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Overall Rating
          </p>
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-bold text-slate-900 font-display tabular-nums">
              {summary.averageRating.toFixed(1)}
            </span>
            <span className="text-sm text-slate-500 font-mono">/ 5.0</span>
          </div>
          <StarRatingDisplay rating={summary.averageRating} />
          <p className="text-xs text-slate-600 tabular-nums pt-1">
            {summary.totalResponses} response{summary.totalResponses === 1 ? '' : 's'}
            {responseRate !== null ? ` · ${responseRate}% of checked-in attendees` : ''}
          </p>
        </div>

        <div className="md:col-span-8 space-y-2">
          {([5, 4, 3, 2, 1] as const).map((star) => {
            const count = summary.distribution[star];
            const pct =
              summary.totalResponses > 0
                ? Math.round((count / summary.totalResponses) * 100)
                : 0;
            return (
              <div key={star} className="flex items-center gap-3 text-xs">
                <span className="w-10 inline-flex items-center gap-1 font-mono font-semibold text-slate-700 tabular-nums shrink-0">
                  {star}
                  <Star className="h-3 w-3 fill-amber-400 text-amber-500" aria-hidden="true" />
                </span>
                <div className="flex-1 h-2.5 rounded-full bg-slate-200 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-emerald-700 transition-all"
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <span className="w-16 text-right font-mono text-slate-600 tabular-nums shrink-0">
                  {count} ({pct}%)
                </span>
              </div>
            );
          })}
        </div>
      </div>

      <div className="flex items-center justify-between gap-3">
        <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
          Participant Comments ({feedbackList.length})
        </p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          leftIcon={<Download className="h-3.5 w-3.5" />}
          onClick={() => exportFeedbackCsv(eventTitle, feedbackList)}
        >
          Export Feedback CSV
        </Button>
      </div>

      <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
        {feedbackList.map((item) => (
          <div key={item.uid} className="p-4 space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <StarRatingDisplay rating={item.rating} />
                <span className="text-xs font-semibold text-slate-900">
                  {item.isAnonymous ? 'Anonymous Participant' : item.attendeeName ?? 'Participant'}
                </span>
                {item.attendeeDepartment && (
                  <>
                    <span className="text-slate-300" aria-hidden="true">·</span>
                    <span className="text-xs text-slate-500">{item.attendeeDepartment}</span>
                  </>
                )}
              </div>
              <span className="text-xs font-mono text-slate-400 tabular-nums">
                {item.createdAt ? `${formatKarachiDateTime(item.createdAt)} PKT` : ''}
              </span>
            </div>
            <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
              {item.comment}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}
