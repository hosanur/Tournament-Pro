import type { Match } from '@/types';

export type MatchAction = 'start' | 'score' | 'complete' | 'cancel';

export const MATCH_STATUS_LABELS: Record<Match['status'], string> = {
  scheduled: 'Scheduled',
  live: 'Live now',
  completed: 'Final',
  cancelled: 'Cancelled',
};

/** Mirrors the transition rules enforced by the operate_match RPC. */
export const MATCH_ACTIONS: Record<Match['status'], readonly MatchAction[]> = {
  scheduled: ['start', 'cancel'],
  live: ['score', 'complete', 'cancel'],
  completed: [],
  cancelled: [],
};

export function canOperateMatch(status: Match['status'], action: MatchAction): boolean {
  return MATCH_ACTIONS[status].includes(action);
}

export function formatScore(match: Pick<Match, 'scoreA' | 'scoreB'>): string {
  if (match.scoreA === null || match.scoreB === null) return '– : –';
  return `${match.scoreA} : ${match.scoreB}`;
}

export function scoreFromMatch(match: Pick<Match, 'scoreA' | 'scoreB'>): { scoreA: number; scoreB: number } {
  return { scoreA: match.scoreA ?? 0, scoreB: match.scoreB ?? 0 };
}
