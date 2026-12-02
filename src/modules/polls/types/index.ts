import type {
  PollDocument,
  PollEligibility,
  PollEligibilityMode,
  PollOption,
  PollResultsVisibility,
  PollStatus,
  PollVoteDocument,
  SocietyDocument,
} from '../../../shared/types';

export type {
  PollDocument,
  PollEligibility,
  PollEligibilityMode,
  PollOption,
  PollResultsVisibility,
  PollStatus,
  PollVoteDocument,
  SocietyDocument,
};

export const POLL_DEPARTMENTS = [
  'Computer Science',
  'Software Engineering',
  'Electrical Engineering',
  'Artificial Intelligence',
  'Data Science',
  'Business Administration',
  'Mathematics & Sciences',
] as const;

export const POLL_SEMESTERS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;

export interface PollOptionDraft {
  title: string;
  description: string;
}

export interface CreatePollInput {
  question: string;
  description: string;
  options: PollOptionDraft[];
  startTimeLocal: string; // Asia/Karachi "YYYY-MM-DDTHH:mm"
  closeTimeLocal: string; // Asia/Karachi "YYYY-MM-DDTHH:mm"
  resultsVisibility: PollResultsVisibility;
  societyId?: string;
  eligibility: PollEligibility;
}

export interface CastVoteInput {
  optionId: string;
  comment: string;
}

export type EffectivePollState = 'scheduled' | 'open' | 'closed';

export interface PollOptionResult {
  optionId: string;
  title: string;
  description: string;
  votes: number;
  percentage: number;
  isWinner: boolean;
}

export interface PollComputedSummary {
  effectiveState: EffectivePollState;
  canVoteNow: boolean;
  canViewResults: boolean;
  totalVotes: number;
  results: PollOptionResult[];
  winningOption: PollOptionResult | null;
  hasTie: boolean;
}
