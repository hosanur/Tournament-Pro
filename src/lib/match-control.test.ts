import { describe, expect, it } from 'vitest';
import type { Match, MatchEvent, MatchEventType, Team } from '@/types';
import {
  canRunClockAction,
  clockSecondsNow,
  formatClock,
  formatEventMinute,
  isDuplicateEvent,
  scoreFromEvents,
  statisticsFromEvents,
  type ClockAction,
} from './match-control';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const P1 = '33333333-3333-4333-8333-333333333333';
const P2 = '44444444-4444-4444-8444-444444444444';

function match(patch: Partial<Match> = {}): Match {
  return {
    id: 'match-1',
    tournamentId: 'tournament-1',
    title: 'Final',
    status: 'scheduled',
    scoreA: null,
    scoreB: null,
    teamA: 'Alpha',
    teamB: 'Beta',
    teamAId: A,
    teamBId: B,
    period: 'pre',
    clockSeconds: 0,
    clockRunning: false,
    version: 1,
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    ...patch,
  };
}

function event(type: MatchEventType, teamId: string, matchSecond: number, playerId = P1, relatedPlayerId?: string): MatchEvent {
  return {
    id: `${type}-${teamId}-${matchSecond}`,
    matchId: 'match-1',
    tournamentId: 'tournament-1',
    type,
    teamId,
    ...(playerId ? { playerId } : {}),
    ...(relatedPlayerId ? { relatedPlayerId } : {}),
    matchSecond,
    note: '',
    operatorId: 'operator-1',
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    version: 1,
  };
}

const teams: Pick<Team, 'id'>[] = [{ id: A }, { id: B }];

describe('live clock', () => {
  it('allows only valid lifecycle transitions', () => {
    const pre = match({ status: 'scheduled', period: 'pre' });
    const firstHalf = match({ status: 'live', period: 'first_half', clockRunning: true });
    const paused = match({ status: 'live', period: 'first_half', clockRunning: false });
    const halfTime = match({ status: 'live', period: 'half_time', clockRunning: false });
    const secondHalf = match({ status: 'live', period: 'second_half', clockRunning: true });
    const final = match({ status: 'completed', period: 'full_time' });

    const allowed: Array<[typeof pre, ClockAction]> = [
      [pre, 'start'], [pre, 'cancel'], [firstHalf, 'pause'], [firstHalf, 'half_time'],
      [paused, 'resume'], [halfTime, 'second_half'], [secondHalf, 'full_time'], [secondHalf, 'cancel'],
    ];
    allowed.forEach(([state, action]) => expect(canRunClockAction(state, action)).toBe(true));

    expect(canRunClockAction(pre, 'pause')).toBe(false);
    expect(canRunClockAction(firstHalf, 'resume')).toBe(false);
    expect(canRunClockAction(firstHalf, 'second_half')).toBe(false);
    expect(canRunClockAction(secondHalf, 'half_time')).toBe(false);
    expect(canRunClockAction(final, 'full_time')).toBe(false);
  });

  it('adds elapsed wall-clock time only while running', () => {
    const startedAt = new Date('2026-01-01T00:00:00.000Z');
    expect(clockSecondsNow({ clockSeconds: 30, clockRunning: true, clockStartedAt: startedAt }, Date.parse('2026-01-01T00:01:07.900Z'))).toBe(97);
    expect(clockSecondsNow({ clockSeconds: 30, clockRunning: false, clockStartedAt: startedAt }, Date.parse('2026-01-01T00:01:07.900Z'))).toBe(30);
    expect(clockSecondsNow({ clockSeconds: 12, clockRunning: true }, Date.now())).toBe(12);
  });

  it('formats the running clock and football-style event minutes', () => {
    expect(formatClock(0)).toBe('00:00');
    expect(formatClock(305)).toBe('05:05');
    expect(formatClock(-4)).toBe('00:00');
    expect(formatEventMinute(0)).toBe("0'");
    expect(formatEventMinute(427)).toBe("8'");
    expect(formatEventMinute(420)).toBe("7'");
  });
});

describe('score and statistics recalculation', () => {
  it('credits own goals to the opposing team', () => {
    const events = [
      event('goal', A, 120),
      event('penalty_goal', B, 300),
      event('own_goal', A, 480),
    ];
    expect(scoreFromEvents(events, match())).toEqual({ scoreA: 1, scoreB: 2 });
  });

  it('rebuilds per-team statistics from scratch after edits and deletions', () => {
    const events = [
      event('goal', A, 120),
      event('penalty_goal', A, 300),
      event('own_goal', B, 480),
      event('yellow_card', A, 500, P2),
      event('red_card', B, 610, P2),
      event('substitution', A, 720, P1, P2),
    ];
    const stats = statisticsFromEvents(events, teams, match());
    expect(stats[A]).toEqual({
      goalsFor: 3,
      goalsAgainst: 0,
      ownGoals: 0,
      penaltyGoals: 1,
      yellowCards: 1,
      redCards: 0,
      substitutions: 1,
    });
    expect(stats[B]).toEqual({
      goalsFor: 0,
      goalsAgainst: 3,
      ownGoals: 1,
      penaltyGoals: 0,
      yellowCards: 0,
      redCards: 1,
      substitutions: 0,
    });

    const afterDelete = statisticsFromEvents(events.filter((item) => item.type !== 'own_goal'), teams, match());
    expect(afterDelete[A].goalsFor).toBe(2);
    expect(afterDelete[B].goalsFor).toBe(0);
    expect(afterDelete[A].goalsAgainst).toBe(0);
    expect(afterDelete[B].ownGoals).toBe(0);
  });
});

describe('duplicate protection', () => {
  it('detects identical event signatures and tolerates different ones', () => {
    const first = { type: 'goal' as const, teamId: A, playerId: P1, matchSecond: 120 };
    expect(isDuplicateEvent(first, { ...first })).toBe(true);
    expect(isDuplicateEvent(first, { ...first, matchSecond: 121 })).toBe(false);
    expect(isDuplicateEvent(first, { ...first, playerId: P2 })).toBe(false);
    expect(isDuplicateEvent(first, { ...first, teamId: B })).toBe(false);
    expect(isDuplicateEvent({ type: 'substitution', teamId: A, matchSecond: 10 }, { type: 'substitution', teamId: A, matchSecond: 10 })).toBe(true);
  });
});
