import type { Fixture, Match, Team } from '@/types';

export type FixtureFormat = 'league' | 'groups' | 'groups_knockout' | 'knockout';

export interface FixtureConfig {
  format: FixtureFormat;
  groupSize: number;
  legs: 1 | 2;
  qualifiersPerGroup: number;
  matchMinutes: number;
  slotsPerDay: number;
  startTime: string;
  venue: string;
  drawSeed: string;
}

/** teamId -> group label (A, B, C...) for group formats, or seed rank for knockout. */
export type FixtureAssignments = Record<string, string>;

export interface PlannedFixture {
  key: string;
  title: string;
  stage: string;
  groupLabel?: string;
  roundNumber: number;
  bracketPosition?: number;
  teamAId: string;
  teamBId: string;
  teamA: string;
  teamB: string;
  scheduledAt: string;
  venue: string;
  matchMinutes: number;
  /** False for future bracket rounds whose players depend on earlier results. */
  publishable: boolean;
}

export interface ValidationIssue {
  severity: 'error' | 'warning';
  code: string;
  message: string;
  keys: string[];
}

export interface Standing {
  teamId: string;
  teamName: string;
  groupLabel: string;
  played: number;
  wins: number;
  draws: number;
  losses: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDifference: number;
  points: number;
}

export const FIXTURE_FORMAT_LABELS: Record<FixtureFormat, string> = {
  league: 'League',
  groups: 'Group stage',
  groups_knockout: 'Group stage + Knockout',
  knockout: 'Knockout',
};

export const DEFAULT_FIXTURE_CONFIG: FixtureConfig = {
  format: 'league',
  groupSize: 4,
  legs: 1,
  qualifiersPerGroup: 2,
  matchMinutes: 90,
  slotsPerDay: 4,
  startTime: '',
  venue: '',
  drawSeed: 'tournament-pro',
};

function clamp(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
}

export function normalizeConfig(config: Partial<FixtureConfig>): FixtureConfig {
  return {
    format: config.format ?? DEFAULT_FIXTURE_CONFIG.format,
    groupSize: clamp(config.groupSize ?? 4, 2, 16, 4),
    legs: config.legs === 2 ? 2 : 1,
    qualifiersPerGroup: clamp(config.qualifiersPerGroup ?? 2, 1, 16, 2),
    matchMinutes: clamp(config.matchMinutes ?? 90, 30, 180, 90),
    slotsPerDay: clamp(config.slotsPerDay ?? 4, 1, 12, 4),
    startTime: config.startTime ?? '',
    venue: config.venue?.trim() ?? '',
    drawSeed: config.drawSeed?.trim() || 'tournament-pro',
  };
}

function hashSeed(seed: string): number {
  let hash = 2166136261;
  for (let index = 0; index < seed.length; index += 1) {
    hash = Math.imul(hash ^ seed.charCodeAt(index), 16777619);
  }
  return hash >>> 0;
}

function randomFromSeed(seed: number): () => number {
  let state = seed;
  return () => {
    state += 0x6d2b79f5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

/** Deterministic draw: the same seed always produces the same order. */
export function seededShuffle<T>(items: readonly T[], seed: string): T[] {
  const random = randomFromSeed(hashSeed(seed));
  const result = [...items];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1));
    [result[index], result[swap]] = [result[swap], result[index]];
  }
  return result;
}

export function groupLabel(index: number): string {
  let value = index;
  let label = '';
  do {
    label = String.fromCharCode(65 + (value % 26)) + label;
    value = Math.floor(value / 26) - 1;
  } while (value >= 0);
  return label;
}

/**
 * Balanced group sizes: 40 teams in groups of 6 become 7 groups of 6,6,6,6,6,5,5.
 * Never exceeds the configured maximum group size.
 */
export function distributeIntoGroups(teamIds: readonly string[], maxGroupSize: number): Record<string, string[]> {
  if (teamIds.length === 0) return {};
  const size = clamp(maxGroupSize, 2, 16, 4);
  const groupCount = Math.ceil(teamIds.length / size);
  const base = Math.floor(teamIds.length / groupCount);
  const remainder = teamIds.length % groupCount;
  const groups: Record<string, string[]> = {};
  let cursor = 0;
  for (let index = 0; index < groupCount; index += 1) {
    const label = groupLabel(index);
    const count = base + (index < remainder ? 1 : 0);
    groups[label] = teamIds.slice(cursor, cursor + count);
    cursor += count;
  }
  return groups;
}

