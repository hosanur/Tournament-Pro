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
  Registration,
  RegistrationStats,
  SiteContent,
  SlotInfo,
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
    ...(row.account_type ? { accountType: row.account_type as AppUser['accountType'] } : {}),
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
    entryFee: Number(row.entry_fee ?? 0),
    maxParticipants: Number(row.max_participants ?? 0),
    registrationOpen: row.registration_open === true,
    ...(row.registration_deadline ? { registrationDeadline: optionalDate(row.registration_deadline) } : {}),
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

export function mapRegistration(row: Row): Registration {
  return {
    id: String(row.id),
    registrationCode: String(row.registrationCode ?? row.registration_code ?? ''),
    tournamentId: String(row.tournamentId ?? row.tournament_id ?? ''),
    userId: String(row.userId ?? row.user_id ?? ''),
    teamName: String(row.teamName ?? row.team_name ?? ''),
    captainName: String(row.captainName ?? row.captain_name ?? ''),
    phone: String(row.phone ?? ''),
    email: String(row.email ?? ''),
    teamMembers: String(row.teamMembers ?? row.team_members ?? ''),
    gameId: String(row.gameId ?? row.game_id ?? ''),
    paymentMethod: (row.paymentMethod ?? row.payment_method) as Registration['paymentMethod'],
    paymentNumber: String(row.paymentNumber ?? row.payment_number ?? ''),
    transactionId: String(row.transactionId ?? row.transaction_id ?? ''),
    screenshotPath: nullableString(row.screenshotPath ?? row.screenshot_path),
    amount: Number(row.amount ?? 0),
    status: (row.status ?? 'pending') as Registration['status'],
    paymentStatus: (row.paymentStatus ?? row.payment_status ?? 'pending') as Registration['paymentStatus'],
    ...(row.paymentVerifiedAt ?? row.payment_verified_at
      ? { paymentVerifiedAt: optionalDate(row.paymentVerifiedAt ?? row.payment_verified_at) }
      : {}),
    ...(row.reviewedAt ?? row.reviewed_at ? { reviewedAt: optionalDate(row.reviewedAt ?? row.reviewed_at) } : {}),
    ...(row.rejectionReason ?? row.rejection_reason
      ? { rejectionReason: String(row.rejectionReason ?? row.rejection_reason) }
      : {}),
    version: Number(row.version ?? 1),
    createdAt: date(row.createdAt ?? row.created_at),
    updatedAt: date(row.updatedAt ?? row.updated_at),
  };
}

export function mapSlotInfo(row: Row): SlotInfo {
  const available = row.availableSlots ?? row.available_slots;
  return {
    tournamentId: String(row.tournamentId ?? row.tournament_id ?? ''),
    entryFee: Number(row.entryFee ?? row.entry_fee ?? 0),
    maxParticipants: Number(row.maxParticipants ?? row.max_participants ?? 0),
    taken: Number(row.taken ?? 0),
    availableSlots: available === null || available === undefined ? null : Number(available),
    registrationOpen: Boolean(row.registrationOpen ?? row.registration_open),
    ...(row.registrationDeadline ?? row.registration_deadline
      ? { registrationDeadline: optionalDate(row.registrationDeadline ?? row.registration_deadline) }
      : {}),
    isOpen: Boolean(row.isOpen ?? row.is_open),
  };
}

export function mapRegistrationStats(row: Row): RegistrationStats {
  const rawTournaments = row.byTournament ?? row.by_tournament;
  const tournamentRows: unknown[] = Array.isArray(rawTournaments) ? rawTournaments : [];

  return {
    total: Number(row.total ?? 0),
    pending: Number(row.pending ?? 0),
    confirmed: Number(row.confirmed ?? 0),
    rejected: Number(row.rejected ?? 0),
    cancelled: Number(row.cancelled ?? 0),
    paymentPending: Number(row.paymentPending ?? row.payment_pending ?? 0),
    paymentPaid: Number(row.paymentPaid ?? row.payment_paid ?? 0),
    paymentFailed: Number(row.paymentFailed ?? row.payment_failed ?? 0),
    verifiedRevenue: Number(row.verifiedRevenue ?? row.verified_revenue ?? 0),
    confirmedRevenue: Number(row.confirmedRevenue ?? row.confirmed_revenue ?? 0),
    byTournament: tournamentRows.map((item: unknown) => {
      const tournament = item as Row;
      return {
        tournamentId: String(tournament.tournamentId ?? tournament.tournament_id ?? ''),
        tournamentName: String(tournament.tournamentName ?? tournament.tournament_name ?? ''),
        registrations: Number(tournament.registrations ?? 0),
        confirmed: Number(tournament.confirmed ?? 0),
        revenue: Number(tournament.revenue ?? 0),
      };
    }),
  };
}
