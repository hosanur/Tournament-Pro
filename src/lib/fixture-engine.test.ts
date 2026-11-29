import { describe, expect, it } from 'vitest';
import {
  buildFixturePlan,
  buildKnockout,
  computeStandings,
  createAssignments,
  distributeIntoGroups,
  normalizeConfig,
  qualifyFromStandings,
  roundRobinPairs,
  seededShuffle,
  validateFixturePlan,
  type FixtureConfig,
  type PlannedFixture,
} from './fixture-engine';
import type { Fixture, Match, Team } from '@/types';

function makeTeams(count: number): Team[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `team-${String(index + 1).padStart(2, '0')}`,
    name: `Team ${index + 1}`,
  })) as Team[];
}

function config(overrides: Partial<FixtureConfig> = {}): FixtureConfig {
  return normalizeConfig({
    format: 'league',
    startTime: '2026-12-01T09:00:00.000Z',
    venue: 'Main Court',
    drawSeed: 'test-seed',
    ...overrides,
  });
}

describe('fixture engine calculations', () => {
  it('creates a reproducible random draw', () => {
    const ids = makeTeams(32).map((team) => team.id);
    expect(seededShuffle(ids, 'alpha')).toEqual(seededShuffle(ids, 'alpha'));
    expect(seededShuffle(ids, 'alpha')).not.toEqual(seededShuffle(ids, 'beta'));
  });

  it('keeps group sizes inside the configured maximum', () => {
    const groups = distributeIntoGroups(makeTeams(40).map((team) => team.id), 6);
    expect(Object.values(groups).map((ids) => ids.length)).toEqual([6, 6, 6, 6, 6, 5, 5]);
    expect(Object.values(groups).flat()).toHaveLength(40);
  });

  it('produces a complete single round robin and a complete double round robin', () => {
    const single = roundRobinPairs(['a', 'b', 'c', 'd']);
    expect(single).toHaveLength(3);
    expect(single.flat()).toHaveLength(6);

    const double = roundRobinPairs(['a', 'b', 'c', 'd'], 2);
    expect(double).toHaveLength(6);
    expect(double.flat()).toHaveLength(12);
    expect(double[3]).toEqual(double[0].map(([a, b]) => [b, a]));
  });

  it('handles odd group sizes with byes', () => {
    const rounds = roundRobinPairs(['a', 'b', 'c', 'd', 'e']);
    expect(rounds).toHaveLength(5);
    expect(rounds.flat()).toHaveLength(10);
    rounds.forEach((round) => expect(round).toHaveLength(2));
  });

  it('builds a 32-team league with every pair exactly once', () => {
    const teams = makeTeams(32);
    const plan = buildFixturePlan(teams, config(), createAssignments(teams, config()));
    expect(plan.fixtures).toHaveLength(496);
    const pairs = plan.fixtures.map((fixture) => [fixture.teamAId, fixture.teamBId].sort().join('|'));
    expect(new Set(pairs).size).toBe(496);
    expect(validateFixturePlan(plan.fixtures, [], config())).toEqual([]);
  });

  it('builds group fixtures for 40 teams with variable group sizes', () => {
    const teams = makeTeams(40);
    const cfg = config({ format: 'groups', groupSize: 6 });
    const assignments = createAssignments(teams, cfg);
    const plan = buildFixturePlan(teams, cfg, assignments);
    expect(plan.groups).toBe(7);
    expect(plan.fixtures.length).toBeGreaterThan(60);
    expect(new Set(Object.values(assignments)).size).toBe(7);
    expect(validateFixturePlan(plan.fixtures, [], cfg)).toEqual([]);
  });

  it('builds a 64-slot bracket for 40 teams with byes for top seeds', () => {
    const teams = makeTeams(40);
    const bracket = buildKnockout(teams, config());
    expect(bracket.bracketSize).toBe(64);
    expect(bracket.byes).toBe(24);
    const realFixtures = bracket.fixtures.filter((fixture) => fixture.publishable);
    // 8 first-round matches plus 12 second-round matches between byes are ready now;
    // the remaining rounds wait for winners.
    expect(realFixtures).toHaveLength(20);
    expect(bracket.fixtures.some((fixture) => !fixture.publishable)).toBe(true);
    expect(new Set(realFixtures.map((fixture) => fixture.key)).size).toBe(realFixtures.length);
    expect(validateFixturePlan(bracket.fixtures.map((fixture) => ({ ...fixture, scheduledAt: '2026-12-01T09:00:00.000Z' })), [], config())).toEqual([]);
  });

  it('honours manual knockout seeds and gives byes to the top seeds', () => {
    const teams = makeTeams(6);
    const cfg = config({ format: 'knockout' });
    const assignments = Object.fromEntries(teams.map((team, index) => [team.id, String(index + 1)]));
    const plan = buildFixturePlan(teams, cfg, assignments);
    const firstRound = plan.fixtures.filter((fixture) => fixture.publishable && fixture.roundNumber === 1);
    const secondRound = plan.fixtures.filter((fixture) => fixture.publishable && fixture.roundNumber === 2);
    expect(plan.byes).toBe(2);
    expect(firstRound.map((fixture) => [fixture.teamAId, fixture.teamBId])).toEqual([
      ['team-03', 'team-04'],
      ['team-05', 'team-06'],
    ]);
    expect(secondRound[0].teamAId).toBe('team-01');
    expect(secondRound[0].teamBId).toBe('team-02');
  });

  it('auto-qualifies the top two from each group and builds the knockout round', () => {
    const teams = makeTeams(16);
    const cfg = config({ format: 'groups_knockout', groupSize: 4, qualifiersPerGroup: 2 });
    const assignments = createAssignments(teams, cfg);
    const groupPlan = buildFixturePlan(teams, cfg, assignments);

    const fixtures: Fixture[] = groupPlan.fixtures.map((fixture, index) => ({
      id: `fixture-${index}`,
      tournamentId: 'tournament-1',
      title: fixture.title,
      stage: fixture.stage,
      scheduledAt: fixture.scheduledAt,
      venue: fixture.venue,
      status: 'scheduled',
      createdAt: fixture.scheduledAt,
      updatedAt: fixture.scheduledAt,
      teamAId: fixture.teamAId,
      teamBId: fixture.teamBId,
      groupLabel: fixture.groupLabel,
      roundNumber: fixture.roundNumber,
      matchMinutes: fixture.matchMinutes,
      key: fixture.key,
    }));

    const matches: Match[] = fixtures
      .filter((_, index) => index % 2 === 0)
      .map((fixture, index) => ({
        id: `match-${index}`,
        tournamentId: 'tournament-1',
        fixtureId: fixture.id,
        title: fixture.title,
        status: 'completed',
        scoreA: index % 3 === 0 ? 2 : 1,
        scoreB: index % 3 === 0 ? 0 : 1,
        teamA: fixture.teamAId ?? '',
        teamB: fixture.teamBId ?? '',
        teamAId: fixture.teamAId,
        teamBId: fixture.teamBId,
        period: 'full_time',
        clockSeconds: 0,
        clockRunning: false,
        version: 1,
        updatedAt: fixture.updatedAt,
      }));

    const standings = computeStandings(teams, fixtures, matches);
    expect(new Set(standings.map((row) => row.groupLabel)).size).toBe(4);
    const qualifiers = qualifyFromStandings(standings, 2);
    expect(qualifiers).toHaveLength(8);

    const knockoutPlan = buildFixturePlan(teams, cfg, assignments, qualifiers);
    const publishable = knockoutPlan.fixtures.filter((fixture) => fixture.publishable && fixture.stage.startsWith('Knockout'));
    expect(publishable).toHaveLength(4);
    expect(publishable.every((fixture) => qualifiers.some((team) => team.id === fixture.teamAId))).toBe(true);
  });

  it('rejects duplicate pairings and overlapping team schedules', () => {
    const cfg = config();
    const base = {
      stage: 'League',
      roundNumber: 1,
      title: 'Match',
      venue: 'Court A',
      matchMinutes: 90,
      publishable: true,
    } as const;
    const fixtures = [
      { ...base, key: 'a', teamAId: 't1', teamBId: 't2', teamA: 'One', teamB: 'Two', scheduledAt: '2026-12-01T09:00:00.000Z' },
      { ...base, key: 'b', teamAId: 't2', teamBId: 't1', teamA: 'Two', teamB: 'One', scheduledAt: '2026-12-01T10:00:00.000Z' },
      { ...base, key: 'c', teamAId: 't1', teamBId: 't3', teamA: 'One', teamB: 'Three', scheduledAt: '2026-12-01T09:30:00.000Z' },
    ] as PlannedFixture[];

    const issues = validateFixturePlan(fixtures, [], cfg);
    expect(issues.some((issue) => issue.code === 'duplicate-fixture')).toBe(true);
    expect(issues.some((issue) => issue.code === 'overlap')).toBe(true);
  });

  it('detects clashes with already published fixtures', () => {
    const cfg = config();
    const existing = [{
      id: 'published-1',
      tournamentId: 'tournament-1',
      title: 'Published match',
      stage: 'League',
      scheduledAt: '2026-12-01T09:00:00.000Z',
      venue: 'Court A',
      status: 'scheduled',
      createdAt: '2026-12-01T08:00:00.000Z',
      updatedAt: '2026-12-01T08:00:00.000Z',
      teamAId: 't1',
      teamBId: 't2',
      matchMinutes: 90,
    }] as Fixture[];
    const fixture = {
      key: 'new',
      title: 'New match',
      stage: 'League',
      roundNumber: 2,
      teamAId: 't1',
      teamBId: 't3',
      teamA: 'One',
      teamB: 'Three',
      scheduledAt: '2026-12-01T09:30:00.000Z',
      venue: 'Court B',
      matchMinutes: 90,
      publishable: true,
    } as PlannedFixture;

    const issues = validateFixturePlan([fixture], existing, cfg);
    expect(issues.some((issue) => issue.code === 'overlap' && issue.message.includes('published'))).toBe(true);
  });
});