/** Circle-method round robin. A null entry represents a bye and is skipped. */
export function roundRobinPairs<T>(items: readonly T[], legs: 1 | 2 = 1): Array<Array<[T, T]>> {
  const list: Array<T | null> = [...items];
  if (list.length % 2 === 1) list.push(null);
  if (list.length < 2) return [];

  const rounds: Array<Array<[T, T]>> = [];
  for (let round = 0; round < list.length - 1; round += 1) {
    const pairs: Array<[T, T]> = [];
    for (let slot = 0; slot < list.length / 2; slot += 1) {
      const first = list[slot];
      const second = list[list.length - 1 - slot];
      if (first !== null && second !== null) pairs.push([first, second]);
    }
    rounds.push(pairs);
    const last = list.pop();
    if (last !== undefined) list.splice(1, 0, last);
  }

  if (legs === 2) {
    return [...rounds, ...rounds.map((round) => round.map(([first, second]) => [second, first] as [T, T]))];
  }
  return rounds;
}

export function nextPowerOfTwo(value: number): number {
  if (value <= 1) return 2;
  let result = 1;
  while (result < value) result *= 2;
  return result;
}

export function bracketRoundLabel(participants: number): string {
  if (participants <= 2) return 'Final';
  if (participants === 4) return 'Semi-final';
  if (participants === 8) return 'Quarter-final';
  if (participants === 16) return 'Round of 16';
  if (participants === 32) return 'Round of 32';
  return `Round of ${participants}`;
}

function teamMap(teams: readonly Team[]): Map<string, Team> {
  return new Map(teams.map((team) => [team.id, team]));
}

function displayName(map: Map<string, Team>, id: string): string {
  return map.get(id)?.name ?? 'TBD';
}

function addMinutes(iso: string, minutes: number): string {
  const base = new Date(iso);
  return new Date(base.getTime() + minutes * 60_000).toISOString();
}

function scheduleFixtures<T extends Omit<PlannedFixture, 'scheduledAt'>>(
  fixtures: readonly T[],
  config: FixtureConfig,
): PlannedFixture[] {
  if (!config.startTime || Number.isNaN(new Date(config.startTime).getTime())) return [];
  const base = new Date(config.startTime).getTime();
  const dayMs = 86_400_000;
  let day = 0;
  let slot = 0;
  return fixtures.map((fixture) => {
    const scheduledAt = new Date(base + day * dayMs + slot * config.matchMinutes * 60_000).toISOString();
    slot += 1;
    if (slot >= config.slotsPerDay) {
      slot = 0;
      day += 1;
    }
    return { ...fixture, scheduledAt };
  });
}

function orderedTeamIds(teams: readonly Team[], seed: string): string[] {
  return seededShuffle(teams.map((team) => team.id), seed);
}

export function createAssignments(teams: readonly Team[], configInput: Partial<FixtureConfig>): FixtureAssignments {
  const config = normalizeConfig(configInput);
  const ordered = orderedTeamIds(teams, config.drawSeed);
  if (config.format === 'knockout') {
    return Object.fromEntries(ordered.map((teamId, index) => [teamId, String(index + 1)]));
  }
  const groups = distributeIntoGroups(ordered, config.groupSize);
  const assignments: FixtureAssignments = {};
  for (const [label, ids] of Object.entries(groups)) {
    for (const id of ids) assignments[id] = label;
  }
  return assignments;
}

function teamsForGroup(teams: readonly Team[], assignments: FixtureAssignments, label: string, seed: string): Team[] {
  const map = teamMap(teams);
  const ordered = orderedTeamIds(teams, seed).filter((id) => assignments[id] === label);
  return ordered.map((id) => map.get(id)).filter((team): team is Team => Boolean(team));
}

function buildLeague(teams: readonly Team[], config: FixtureConfig): Array<Omit<PlannedFixture, 'scheduledAt'>> {
  const map = teamMap(teams);
  const ordered = orderedTeamIds(teams, config.drawSeed);
  const rounds = roundRobinPairs(ordered, config.legs);
  const fixtures: Array<Omit<PlannedFixture, 'scheduledAt'>> = [];
  rounds.forEach((pairs, roundIndex) => {
    pairs.forEach(([teamAId, teamBId], matchIndex) => {
      const roundNumber = roundIndex + 1;
      fixtures.push({
        key: `lg-r${roundNumber}-m${matchIndex + 1}`,
        title: `Round ${roundNumber} · Match ${matchIndex + 1}`,
        stage: 'League',
        roundNumber,
        teamAId,
        teamBId,
        teamA: displayName(map, teamAId),
        teamB: displayName(map, teamBId),
        venue: config.venue,
        matchMinutes: config.matchMinutes,
        publishable: true,
      });
    });
  });
  return fixtures;
}

