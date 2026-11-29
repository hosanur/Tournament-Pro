import type {
  Announcement,
  AppUser,
  AuditLog,
  Fixture,
  Invitation,
  Match,
  MatchEvent,
  MatchEventType,
  MatchPeriod,
  MatchStatistics,
  Player,
  SiteContent,
  Team,
  Tournament,
} from '@/types';

type Row = Record<string, unknown>;

function date(value: unknown): Date {
  return value instanceof Date ? value : new Date(String(value));
}

function optionalDate(value: unknown): Date | undefined {
  if (value === null || value === undefined || value === '') return undefined;
  return date(value);
}

function nullableString(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

function nullableNumber(value: unknown): number | null {
  return typeof value === 'number' ? value : null;
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}

export function mapUser(row: Row): AppUser {
  return {
    uid: String(row.uid),
    email: String(row.email ?? ''),
    displayName: String(row.display_name ?? ''),
    photoURL: nullableString(row.photo_url),
    role: row.role as AppUser['role'],
    status: row.status as AppUser['status'],
    permissionOverrides: (row.permission_overrides ?? {}) as AppUser['permissionOverrides'],
    tournamentIds: strings(row.tournament_ids),
    createdAt: date(row.created_at),
    updatedAt: date(row.updated_at),
    ...(row.last_login_at ? { lastLoginAt: optionalDate(row.last_login_at) } : {}),
    ...(row.created_by ? { createdBy: String(row.created_by) } : {}),
  };
}

export function mapInvitation(row: Row): Invitation {
  return {
    id: String(row.id),
    email: String(row.email ?? ''),
    role: row.role as Invitation['role'],
    status: row.status as Invitation['status'],
    token: String(row.token ?? ''),
    tournamentIds: strings(row.tournament_ids),
    invitedBy: String(row.invited_by ?? ''),
    invitedByName: String(row.invited_by_name ?? 'An administrator'),
    createdAt: date(row.created_at),
    expiresAt: date(row.expires_at),
    ...(row.accepted_by ? { acceptedBy: String(row.accepted_by) } : {}),
    ...(row.accepted_at ? { acceptedAt: optionalDate(row.accepted_at) } : {}),
    ...(row.revoked_by ? { revokedBy: String(row.revoked_by) } : {}),
    ...(row.revoked_at ? { revokedAt: optionalDate(row.revoked_at) } : {}),
  };
}

export function mapTournament(row: Row): Tournament {
  return {
    id: String(row.id),
    name: String(row.name ?? ''),
    slug: String(row.slug ?? ''),
    description: String(row.description ?? ''),
    location: String(row.location ?? ''),
    format: String(row.format ?? ''),
    startDate: date(row.start_date),
    endDate: date(row.end_date),
    status: row.status as Tournament['status'],
    visibility: row.visibility as Tournament['visibility'],
    createdBy: String(row.created_by ?? ''),
    createdAt: date(row.created_at),
    updatedAt: date(row.updated_at),
  };
}

export function mapFixture(row: Row): Fixture {
  return {
    id: String(row.id),
    tournamentId: String(row.tournament_id),
    title: String(row.title ?? ''),
    stage: String(row.stage ?? ''),
    scheduledAt: date(row.scheduled_at),
    venue: String(row.venue ?? ''),
    status: row.status as Fixture['status'],
    createdAt: date(row.created_at),
    updatedAt: date(row.updated_at),
    ...(row.team_a_id ? { teamAId: String(row.team_a_id) } : {}),
    ...(row.team_b_id ? { teamBId: String(row.team_b_id) } : {}),
    ...(row.group_label ? { groupLabel: String(row.group_label) } : {}),
    ...(row.round_number !== null && row.round_number !== undefined ? { roundNumber: Number(row.round_number) } : {}),
    ...(row.bracket_position !== null && row.bracket_position !== undefined
      ? { bracketPosition: Number(row.bracket_position) }
      : {}),
    ...(row.plan_key ? { key: String(row.plan_key) } : {}),
    ...(row.match_minutes !== null && row.match_minutes !== undefined ? { matchMinutes: Number(row.match_minutes) } : {}),
  };
}

export function mapMatch(row: Row): Match {
  return {
    id: String(row.id),
    tournamentId: String(row.tournament_id),
    ...(row.fixture_id ? { fixtureId: String(row.fixture_id) } : {}),
    title: String(row.title ?? ''),
    status: row.status as Match['status'],
    scoreA: nullableNumber(row.score_a),
    scoreB: nullableNumber(row.score_b),
    teamA: String(row.team_a ?? ''),
    teamB: String(row.team_b ?? ''),
    ...(row.team_a_id ? { teamAId: String(row.team_a_id) } : {}),
    ...(row.team_b_id ? { teamBId: String(row.team_b_id) } : {}),
    ...(row.started_at ? { startedAt: optionalDate(row.started_at) } : {}),
    ...(row.completed_at ? { completedAt: optionalDate(row.completed_at) } : {}),
    period: (String(row.period ?? 'pre') as MatchPeriod),
    clockSeconds: Number(row.clock_seconds ?? 0),
    clockRunning: Boolean(row.clock_running),
    ...(row.clock_started_at ? { clockStartedAt: optionalDate(row.clock_started_at) } : {}),
    version: Number(row.version ?? 1),
    ...(row.updated_by ? { updatedBy: String(row.updated_by) } : {}),
    updatedAt: date(row.updated_at),
  };
}

export function mapMatchEvent(row: Row): MatchEvent {
  return {
    id: String(row.id),
    matchId: String(row.match_id),
    tournamentId: String(row.tournament_id),
    type: String(row.event_type) as MatchEventType,
    teamId: String(row.team_id),
    ...(row.player_id ? { playerId: String(row.player_id) } : {}),
    ...(row.related_player_id ? { relatedPlayerId: String(row.related_player_id) } : {}),
    matchSecond: Number(row.match_second ?? 0),
    note: String(row.note ?? ''),
    ...(row.operator_id ? { operatorId: String(row.operator_id) } : {}),
    createdAt: date(row.created_at),
    updatedAt: date(row.updated_at),
    version: Number(row.version ?? 1),
  };
}

export function mapMatchStatistics(row: Row): MatchStatistics {
  return {
    matchId: String(row.match_id),
    tournamentId: String(row.tournament_id),
    teamId: String(row.team_id),
    goalsFor: Number(row.goals_for ?? 0),
    goalsAgainst: Number(row.goals_against ?? 0),
    ownGoals: Number(row.own_goals ?? 0),
    penaltyGoals: Number(row.penalty_goals ?? 0),
    yellowCards: Number(row.yellow_cards ?? 0),
    redCards: Number(row.red_cards ?? 0),
    substitutions: Number(row.substitutions ?? 0),
    updatedAt: date(row.updated_at),
  };
}

export function mapTeam(row: Row): Team {
  return {
    id: String(row.id),
    tournamentId: String(row.tournament_id),
    name: String(row.name ?? ''),
    slug: String(row.slug ?? ''),
    description: String(row.description ?? ''),
    logoUrl: nullableString(row.logo_url),
    createdBy: String(row.created_by ?? ''),
    createdAt: date(row.created_at),
    updatedAt: date(row.updated_at),
  };
}

export function mapPlayer(row: Row): Player {
  return {
    id: String(row.id),
    tournamentId: String(row.tournament_id),
    teamId: String(row.team_id),
    displayName: String(row.display_name ?? ''),
    jerseyNumber: nullableNumber(row.jersey_number),
    position: String(row.position ?? ''),
    isCaptain: row.is_captain === true,
    photoUrl: nullableString(row.photo_url),
    status: row.status as Player['status'],
    createdAt: date(row.created_at),
    updatedAt: date(row.updated_at),
  };
}

export function mapAnnouncement(row: Row): Announcement {
  return {
    id: String(row.id),
    ...(row.tournament_id ? { tournamentId: String(row.tournament_id) } : {}),
    title: String(row.title ?? ''),
    body: String(row.body ?? ''),
    pinned: row.pinned === true,
    published: row.published === true,
    ...(row.published_at ? { publishedAt: optionalDate(row.published_at) } : {}),
    createdAt: date(row.created_at),
    updatedAt: date(row.updated_at),
  };
}

export function mapSiteContent(row: Row): SiteContent {
  return {
    key: String(row.key),
    label: String(row.label ?? ''),
    value: String(row.value ?? ''),
    isPublic: row.is_public !== false,
    updatedAt: date(row.updated_at),
  };
}

export function mapAuditLog(row: Row): AuditLog {
  return {
    id: String(row.id),
    action: String(row.action ?? ''),
    actorUid: String(row.actor_uid ?? ''),
    actorEmail: String(row.actor_email ?? ''),
    ...(row.target_uid ? { targetUid: String(row.target_uid) } : {}),
    metadata: (row.metadata ?? {}) as AuditLog['metadata'],
    createdAt: date(row.created_at),
  };
}
