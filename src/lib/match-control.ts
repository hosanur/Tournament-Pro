import type {
  Match,
  MatchEvent,
  MatchEventType,
  MatchPeriod,
  MatchStatistics,
  Team,
} from '@/types';

export type ClockAction =
  | 'start'
  | 'pause'
  | 'resume'
  | 'half_time'
  | 'second_half'
  | 'full_time'
  | 'cancel';

export const CLOCK_ACTION_LABELS: Record<ClockAction, string> = {
  start: 'Start match',
  pause: 'Pause clock',
  resume: 'Resume clock',
  half_time: 'Half-time',
  second_half: 'Start second half',
  full_time: 'Full-time',
  cancel: 'Cancel match',
};

export const PERIOD_LABELS: Record<MatchPeriod, string> = {
  pre: 'Not started',
  first_half: 'First half',
  half_time: 'Half-time',
  second_half: 'Second half',
  full_time: 'Full-time',
  cancelled: 'Cancelled',
};

export const EVENT_TYPE_LABELS: Record<MatchEventType, string> = {
  goal: 'Goal',
  own_goal: 'Own goal',
  penalty_goal: 'Penalty goal',
  yellow_card: 'Yellow card',
  red_card: 'Red card',
  substitution: 'Substitution',
};

export interface ClockState {
  status: Match['status'];
  period: MatchPeriod;
  clockRunning: boolean;
}

/** Mirrors the transition rules in the operate_match_clock RPC. */
export function canRunClockAction(match: ClockState, action: ClockAction): boolean {
  const { status, period, clockRunning } = match;
  switch (action) {
    case 'start':
      return status === 'scheduled' && period === 'pre';
    case 'pause':
      return status === 'live' && clockRunning && ['first_half', 'second_half'].includes(period);
    case 'resume':
      return status === 'live' && !clockRunning && ['first_half', 'second_half'].includes(period);
    case 'half_time':
      return status === 'live' && period === 'first_half';
    case 'second_half':
      return status === 'live' && period === 'half_time';
    case 'full_time':
      return status === 'live' && period === 'second_half';
    case 'cancel':
      return status === 'scheduled' || status === 'live';
  }
}

export function clockSecondsNow(match: Pick<Match, 'clockSeconds' | 'clockRunning' | 'clockStartedAt'>, now = Date.now()): number {
  if (!match.clockRunning || !match.clockStartedAt) return match.clockSeconds;
  const started = new Date(match.clockStartedAt).getTime();
  if (!Number.isFinite(started)) return match.clockSeconds;
  return Math.max(match.clockSeconds, match.clockSeconds + Math.floor((now - started) / 1000));
}

export function formatClock(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(safe / 60);
  const remainder = safe % 60;
  return `${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`;
}

/** Football-style minute label; a partial minute rounds up (45:07 → 46'). */
export function formatEventMinute(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const minute = Math.floor(safe / 60) + (safe % 60 > 0 ? 1 : 0);
  return `${minute}'`;
}

export interface Score {
  scoreA: number;
  scoreB: number;
}

/** Scores are always derived from the event ledger, never typed by hand. */
export function scoreFromEvents(
  events: readonly MatchEvent[],
  match: Pick<Match, 'teamAId' | 'teamBId'>,
): Score {
  const score: Score = { scoreA: 0, scoreB: 0 };
  const goals = new Set<MatchEventType>(['goal', 'penalty_goal', 'own_goal']);
  events.forEach((event) => {
    if (!goals.has(event.type)) return;
    const creditedTeam = event.type === 'own_goal'
      ? (event.teamId === match.teamAId ? match.teamBId : match.teamAId)
      : event.teamId;
    if (creditedTeam === match.teamAId) score.scoreA += 1;
    else if (creditedTeam === match.teamBId) score.scoreB += 1;
  });
  return score;
}

export interface TeamStats {
  goalsFor: number;
  goalsAgainst: number;
  ownGoals: number;
  penaltyGoals: number;
  yellowCards: number;
  redCards: number;
  substitutions: number;
}

function emptyStats(): TeamStats {
  return {
    goalsFor: 0,
    goalsAgainst: 0,
    ownGoals: 0,
    penaltyGoals: 0,
    yellowCards: 0,
    redCards: 0,
    substitutions: 0,
  };
}

/**
 * Mirrors the database recalculation: own goals count for the opponent and
 * against the scorer's team; all other goals credit the event's team.
 */
export function statisticsFromEvents(
  events: readonly MatchEvent[],
  teams: readonly Pick<Team, 'id'>[],
  match: Pick<Match, 'teamAId' | 'teamBId'>,
): Record<string, TeamStats> {
  const result: Record<string, TeamStats> = {};
  const ids = [...new Set([
    ...teams.map((team) => team.id),
    ...[match.teamAId, match.teamBId].filter((id): id is string => Boolean(id)),
  ])];
  ids.forEach((id) => { result[id] = emptyStats(); });

  const opponentOf = (teamId: string): string | undefined =>
    teamId === match.teamAId ? match.teamBId : (teamId === match.teamBId ? match.teamAId : undefined);

  events.forEach((event) => {
    const forRow = result[event.teamId];
    if (!forRow) return;
    const opponentId = opponentOf(event.teamId);
    const againstRow = opponentId ? result[opponentId] : undefined;

    if (event.type === 'goal') {
      forRow.goalsFor += 1;
      if (againstRow) againstRow.goalsAgainst += 1;
    } else if (event.type === 'penalty_goal') {
      forRow.goalsFor += 1;
      forRow.penaltyGoals += 1;
      if (againstRow) againstRow.goalsAgainst += 1;
    } else if (event.type === 'own_goal') {
      forRow.ownGoals += 1;
      forRow.goalsAgainst += 1;
      if (againstRow) againstRow.goalsFor += 1;
    } else if (event.type === 'yellow_card') {
      forRow.yellowCards += 1;
    } else if (event.type === 'red_card') {
      forRow.redCards += 1;
    } else if (event.type === 'substitution') {
      forRow.substitutions += 1;
    }
  });
  return result;
}

export function statisticsFromRows(rows: readonly MatchStatistics[]): Record<string, TeamStats> {
  const result: Record<string, TeamStats> = {};
  rows.forEach((row) => {
    result[row.teamId] = {
      goalsFor: row.goalsFor,
      goalsAgainst: row.goalsAgainst,
      ownGoals: row.ownGoals,
      penaltyGoals: row.penaltyGoals,
      yellowCards: row.yellowCards,
      redCards: row.redCards,
      substitutions: row.substitutions,
    };
  });
  return result;
}

export interface EventSignature {
  type: MatchEventType;
  teamId: string;
  playerId?: string;
  relatedPlayerId?: string;
  matchSecond: number;
}

export function isDuplicateEvent(first: EventSignature, second: EventSignature): boolean {
  return (
    first.type === second.type &&
    first.teamId === second.teamId &&
    (first.playerId ?? '') === (second.playerId ?? '') &&
    (first.relatedPlayerId ?? '') === (second.relatedPlayerId ?? '') &&
    first.matchSecond === second.matchSecond
  );
}

export function isGoalEvent(type: MatchEventType): boolean {
  return type === 'goal' || type === 'penalty_goal' || type === 'own_goal';
}

/** Every event needs a primary player; substitutions also need an incoming player. */
export function requiresRelatedPlayer(type: MatchEventType): boolean {
  return type === 'substitution';
}