function buildGroups(
  teams: readonly Team[],
  assignments: FixtureAssignments,
  config: FixtureConfig,
): Array<Omit<PlannedFixture, 'scheduledAt'>> {
  const map = teamMap(teams);
  const labels = [...new Set(Object.values(assignments))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const fixtures: Array<Omit<PlannedFixture, 'scheduledAt'>> = [];
  labels.forEach((label) => {
    const groupTeams = teamsForGroup(teams, assignments, label, config.drawSeed);
    roundRobinPairs(groupTeams.map((team) => team.id), config.legs).forEach((pairs, roundIndex) => {
      pairs.forEach(([teamAId, teamBId], matchIndex) => {
        const roundNumber = roundIndex + 1;
        fixtures.push({
          key: `grp-${label.toLowerCase()}-r${roundNumber}-m${matchIndex + 1}`,
          title: `Group ${label} · Round ${roundNumber} · Match ${matchIndex + 1}`,
          stage: `Group ${label}`,
          groupLabel: label,
          roundNumber,
          teamAId,
          teamBId,
          teamA: displayName(map, teamAId),
          teamB: displayName(map, teamBId),
          venue: config.venue,
          matchMinutes: config.matchMinutes,
          publishable: true,
        });
      });
    });
  });
  return fixtures;
}

interface KnockoutParticipant {
  id: string;
  name: string;
  team: boolean;
}

export function buildKnockout(
  participants: readonly Team[],
  configInput: Partial<FixtureConfig>,
  stagePrefix?: string,
  assignments?: FixtureAssignments,
): { fixtures: Array<Omit<PlannedFixture, 'scheduledAt'>>; bracketSize: number; byes: number } {
  const config = normalizeConfig(configInput);
  if (participants.length < 2) return { fixtures: [], bracketSize: 2, byes: participants.length };

  const ordered = assignments
    ? [...participants].sort((first, second) => {
        const firstSeed = Number(assignments[first.id] ?? Number.MAX_SAFE_INTEGER);
        const secondSeed = Number(assignments[second.id] ?? Number.MAX_SAFE_INTEGER);
        return firstSeed - secondSeed || first.name.localeCompare(second.name);
      })
    : seededShuffle(participants, config.drawSeed);
  const bracketSize = nextPowerOfTwo(ordered.length);
  const byes = bracketSize - ordered.length;
  const slots: Array<KnockoutParticipant | null> = [];

  for (let pairIndex = 0; pairIndex < bracketSize / 2; pairIndex += 1) {
    if (pairIndex < byes) {
      const team = ordered[pairIndex];
      slots.push({ id: team.id, name: team.name, team: true }, null);
    } else {
      const first = ordered[byes + (pairIndex - byes) * 2];
      const second = ordered[byes + (pairIndex - byes) * 2 + 1];
      slots.push(
        first ? { id: first.id, name: first.name, team: true } : null,
        second ? { id: second.id, name: second.name, team: true } : null,
      );
    }
  }

  const fixtures: Array<Omit<PlannedFixture, 'scheduledAt'>> = [];
  let current = slots;
  let roundNumber = 1;

  while (current.length > 1) {
    const next: Array<KnockoutParticipant | null> = [];
    const roundParticipants = current.length;
    const defaultStage = bracketRoundLabel(roundParticipants);
    const stage = stagePrefix ? `${stagePrefix} · ${defaultStage}` : defaultStage;

    for (let position = 0; position < current.length / 2; position += 1) {
      const first = current[position * 2];
      const second = current[position * 2 + 1];
      if (!first && !second) {
        next.push(null);
      } else if (!first) {
        next.push(second);
      } else if (!second) {
        next.push(first);
      } else {
        const token = `winner-${roundNumber}-${position + 1}`;
        fixtures.push({
          key: `ko-r${roundNumber}-m${position + 1}`,
          title: `${stage} · Match ${position + 1}`,
          stage,
          roundNumber,
          bracketPosition: position + 1,
          teamAId: first.id,
          teamBId: second.id,
          teamA: first.name,
          teamB: second.name,
          venue: config.venue,
          matchMinutes: config.matchMinutes,
          publishable: first.team && second.team,
        });
        next.push({ id: token, name: `Winner of ${stage} ${position + 1}`, team: false });
      }
    }
    current = next;
    roundNumber += 1;
  }

  return { fixtures, bracketSize, byes };
}

export interface FixturePlan {
  fixtures: PlannedFixture[];
  groups: number;
  bracketSize: number;
  byes: number;
}

/** Builds a preview plan. Qualifiers are required for the knockout half of group+knockout. */
export function buildFixturePlan(
  teams: readonly Team[],
  configInput: Partial<FixtureConfig>,
  assignments: FixtureAssignments,
  qualifiers: readonly Team[] = [],
): FixturePlan {
  const config = normalizeConfig(configInput);
  let fixtures: Array<Omit<PlannedFixture, 'scheduledAt'>> = [];
  let groups = 0;
  let bracketSize = 2;
  let byes = 0;

  if (config.format === 'league') {
    fixtures = buildLeague(teams, config);
  } else if (config.format === 'groups' || config.format === 'groups_knockout') {
    fixtures = buildGroups(teams, assignments, config);
    groups = new Set(Object.values(assignments)).size;
    if (config.format === 'groups_knockout' && qualifiers.length > 0) {
      const bracket = buildKnockout(qualifiers, { ...config, drawSeed: `${config.drawSeed}-knockout` }, 'Knockout');
      fixtures.push(...bracket.fixtures.map((fixture) => ({ ...fixture, key: `ko-${fixture.key}` })));
      bracketSize = bracket.bracketSize;
      byes = bracket.byes;
    }
  } else if (config.format === 'knockout') {
    const bracket = buildKnockout(teams, config, undefined, assignments);
    fixtures = bracket.fixtures;
    bracketSize = bracket.bracketSize;
    byes = bracket.byes;
  }

  const uniqueKeys = new Set<string>();
  fixtures = fixtures.map((fixture) => {
    let key = fixture.key;
    let suffix = 2;
    while (uniqueKeys.has(key)) {
      key = `${fixture.key}-${suffix}`;
      suffix += 1;
    }
    uniqueKeys.add(key);
    return { ...fixture, key };
  });

  return { fixtures: scheduleFixtures(fixtures, config), groups, bracketSize, byes };
}

function canonicalPair(first: string, second: string): string {
  return first < second ? `${first}|${second}` : `${second}|${first}`;
}

function overlaps(firstStart: string, firstMinutes: number, secondStart: string, secondMinutes: number): boolean {
  const a = new Date(firstStart).getTime();
  const b = new Date(secondStart).getTime();
  if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
  return a < b + secondMinutes * 60_000 && b < a + firstMinutes * 60_000;
}

/** Client-side mirror of the publish RPC checks. Errors block publishing. */
export function validateFixturePlan(
  fixtures: readonly PlannedFixture[],
  existing: readonly Fixture[],
  configInput: Partial<FixtureConfig>,
): ValidationIssue[] {
  const config = normalizeConfig(configInput);
  const issues: ValidationIssue[] = [];
  const keys = new Set<string>();
  const pairs = new Set<string>();

  fixtures.forEach((fixture) => {
    if (!fixture.teamAId || !fixture.teamBId || fixture.teamAId === fixture.teamBId) {
      issues.push({
        severity: 'error',
        code: 'invalid-team',
        message: `“${fixture.title}” does not have two different teams.`,
        keys: [fixture.key],
      });
    }
    if (keys.has(fixture.key)) {
      issues.push({
        severity: 'error',
        code: 'duplicate-key',
        message: `Fixture key “${fixture.key}” is used more than once.`,
        keys: [fixture.key],
      });
    }
    keys.add(fixture.key);

    const pair = `${fixture.stage}|${fixture.roundNumber}|${canonicalPair(fixture.teamAId, fixture.teamBId)}`;
    if (pairs.has(pair)) {
      issues.push({
        severity: 'error',
        code: 'duplicate-fixture',
        message: `${fixture.teamA} vs ${fixture.teamB} is already listed in ${fixture.stage} round ${fixture.roundNumber}.`,
        keys: [fixture.key],
      });
    }
    pairs.add(pair);

    if (!Number.isFinite(new Date(fixture.scheduledAt).getTime())) {
      issues.push({
        severity: 'error',
        code: 'invalid-time',
        message: `“${fixture.title}” has no valid scheduled time.`,
        keys: [fixture.key],
      });
    }
    if (!fixture.venue.trim()) {
      issues.push({
        severity: 'warning',
        code: 'missing-venue',
        message: `“${fixture.title}” has no venue and will show TBA.`,
        keys: [fixture.key],
      });
    }
  });

  const publishable = fixtures.filter((fixture) => fixture.publishable);
  publishable.forEach((fixture, index) => {
    const teamIds = new Set([fixture.teamAId, fixture.teamBId]);
    publishable.slice(index + 1).forEach((other) => {
      if (!teamIds.has(other.teamAId) && !teamIds.has(other.teamBId)) return;
      if (overlaps(fixture.scheduledAt, config.matchMinutes, other.scheduledAt, config.matchMinutes)) {
        issues.push({
          severity: 'error',
          code: 'overlap',
          message: `${fixture.teamA} or ${fixture.teamB} is scheduled twice at the same time in “${fixture.title}” and “${other.title}”.`,
          keys: [fixture.key, other.key],
        });
      }
    });

    existing.forEach((other) => {
      const otherA = other.teamAId;
      const otherB = other.teamBId;
      if (!otherA || !otherB) return;
      if (!teamIds.has(otherA) && !teamIds.has(otherB)) return;
      if (overlaps(fixture.scheduledAt, config.matchMinutes, String(other.scheduledAt), other.matchMinutes ?? config.matchMinutes)) {
        issues.push({
          severity: 'error',
          code: 'overlap',
          message: `“${fixture.title}” clashes with the published fixture “${other.title}”.`,
          keys: [fixture.key],
        });
      }
    });
  });

  return issues;
}

export function computeStandings(
  teams: readonly Team[],
  fixtures: readonly Fixture[],
  matches: readonly Match[],
): Standing[] {
  const fixtureById = new Map(fixtures.map((fixture) => [fixture.id, fixture]));
  const nameById = teamMap(teams);
  const standings = new Map<string, Standing>();

  const ensure = (teamId: string, groupLabel: string): Standing => {
    let row = standings.get(teamId);
    if (!row) {
      row = {
        teamId,
        teamName: nameById.get(teamId)?.name ?? 'TBD',
        groupLabel,
        played: 0,
        wins: 0,
        draws: 0,
        losses: 0,
        goalsFor: 0,
        goalsAgainst: 0,
        goalDifference: 0,
        points: 0,
      };
      standings.set(teamId, row);
    }
    return row;
  };

  matches.forEach((match) => {
    if (match.status !== 'completed' || match.scoreA === null || match.scoreB === null || !match.fixtureId) return;
    const fixture = fixtureById.get(match.fixtureId);
    if (!fixture?.groupLabel || !fixture.teamAId || !fixture.teamBId) return;
    const first = ensure(fixture.teamAId, fixture.groupLabel);
    const second = ensure(fixture.teamBId, fixture.groupLabel);
    first.played += 1;
    second.played += 1;
    first.goalsFor += match.scoreA;
    first.goalsAgainst += match.scoreB;
    second.goalsFor += match.scoreB;
    second.goalsAgainst += match.scoreA;
    if (match.scoreA > match.scoreB) {
      first.wins += 1;
      second.losses += 1;
      first.points += 3;
    } else if (match.scoreA < match.scoreB) {
      second.wins += 1;
      first.losses += 1;
      second.points += 3;
    } else {
      first.draws += 1;
      second.draws += 1;
      first.points += 1;
      second.points += 1;
    }
  });

  standings.forEach((row) => {
    row.goalDifference = row.goalsFor - row.goalsAgainst;
  });

  return [...standings.values()].sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    if (b.goalDifference !== a.goalDifference) return b.goalDifference - a.goalDifference;
    if (b.goalsFor !== a.goalsFor) return b.goalsFor - a.goalsFor;
    return a.teamName.localeCompare(b.teamName);
  });
}

