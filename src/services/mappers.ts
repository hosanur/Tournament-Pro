import type {
  Announcement,
  AppUser,
  Area,
  AuditLog,
  Fixture,
  Invitation,
  Match,
  MatchEvent,
  MatchEventType,
  MatchPeriod,
  MatchStatistics,
  Organizer,
  PaymentRecord,
  PaymentStatus,
  Player,
  Registration,
  RegistrationContext,
  RegistrationStats,
  RevenueReport,
  SiteContent,
  SlotInfo,
  Team,
  TeamPlayer,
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

function mapTeamPlayers(value: unknown): TeamPlayer[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => {
      const row = item as Record<string, unknown>;
      return {
        name: String(row.name ?? row.playerName ?? row.player_name ?? '').trim(),
        isCaptain: row.isCaptain === true || row.is_captain === true,
      };
    })
    .filter((player) => player.name.length > 0);
}

function nullableNumber(value: unknown): number | null {
  return typeof value === 'number' ? value : null;
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}

function registrationStatusLabel(status: Registration['status']): string {
  if (status === 'confirmed') return 'Approved';
  if (status === 'rejected') return 'Rejected';
  if (status === 'cancelled') return 'Cancelled';
  return 'Pending';
}

function paymentStatusLabel(status: PaymentStatus): string {
  if (status === 'paid') return 'Approved';
  if (status === 'failed') return 'Rejected';
  return 'Pending';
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
    ...(row.organizer_id ?? row.organizerId ? { organizerId: String(row.organizer_id ?? row.organizerId) } : {}),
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
    teamSize: Number(row.team_size ?? row.teamSize ?? 11),
    registrationOpen: row.registration_open === true,
    ...(row.registration_deadline ? { registrationDeadline: optionalDate(row.registration_deadline) } : {}),
    ...(row.area_id ?? row.areaId ? { areaId: String(row.area_id ?? row.areaId) } : {}),
    ...(row.organizer_id ?? row.organizerId ? { organizerId: String(row.organizer_id ?? row.organizerId) } : {}),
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
  const phone = String(row.phone ?? '');
  const status = (row.status ?? 'pending') as Registration['status'];
  const paymentStatus = (row.paymentStatus ?? row.payment_status ?? 'pending') as Registration['paymentStatus'];
  const captainName = String(row.captainName ?? row.captain_name ?? '');

  return {
    id: String(row.id),
    registrationCode: String(row.registrationCode ?? row.registration_code ?? ''),
    tournamentId: String(row.tournamentId ?? row.tournament_id ?? ''),
    userId: nullableString(row.userId ?? row.user_id),
    isGuest: Boolean(row.isGuest ?? row.is_guest ?? false),
    playerName: String(row.playerName ?? row.player_name ?? captainName),
    playerDetails: String(row.playerDetails ?? row.player_details ?? row.teamMembers ?? row.team_members ?? ''),
    ...(row.areaId ?? row.area_id ? { areaId: String(row.areaId ?? row.area_id) } : {}),
    ...(row.organizerId ?? row.organizer_id ? { organizerId: String(row.organizerId ?? row.organizer_id) } : {}),
    teamName: String(row.teamName ?? row.team_name ?? ''),
    captainName,
    phone,
    phoneDigits: String(row.phoneDigits ?? row.phone_digits ?? phone.replace(/\D/g, '')),
    email: String(row.email ?? ''),
    teamMembers: String(row.teamMembers ?? row.team_members ?? ''),
    teamPlayers: mapTeamPlayers(row.teamPlayers ?? row.team_players),
    paymentMethod: (row.paymentMethod ?? row.payment_method) as Registration['paymentMethod'],
    paymentNumber: String(row.paymentNumber ?? row.payment_number ?? ''),
    transactionId: String(row.transactionId ?? row.transaction_id ?? ''),
    screenshotPath: nullableString(row.screenshotPath ?? row.screenshot_path),
    amount: Number(row.amount ?? 0),
    status,
    statusLabel: String(row.statusLabel ?? row.status_label ?? registrationStatusLabel(status)),
    paymentStatus,
    paymentStatusLabel: String(
      row.paymentStatusLabel ?? row.payment_status_label ?? paymentStatusLabel(paymentStatus),
    ),
    ...(row.paymentVerifiedAt ?? row.payment_verified_at
      ? { paymentVerifiedAt: optionalDate(row.paymentVerifiedAt ?? row.payment_verified_at) }
      : {}),
    ...(row.reviewedAt ?? row.reviewed_at ? { reviewedAt: optionalDate(row.reviewedAt ?? row.reviewed_at) } : {}),
    ...(row.reviewedBy ?? row.reviewed_by ? { reviewedBy: String(row.reviewedBy ?? row.reviewed_by) } : {}),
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
    teamSize: Number(row.teamSize ?? row.team_size ?? 11),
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

export function mapArea(row: Row): Area {
  return {
    id: String(row.id),
    name: String(row.name ?? ''),
    slug: String(row.slug ?? ''),
    description: String(row.description ?? ''),
    city: String(row.city ?? ''),
    isActive: row.is_active !== false,
    createdAt: date(row.created_at),
    updatedAt: date(row.updated_at),
  };
}

export function mapOrganizer(row: Row): Organizer {
  return {
    id: String(row.id),
    areaId: String(row.area_id ?? ''),
    ...(row.areaName ?? row.area_name ? { areaName: String(row.areaName ?? row.area_name) } : {}),
    name: String(row.name ?? ''),
    phone: String(row.phone ?? ''),
    email: String(row.email ?? ''),
    bkashNumber: String(row.bkash_number ?? ''),
    nagadNumber: String(row.nagad_number ?? ''),
    rocketNumber: String(row.rocket_number ?? ''),
    bankDetails: String(row.bank_details ?? ''),
    gatewayProvider: (row.gateway_provider ?? 'none') as Organizer['gatewayProvider'],
    gatewayMode: (row.gateway_mode ?? 'disabled') as Organizer['gatewayMode'],
    gatewayStoreId: String(row.gateway_store_id ?? ''),
    gatewaySecretRef: String(row.gateway_secret_ref ?? ''),
    paymentEditable: row.payment_editable === true,
    isActive: row.is_active !== false,
    ...(row.linkedUserId ?? row.linked_user_id ? { linkedUserId: String(row.linkedUserId ?? row.linked_user_id) } : {}),
    ...(row.created_by ? { createdBy: String(row.created_by) } : {}),
    createdAt: date(row.created_at),
    updatedAt: date(row.updated_at),
  };
}

export function mapPaymentRecord(row: Row): PaymentRecord {
  const registrationId = row.registrationId ?? row.registration_id;
  const tournamentId = row.tournamentId ?? row.tournament_id;
  const createdAt = row.createdAt ?? row.created_at;
  const updatedAt = row.updatedAt ?? row.updated_at;

  return {
    id: String(row.id),
    registrationId: String(registrationId ?? ''),
    tournamentId: String(tournamentId ?? ''),
    ...(row.organizerId ?? row.organizer_id ? { organizerId: String(row.organizerId ?? row.organizer_id) } : {}),
    attempt: Number(row.attempt ?? 1),
    paymentMethod: (row.paymentMethod ?? row.payment_method) as PaymentRecord['paymentMethod'],
    paymentNumber: String(row.paymentNumber ?? row.payment_number ?? ''),
    transactionId: String(row.transactionId ?? row.transaction_id ?? ''),
    screenshotPath: String(row.screenshotPath ?? row.screenshot_path ?? ''),
    amount: Number(row.amount ?? 0),
    status: (row.status ?? 'pending') as PaymentRecord['status'],
    ...(row.reviewNote ?? row.review_note ? { reviewNote: String(row.reviewNote ?? row.review_note) } : {}),
    ...(row.submittedBy ?? row.submitted_by ? { submittedBy: String(row.submittedBy ?? row.submitted_by) } : {}),
    ...(row.reviewedBy ?? row.reviewed_by ? { reviewedBy: String(row.reviewedBy ?? row.reviewed_by) } : {}),
    ...(row.reviewedAt ?? row.reviewed_at ? { reviewedAt: optionalDate(row.reviewedAt ?? row.reviewed_at) } : {}),
    createdAt: date(createdAt),
    updatedAt: date(updatedAt),
  };
}

export function mapRegistrationContext(row: Row): RegistrationContext {
  const slot = mapSlotInfo(row);
  const paymentNumbers = (row.paymentNumbers ?? row.payment_numbers ?? {}) as Row;
  const gateway = (row.gateway ?? {}) as Row;

  return {
    ...slot,
    tournamentName: String(row.tournamentName ?? row.tournament_name ?? ''),
    location: String(row.location ?? ''),
    format: String(row.format ?? ''),
    ...(row.areaId ?? row.area_id ? { areaId: String(row.areaId ?? row.area_id) } : {}),
    areaName: String(row.areaName ?? row.area_name ?? 'Area TBA'),
    ...(row.organizerId ?? row.organizer_id ? { organizerId: String(row.organizerId ?? row.organizer_id) } : {}),
    organizerName: String(row.organizerName ?? row.organizer_name ?? 'Organizer not assigned'),
    organizerPhone: String(row.organizerPhone ?? row.organizer_phone ?? ''),
    paymentNumbers: Object.fromEntries(
      Object.entries(paymentNumbers).filter(([, value]) => typeof value === 'string' && value.length > 0),
    ) as RegistrationContext['paymentNumbers'],
    hasPaymentConfig: Boolean(row.hasPaymentConfig ?? row.has_payment_config ?? false),
    gateway: {
      provider: (gateway.provider ?? 'none') as RegistrationContext['gateway']['provider'],
      mode: (gateway.mode ?? 'disabled') as RegistrationContext['gateway']['mode'],
      ...(gateway.storeId ?? gateway.store_id ? { storeId: String(gateway.storeId ?? gateway.store_id) } : {}),
      enabled: gateway.enabled === true,
    },
    instructions: String(row.instructions ?? ''),
  };
}

export function mapRevenueReport(row: Row): RevenueReport {
  const rawAreas = row.byArea ?? row.by_area;
  const rawTournaments = row.byTournament ?? row.by_tournament;
  const areaRows: unknown[] = Array.isArray(rawAreas) ? rawAreas : [];
  const tournamentRows: unknown[] = Array.isArray(rawTournaments) ? rawTournaments : [];

  return {
    approvedPayments: Number(row.approvedPayments ?? row.approved_payments ?? 0),
    approvedRevenue: Number(row.approvedRevenue ?? row.approved_revenue ?? 0),
    byArea: areaRows.map((item) => {
      const area = item as Row;
      return {
        ...(area.areaId ?? area.area_id ? { areaId: String(area.areaId ?? area.area_id) } : {}),
        areaName: String(area.areaName ?? area.area_name ?? 'Unassigned area'),
        payments: Number(area.payments ?? 0),
        revenue: Number(area.revenue ?? 0),
      };
    }),
    byTournament: tournamentRows.map((item) => {
      const tournament = item as Row;
      return {
        tournamentId: String(tournament.tournamentId ?? tournament.tournament_id ?? ''),
        tournamentName: String(tournament.tournamentName ?? tournament.tournament_name ?? ''),
        payments: Number(tournament.payments ?? 0),
        revenue: Number(tournament.revenue ?? 0),
      };
    }),
  };
}