/** Top N from each group, ordered by the standings tie-break rules. */
export function qualifyFromStandings(standings: readonly Standing[], qualifiersPerGroup: number): Team[] {
  const byGroup = new Map<string, Standing[]>();
  standings.forEach((row) => {
    const list = byGroup.get(row.groupLabel) ?? [];
    list.push(row);
    byGroup.set(row.groupLabel, list);
  });
  const teams: Team[] = [];
  [...byGroup.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .forEach(([, rows]) => {
      rows
        .slice(0, qualifiersPerGroup)
        .forEach((row) => teams.push({ id: row.teamId, name: row.teamName } as Team));
    });
  return teams;
}

export function plannedToFixtureInput(fixture: PlannedFixture) {
  return {
    key: fixture.key,
    title: fixture.title,
    stage: fixture.stage,
    roundNumber: fixture.roundNumber,
    groupLabel: fixture.groupLabel ?? '',
    bracketPosition: fixture.bracketPosition ?? null,
    teamAId: fixture.teamAId,
    teamBId: fixture.teamBId,
    teamA: fixture.teamA,
    teamB: fixture.teamB,
    scheduledAt: fixture.scheduledAt,
    venue: fixture.venue,
    matchMinutes: fixture.matchMinutes,
  };
}

export { addMinutes };
