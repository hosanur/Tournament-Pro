import type { RealtimeChannel } from '@supabase/supabase-js';
import { getSupabase } from '@/config/supabase';
import { toFriendlyError } from '@/lib/errors';
import {
  normalizeConfig,
  plannedToFixtureInput,
  type FixtureAssignments,
  type FixtureConfig,
  type PlannedFixture,
} from '@/lib/fixture-engine';
import { toSlug } from '@/lib/format';
import type { ClockAction } from '@/lib/match-control';
import type { MatchAction } from '@/lib/matches';
import type {
  Announcement,
  AppUser,
  Area,
  AuditLog,
  Fixture,
  GatewayMode,
  GatewayProvider,
  Invitation,
  Match,
  MatchEvent,
  MatchEventType,
  MatchStatistics,
  Organizer,
  PaymentMethod,
  PaymentRecord,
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
  TournamentStatus,
  Visibility,
} from '@/types';
import {
  mapAnnouncement,
  mapArea,
  mapAuditLog,
  mapFixture,
  mapInvitation,
  mapMatch,
  mapMatchEvent,
  mapMatchStatistics,
  mapOrganizer,
  mapPaymentRecord,
  mapPlayer,
  mapRegistration,
  mapRegistrationContext,
  mapRegistrationStats,
  mapRevenueReport,
  mapSiteContent,
  mapSlotInfo,
  mapTeam,
  mapTournament,
  mapUser,
} from './mappers';

type Row = Record<string, unknown>;
export type Unsubscribe = () => void;

interface ListOptions {
  filters?: Record<string, string>;
  order?: { column: string; ascending?: boolean };
  limit?: number;
}

function subscribeRows<T>(
  table: string,
  mapper: (row: Row) => T,
  options: ListOptions,
  onData: (rows: T[]) => void,
  onError?: (error: Error) => void,
): Unsubscribe {
  const supabase = getSupabase();
  const channelName = `${table}-${crypto.randomUUID()}`;
  let disposed = false;
  let channel: RealtimeChannel | undefined;
  const realtimeFilter = Object.entries(options.filters ?? {})
    .map(([column, value]) => `${column}=eq.${value}`)
    .join(',');

  const load = async () => {
    let query = supabase.from(table).select('*');
    for (const [column, value] of Object.entries(options.filters ?? {})) {
      query = query.eq(column, value);
    }
    if (options.order) {
      query = query.order(options.order.column, { ascending: options.order.ascending ?? true });
    }
    if (options.limit) query = query.limit(options.limit);

    const { data, error } = await query;
    if (disposed) return;
    if (error) {
      onError?.(new Error(toFriendlyError(error)));
      return;
    }
    onData((data ?? []).map((row) => mapper(row as Row)));

    if (!channel && !disposed) {
      channel = supabase
        .channel(channelName)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table,
            ...(realtimeFilter ? { filter: realtimeFilter } : {}),
          },
          () => void load(),
        )
        .subscribe();
    }
  };

  void load();
  return () => {
    disposed = true;
    if (channel) void supabase.removeChannel(channel);
  };
}

function subscribeRecord<T>(
  table: string,
  column: string,
  id: string,
  mapper: (row: Row) => T,
  onData: (row: T | null) => void,
  onError?: (error: Error) => void,
): Unsubscribe {
  const supabase = getSupabase();
  const channelName = `${table}-${id}-${crypto.randomUUID()}`;
  let disposed = false;
  let channel: RealtimeChannel | undefined;

  const load = async () => {
    const { data, error } = await supabase.from(table).select('*').eq(column, id).maybeSingle();
    if (disposed) return;
    if (error) {
      onError?.(new Error(toFriendlyError(error)));
      return;
    }
    onData(data ? mapper(data as Row) : null);

    if (!channel && !disposed) {
      channel = supabase
        .channel(channelName)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table, filter: `${column}=eq.${id}` },
          () => void load(),
        )
        .subscribe();
    }
  };

  void load();
  return () => {
    disposed = true;
    if (channel) void supabase.removeChannel(channel);
  };
}

export function subscribeToUser(
  uid: string,
  onData: (user: AppUser | null) => void,
  onError?: (error: Error) => void,
): Unsubscribe {
  return subscribeRecord('users', 'uid', uid, mapUser, onData, onError);
}

export const subscribeToUsers = (onData: (rows: AppUser[]) => void, onError?: (error: Error) => void) =>
  subscribeRows('users', mapUser, { order: { column: 'created_at', ascending: false } }, onData, onError);

export const subscribeToInvitations = (onData: (rows: Invitation[]) => void, onError?: (error: Error) => void) =>
  subscribeRows(
    'invitations',
    mapInvitation,
    { order: { column: 'created_at', ascending: false }, limit: 200 },
    onData,
    onError,
  );

export const subscribeToAreas = (onData: (rows: Area[]) => void, onError?: (error: Error) => void) =>
  subscribeRows('areas', mapArea, { order: { column: 'name', ascending: true } }, onData, onError);

export const subscribeToOrganizers = (onData: (rows: Organizer[]) => void, onError?: (error: Error) => void) =>
  subscribeRows('organizers', mapOrganizer, { order: { column: 'name', ascending: true }, limit: 200 }, onData, onError);

export const subscribeToAllPaymentRecords = (
  onData: (rows: PaymentRecord[]) => void,
  onError?: (error: Error) => void,
) =>
  subscribeRows(
    'registration_payments',
    mapPaymentRecord,
    { order: { column: 'created_at', ascending: false }, limit: 1000 },
    onData,
    onError,
  );

export const subscribeToTournamentPaymentRecords = (
  tournamentId: string,
  onData: (rows: PaymentRecord[]) => void,
  onError?: (error: Error) => void,
) =>
  subscribeRows(
    'registration_payments',
    mapPaymentRecord,
    { filters: { tournament_id: tournamentId }, order: { column: 'created_at', ascending: false }, limit: 500 },
    onData,
    onError,
  );

export const subscribeToPublicTournaments = (
  onData: (rows: Tournament[]) => void,
  onError?: (error: Error) => void,
) =>
  subscribeRows(
    'tournaments',
    mapTournament,
    { filters: { visibility: 'public' }, order: { column: 'created_at', ascending: false } },
    onData,
    onError,
  );

export const subscribeToAllTournaments = (onData: (rows: Tournament[]) => void, onError?: (error: Error) => void) =>
  subscribeRows('tournaments', mapTournament, { order: { column: 'created_at', ascending: false } }, onData, onError);

export function subscribeToTournament(
  id: string,
  onData: (tournament: Tournament | null) => void,
  onError?: (error: Error) => void,
): Unsubscribe {
  return subscribeRecord('tournaments', 'id', id, mapTournament, onData, onError);
}

export const subscribeToFixtures = (onData: (rows: Fixture[]) => void, onError?: (error: Error) => void) =>
  subscribeRows(
    'fixtures',
    mapFixture,
    { order: { column: 'scheduled_at', ascending: true }, limit: 1200 },
    onData,
    onError,
  );

export const subscribeToMatches = (onData: (rows: Match[]) => void, onError?: (error: Error) => void) =>
  subscribeRows(
    'matches',
    mapMatch,
    { order: { column: 'updated_at', ascending: false }, limit: 1200 },
    onData,
    onError,
  );

export function subscribeToMatch(
  id: string,
  onData: (match: Match | null) => void,
  onError?: (error: Error) => void,
): Unsubscribe {
  return subscribeRecord('matches', 'id', id, mapMatch, onData, onError);
}

export const subscribeToMatchEvents = (
  matchId: string,
  onData: (rows: MatchEvent[]) => void,
  onError?: (error: Error) => void,
) =>
  subscribeRows(
    'match_events',
    mapMatchEvent,
    { filters: { match_id: matchId }, order: { column: 'match_second', ascending: true }, limit: 500 },
    onData,
    onError,
  );

/** Fires only for newly inserted match events, for live alerts. */
export function subscribeToNewMatchEvents(
  onEvent: (event: MatchEvent) => void,
  onError?: (error: Error) => void,
): Unsubscribe {
  const supabase = getSupabase();
  const channel = supabase
    .channel(`match-events-new-${crypto.randomUUID()}`)
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'match_events' },
      (payload) => onEvent(mapMatchEvent(payload.new as Row)),
    )
    .subscribe((status) => {
      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        onError?.(new Error('Live alerts are temporarily unavailable.'));
      }
    });
  return () => {
    void supabase.removeChannel(channel);
  };
}

/** One-off reads used to describe a live alert without opening another collection subscription. */
export async function getMatchSnapshot(id: string): Promise<Match | null> {
  const { data, error } = await getSupabase().from('matches').select('*').eq('id', id).maybeSingle();
  if (error) throw new Error(toFriendlyError(error));
  return data ? mapMatch(data as Row) : null;
}

export async function getTeamSnapshot(id: string): Promise<Team | null> {
  const { data, error } = await getSupabase().from('teams').select('*').eq('id', id).maybeSingle();
  if (error) throw new Error(toFriendlyError(error));
  return data ? mapTeam(data as Row) : null;
}

export async function getPlayerNameMap(ids: string[]): Promise<Record<string, string>> {
  const unique = [...new Set(ids.filter(Boolean))];
  if (unique.length === 0) return {};
  const { data, error } = await getSupabase().from('players').select('id, display_name').in('id', unique);
  if (error) throw new Error(toFriendlyError(error));
  return Object.fromEntries((data ?? []).map((row) => [String(row.id), String(row.display_name)]));
}

export const subscribeToMatchStatistics = (
  matchId: string,
  onData: (rows: MatchStatistics[]) => void,
  onError?: (error: Error) => void,
) =>
  subscribeRows(
    'match_statistics',
    mapMatchStatistics,
    { filters: { match_id: matchId }, order: { column: 'team_id', ascending: true }, limit: 10 },
    onData,
    onError,
  );

export const subscribeToTournamentFixtures = (
  tournamentId: string,
  onData: (rows: Fixture[]) => void,
  onError?: (error: Error) => void,
) =>
  subscribeRows(
    'fixtures',
    mapFixture,
    { filters: { tournament_id: tournamentId }, order: { column: 'scheduled_at', ascending: true }, limit: 1200 },
    onData,
    onError,
  );

export const subscribeToTournamentMatches = (
  tournamentId: string,
  onData: (rows: Match[]) => void,
  onError?: (error: Error) => void,
) =>
  subscribeRows(
    'matches',
    mapMatch,
    { filters: { tournament_id: tournamentId }, order: { column: 'updated_at', ascending: false }, limit: 1200 },
    onData,
    onError,
  );

export const subscribeToAuditLogs = (onData: (rows: AuditLog[]) => void, onError?: (error: Error) => void) =>
  subscribeRows(
    'audit_logs',
    mapAuditLog,
    { order: { column: 'created_at', ascending: false }, limit: 100 },
    onData,
    onError,
  );

export const subscribeToTeams = (onData: (rows: Team[]) => void, onError?: (error: Error) => void) =>
  subscribeRows(
    'teams',
    mapTeam,
    { order: { column: 'name', ascending: true }, limit: 200 },
    onData,
    onError,
  );

export const subscribeToTournamentTeams = (
  tournamentId: string,
  onData: (rows: Team[]) => void,
  onError?: (error: Error) => void,
) =>
  subscribeRows(
    'teams',
    mapTeam,
    { filters: { tournament_id: tournamentId }, order: { column: 'name', ascending: true }, limit: 500 },
    onData,
    onError,
  );

export const subscribeToPlayers = (onData: (rows: Player[]) => void, onError?: (error: Error) => void) =>
  subscribeRows(
    'players',
    mapPlayer,
    { order: { column: 'display_name', ascending: true }, limit: 300 },
    onData,
    onError,
  );

export const subscribeToTournamentPlayers = (
  tournamentId: string,
  onData: (rows: Player[]) => void,
  onError?: (error: Error) => void,
) =>
  subscribeRows(
    'players',
    mapPlayer,
    { filters: { tournament_id: tournamentId }, order: { column: 'display_name', ascending: true }, limit: 200 },
    onData,
    onError,
  );

export const subscribeToAnnouncements = (
  onData: (rows: Announcement[]) => void,
  onError?: (error: Error) => void,
) =>
  subscribeRows(
    'announcements',
    mapAnnouncement,
    { order: { column: 'created_at', ascending: false }, limit: 100 },
    onData,
    onError,
  );

export const subscribeToSiteContent = (
  onData: (rows: SiteContent[]) => void,
  onError?: (error: Error) => void,
) =>
  subscribeRows(
    'site_content',
    mapSiteContent,
    { order: { column: 'key', ascending: true } },
    onData,
    onError,
  );

export const subscribeToMyRegistrations = (
  userId: string,
  onData: (rows: Registration[]) => void,
  onError?: (error: Error) => void,
) =>
  subscribeRows(
    'registrations',
    mapRegistration,
    { filters: { user_id: userId }, order: { column: 'created_at', ascending: false }, limit: 200 },
    onData,
    onError,
  );

export const subscribeToAllRegistrations = (
  onData: (rows: Registration[]) => void,
  onError?: (error: Error) => void,
) =>
  subscribeRows(
    'registrations',
    mapRegistration,
    { order: { column: 'created_at', ascending: false }, limit: 1000 },
    onData,
    onError,
  );

export const subscribeToTournamentRegistrations = (
  tournamentId: string,
  onData: (rows: Registration[]) => void,
  onError?: (error: Error) => void,
) =>
  subscribeRows(
    'registrations',
    mapRegistration,
    { filters: { tournament_id: tournamentId }, order: { column: 'created_at', ascending: false }, limit: 500 },
    onData,
    onError,
  );

export function subscribeToRegistration(
  id: string,
  onData: (registration: Registration | null) => void,
  onError?: (error: Error) => void,
): Unsubscribe {
  return subscribeRecord('registrations', 'id', id, mapRegistration, onData, onError);
}

export interface TournamentInput {
  name: string;
  description: string;
  location: string;
  format: string;
  startDate: string;
  endDate: string;
  status: TournamentStatus;
  visibility: Visibility;
  entryFee: number;
  maxParticipants: number;
  teamSize: number;
  registrationOpen: boolean;
  registrationDeadline: string;
  areaId?: string;
  organizerId?: string;
}

export async function createTournament(input: TournamentInput, actorUid: string): Promise<string> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from('tournaments')
    .insert({
      name: input.name.trim(),
      slug: `${toSlug(input.name)}-${Date.now().toString(36)}`,
      description: input.description.trim(),
      location: input.location.trim(),
      format: input.format.trim(),
      start_date: new Date(input.startDate).toISOString(),
      end_date: new Date(input.endDate).toISOString(),
      status: input.status,
      visibility: input.visibility,
      entry_fee: input.entryFee,
      max_participants: input.maxParticipants,
      team_size: input.teamSize,
      registration_open: input.registrationOpen,
      registration_deadline: input.registrationDeadline ? new Date(input.registrationDeadline).toISOString() : null,
      area_id: input.areaId || null,
      organizer_id: input.organizerId || null,
      created_by: actorUid,
    })
    .select('id')
    .single();
  if (error) throw new Error(toFriendlyError(error));
  return String(data.id);
}

export async function updateTournament(id: string, patch: Partial<TournamentInput>): Promise<void> {
  const supabase = getSupabase();
  const row: Row = { updated_at: new Date().toISOString() };
  if (patch.name !== undefined) row.name = patch.name.trim();
  if (patch.description !== undefined) row.description = patch.description.trim();
  if (patch.location !== undefined) row.location = patch.location.trim();
  if (patch.format !== undefined) row.format = patch.format.trim();
  if (patch.startDate !== undefined) row.start_date = new Date(patch.startDate).toISOString();
  if (patch.endDate !== undefined) row.end_date = new Date(patch.endDate).toISOString();
  if (patch.status !== undefined) row.status = patch.status;
  if (patch.visibility !== undefined) row.visibility = patch.visibility;
  if (patch.entryFee !== undefined) row.entry_fee = patch.entryFee;
  if (patch.maxParticipants !== undefined) row.max_participants = patch.maxParticipants;
  if (patch.teamSize !== undefined) row.team_size = patch.teamSize;
  if (patch.registrationOpen !== undefined) row.registration_open = patch.registrationOpen;
  if (patch.registrationDeadline !== undefined) {
    row.registration_deadline = patch.registrationDeadline ? new Date(patch.registrationDeadline).toISOString() : null;
  }
  if (patch.areaId !== undefined) row.area_id = patch.areaId || null;
  if (patch.organizerId !== undefined) row.organizer_id = patch.organizerId || null;

  const { error } = await supabase.from('tournaments').update(row).eq('id', id);
  if (error) throw new Error(toFriendlyError(error));
}

// ---------------------------------------------------------------------------
// Tournament registrations and manual payment verification
// ---------------------------------------------------------------------------

export const PAYMENT_SCREENSHOT_BUCKET = 'payment-screenshots';

export interface CreateGuestRegistrationInput {
  tournamentId: string;
  phone: string;
  teamName: string;
  teamPlayers: TeamPlayer[];
  playerDetails: string;
  paymentMethod: PaymentMethod;
  transactionId: string;
  screenshotPath: string;
}

export interface ResubmitGuestPaymentInput {
  registrationCode: string;
  phone: string;
  paymentMethod: PaymentMethod;
  transactionId: string;
  screenshotPath: string;
}

export type LookupRegistrationResult = Registration & {
  tournamentName: string;
  areaName: string;
  organizerName: string;
};

/**
 * Guest screenshots are private. The path shape is validated by both the
 * storage RLS policy and the registration RPC so a browser cannot forge a
 * link to another tournament's proof.
 */
export async function uploadPaymentScreenshot(file: File, tournamentId: string): Promise<string> {
  const extension = (file.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg').slice(0, 5);
  const guestToken = crypto.randomUUID().replace(/-/g, '');
  const path = `guests/${guestToken}/${tournamentId}/${crypto.randomUUID()}.${extension}`;
  const { error } = await getSupabase()
    .storage.from(PAYMENT_SCREENSHOT_BUCKET)
    .upload(path, file, { contentType: file.type, cacheControl: '3600', upsert: false });
  if (error) throw new Error(toFriendlyError(error));
  return path;
}

export async function getPaymentScreenshotUrl(path: string, expiresIn = 3600): Promise<string> {
  const { data, error } = await getSupabase()
    .storage.from(PAYMENT_SCREENSHOT_BUCKET)
    .createSignedUrl(path, expiresIn);
  if (error) throw new Error(toFriendlyError(error));
  return data.signedUrl;
}

export async function getRegistrationContext(tournamentId: string): Promise<RegistrationContext> {
  const { data, error } = await getSupabase().rpc('get_registration_context', {
    p_tournament_id: tournamentId,
  });
  if (error) throw new Error(toFriendlyError(error));
  return mapRegistrationContext(data as Row);
}

export async function createGuestRegistration(input: CreateGuestRegistrationInput): Promise<Registration> {
  const { data, error } = await getSupabase().rpc('create_guest_registration', {
    p_tournament_id: input.tournamentId,
    p_phone: input.phone,
    p_team_name: input.teamName,
    p_team_players: input.teamPlayers,
    p_player_details: input.playerDetails,
    p_payment_method: input.paymentMethod,
    p_transaction_id: input.transactionId,
    p_screenshot_path: input.screenshotPath,
  });
  if (error) throw new Error(toFriendlyError(error));
  return mapRegistration(data as Row);
}

export async function lookupRegistration(code: string, phone: string): Promise<LookupRegistrationResult> {
  const { data, error } = await getSupabase().rpc('lookup_registration', {
    p_code: code,
    p_phone: phone,
  });
  if (error) throw new Error(toFriendlyError(error));
  const row = data as Row;
  return {
    ...mapRegistration(row),
    tournamentName: String(row.tournamentName ?? row.tournament_name ?? ''),
    areaName: String(row.areaName ?? row.area_name ?? ''),
    organizerName: String(row.organizerName ?? row.organizer_name ?? ''),
  };
}

export async function resubmitGuestPayment(input: ResubmitGuestPaymentInput): Promise<Registration> {
  const { data, error } = await getSupabase().rpc('resubmit_guest_payment', {
    p_code: input.registrationCode,
    p_phone: input.phone,
    p_payment_method: input.paymentMethod,
    p_transaction_id: input.transactionId,
    p_screenshot_path: input.screenshotPath,
  });
  if (error) throw new Error(toFriendlyError(error));
  return mapRegistration(data as Row);
}

/** One-step, scoped verification: approves the payment and confirms the entry. */
export async function verifyAndConfirmPayment(
  registrationId: string,
  version: number,
  note?: string,
): Promise<Registration> {
  const { data, error } = await getSupabase().rpc('verify_and_confirm_payment', {
    p_registration_id: registrationId,
    p_expected_version: version,
    p_note: note ?? null,
  });
  if (error) throw new Error(toFriendlyError(error));
  return mapRegistration(data as Row);
}

export async function rejectPayment(
  registrationId: string,
  version: number,
  reason?: string,
): Promise<Registration> {
  const { data, error } = await getSupabase().rpc('reject_payment', {
    p_registration_id: registrationId,
    p_expected_version: version,
    p_reason: reason ?? null,
  });
  if (error) throw new Error(toFriendlyError(error));
  return mapRegistration(data as Row);
}

export async function rejectRegistrationScoped(
  registrationId: string,
  version: number,
  reason: string,
): Promise<Registration> {
  const { data, error } = await getSupabase().rpc('reject_registration_scoped', {
    p_registration_id: registrationId,
    p_expected_version: version,
    p_reason: reason,
  });
  if (error) throw new Error(toFriendlyError(error));
  return mapRegistration(data as Row);
}

export async function cancelRegistration(registrationId: string, version: number): Promise<Registration> {
  const { data, error } = await getSupabase().rpc('cancel_registration', {
    p_registration_id: registrationId,
    p_expected_version: version,
  });
  if (error) throw new Error(toFriendlyError(error));
  return mapRegistration(data as Row);
}

export async function getRegistrationSlotInfo(tournamentId: string): Promise<SlotInfo> {
  const { data, error } = await getSupabase().rpc('get_registration_slot_info', {
    p_tournament_id: tournamentId,
  });
  if (error) throw new Error(toFriendlyError(error));
  return mapSlotInfo(data as Row);
}

export async function getRegistrationStats(): Promise<RegistrationStats> {
  const { data, error } = await getSupabase().rpc('get_registration_stats');
  if (error) throw new Error(toFriendlyError(error));
  return mapRegistrationStats(data as Row);
}

export async function getRevenueReport(areaId?: string, tournamentId?: string): Promise<RevenueReport> {
  const { data, error } = await getSupabase().rpc('get_revenue_report', {
    p_area_id: areaId ?? null,
    p_tournament_id: tournamentId ?? null,
  });
  if (error) throw new Error(toFriendlyError(error));
  return mapRevenueReport(data as Row);
}

// ---------------------------------------------------------------------------
// Areas and organizers (Super Admin only)
// ---------------------------------------------------------------------------

export interface AreaInput {
  name: string;
  description: string;
  city: string;
  isActive: boolean;
}

export interface OrganizerInput {
  areaId: string;
  name: string;
  phone: string;
  email: string;
  bkashNumber: string;
  nagadNumber: string;
  rocketNumber: string;
  bankDetails: string;
  gatewayProvider: GatewayProvider;
  gatewayMode: GatewayMode;
  gatewayStoreId: string;
  /** A secret reference name, never the secret itself. */
  gatewaySecretRef: string;
  paymentEditable: boolean;
  linkEmail?: string;
  isActive?: boolean;
}

async function callRpc<T>(name: string, params: Row, mapper: (row: Row) => T): Promise<T> {
  const { data, error } = await getSupabase().rpc(name, params);
  if (error) throw new Error(toFriendlyError(error));
  return mapper(data as Row);
}

export function createArea(input: AreaInput): Promise<Area> {
  return callRpc(
    'create_area',
    {
      p_name: input.name,
      p_description: input.description,
      p_city: input.city,
      p_is_active: input.isActive,
    },
    mapArea,
  );
}

export function updateArea(id: string, input: AreaInput): Promise<Area> {
  return callRpc(
    'update_area',
    {
      p_area_id: id,
      p_name: input.name,
      p_description: input.description,
      p_city: input.city,
      p_is_active: input.isActive,
    },
    mapArea,
  );
}

export async function deleteArea(id: string): Promise<void> {
  const { error } = await getSupabase().rpc('delete_area', { p_area_id: id });
  if (error) throw new Error(toFriendlyError(error));
}

function organizerParams(input: OrganizerInput, id?: string): Row {
  return {
    ...(id ? { p_organizer_id: id } : {}),
    p_area_id: input.areaId,
    p_name: input.name,
    p_phone: input.phone,
    p_email: input.email,
    p_bkash_number: input.bkashNumber,
    p_nagad_number: input.nagadNumber,
    p_rocket_number: input.rocketNumber,
    p_bank_details: input.bankDetails,
    p_gateway_provider: input.gatewayProvider,
    p_gateway_mode: input.gatewayMode,
    p_gateway_store_id: input.gatewayStoreId,
    p_gateway_secret_ref: input.gatewaySecretRef,
    p_payment_editable: input.paymentEditable,
    ...(id ? { p_is_active: input.isActive ?? true, p_link_email: input.linkEmail ?? '' } : {}),
    ...(!id ? { p_link_email: input.linkEmail ?? '' } : {}),
  };
}

export function createOrganizer(input: OrganizerInput): Promise<Organizer> {
  return callRpc('create_organizer', organizerParams(input), mapOrganizer);
}

export function updateOrganizer(id: string, input: OrganizerInput): Promise<Organizer> {
  return callRpc('update_organizer', organizerParams(input, id), mapOrganizer);
}

export async function deleteOrganizer(id: string): Promise<void> {
  const { error } = await getSupabase().rpc('delete_organizer', { p_organizer_id: id });
  if (error) throw new Error(toFriendlyError(error));
}

export async function assignTournamentOrganizer(
  tournamentId: string,
  areaId: string,
  organizerId: string,
): Promise<void> {
  const { error } = await getSupabase().rpc('assign_tournament_organizer', {
    p_tournament_id: tournamentId,
    p_area_id: areaId,
    p_organizer_id: organizerId,
  });
  if (error) throw new Error(toFriendlyError(error));
}

export interface OrganizerPaymentInput {
  bkashNumber: string;
  nagadNumber: string;
  rocketNumber: string;
  bankDetails: string;
  /** Super Admin only; organizer edits cannot change gateway configuration. */
  gatewayProvider?: GatewayProvider;
  gatewayMode?: GatewayMode;
  gatewayStoreId?: string;
  gatewaySecretRef?: string;
}

export function updateOrganizerPaymentInfo(id: string, input: OrganizerPaymentInput): Promise<Organizer> {
  return callRpc(
    'update_organizer_payment_info',
    {
      p_organizer_id: id,
      p_bkash_number: input.bkashNumber,
      p_nagad_number: input.nagadNumber,
      p_rocket_number: input.rocketNumber,
      p_bank_details: input.bankDetails,
      p_gateway_provider: input.gatewayProvider ?? null,
      p_gateway_mode: input.gatewayMode ?? null,
      p_gateway_store_id: input.gatewayStoreId ?? null,
      p_gateway_secret_ref: input.gatewaySecretRef ?? null,
    },
    mapOrganizer,
  );
}

export interface FixtureInput {
  tournamentId: string;
  title: string;
  stage: string;
  scheduledAt: string;
  venue: string;
}

export interface MatchInput {
  tournamentId: string;
  fixtureId?: string;
  title: string;
  teamA: string;
  teamB: string;
  teamAId?: string;
  teamBId?: string;
}

export interface OperateMatchResult {
  id: string;
  status: Match['status'];
  scoreA: number | null;
  scoreB: number | null;
}

export async function createFixture(input: FixtureInput): Promise<string> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from('fixtures')
    .insert({
      tournament_id: input.tournamentId,
      title: input.title.trim(),
      stage: input.stage.trim(),
      scheduled_at: new Date(input.scheduledAt).toISOString(),
      venue: input.venue.trim(),
    })
    .select('id')
    .single();
  if (error) throw new Error(toFriendlyError(error));
  return String(data.id);
}

export async function deleteFixture(id: string): Promise<void> {
  const supabase = getSupabase();
  const { error } = await supabase.rpc('delete_fixture', { p_fixture_id: id });
  if (error) throw new Error(toFriendlyError(error));
}

export async function createMatch(input: MatchInput): Promise<string> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from('matches')
    .insert({
      tournament_id: input.tournamentId,
      ...(input.fixtureId ? { fixture_id: input.fixtureId } : {}),
      title: input.title.trim(),
      team_a: input.teamA.trim(),
      team_b: input.teamB.trim(),
      ...(input.teamAId ? { team_a_id: input.teamAId } : {}),
      ...(input.teamBId ? { team_b_id: input.teamBId } : {}),
      status: 'scheduled',
    })
    .select('id')
    .single();
  if (error) throw new Error(toFriendlyError(error));
  return String(data.id);
}

export interface UpdateMatchInput extends MatchInput {
  id: string;
}

/** Audited metadata edit; scores and clock state stay derived from the event ledger. */
export async function updateMatch(input: UpdateMatchInput): Promise<void> {
  const supabase = getSupabase();
  const { error } = await supabase.rpc('update_match', {
    p_match_id: input.id,
    p_tournament_id: input.tournamentId,
    p_fixture_id: input.fixtureId ?? null,
    p_title: input.title.trim(),
    p_team_a: input.teamA.trim(),
    p_team_b: input.teamB.trim(),
    p_team_a_id: input.teamAId ?? null,
    p_team_b_id: input.teamBId ?? null,
  });
  if (error) throw new Error(toFriendlyError(error));
}

/** Audited match deletion. The event ledger is removed by the database cascade. */
export async function deleteMatch(id: string): Promise<void> {
  const supabase = getSupabase();
  const { error } = await supabase.rpc('delete_match', { p_match_id: id });
  if (error) throw new Error(toFriendlyError(error));
}

export interface FixtureConfigRecord {
  tournamentId: string;
  config: FixtureConfig;
  assignments: FixtureAssignments;
  updatedAt: string;
}

export interface PublishFixturePlanInput {
  tournamentId: string;
  planKey: string;
  config: FixtureConfig;
  assignments: FixtureAssignments;
  fixtures: PlannedFixture[];
}

export interface PublishFixturePlanResult {
  fixtures: number;
  matches: number;
  planKey: string;
}

export async function getFixtureConfig(tournamentId: string): Promise<FixtureConfigRecord | null> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from('fixture_configs')
    .select('*')
    .eq('tournament_id', tournamentId)
    .maybeSingle();
  if (error) throw new Error(toFriendlyError(error));
  if (!data) return null;
  const row = data as Row;
  const storedStart = row.start_time ? new Date(String(row.start_time)) : null;
  const localStart = storedStart && !Number.isNaN(storedStart.getTime())
    ? new Date(storedStart.getTime() - storedStart.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
    : '';
  return {
    tournamentId,
    config: normalizeConfig({
      format: String(row.format ?? 'league') as FixtureConfig['format'],
      groupSize: Number(row.group_size ?? 4),
      legs: Number(row.legs ?? 1) === 2 ? 2 : 1,
      qualifiersPerGroup: Number(row.qualifiers_per_group ?? 2),
      matchMinutes: Number(row.match_minutes ?? 90),
      slotsPerDay: Number(row.slots_per_day ?? 4),
      startTime: localStart,
      venue: String(row.venue ?? ''),
      drawSeed: String(row.draw_seed ?? ''),
    }),
    assignments: (row.assignments ?? {}) as FixtureAssignments,
    updatedAt: String(row.updated_at ?? ''),
  };
}

/** Publishes a validated preview atomically through the audited Supabase RPC. */
export async function publishFixturePlan(input: PublishFixturePlanInput): Promise<PublishFixturePlanResult> {
  const supabase = getSupabase();
  const { data, error } = await supabase.rpc('publish_fixture_plan', {
    p_tournament_id: input.tournamentId,
    p_plan_key: input.planKey,
    p_config: {
      ...input.config,
      startTime: input.config.startTime ? new Date(input.config.startTime).toISOString() : input.config.startTime,
      assignments: input.assignments,
    },
    p_fixtures: input.fixtures.map(plannedToFixtureInput),
  });
  if (error) throw new Error(toFriendlyError(error));
  const row = data as Row;
  return {
    fixtures: Number(row.fixtures ?? 0),
    matches: Number(row.matches ?? 0),
    planKey: String(row.planKey ?? input.planKey),
  };
}

export interface RescheduleFixtureResult {
  id: string;
  scheduledAt: string;
  venue: string;
}

/** Atomic reschedule; the database trigger rejects any team-time overlap. */
export async function rescheduleFixture(
  id: string,
  scheduledAt: string,
  venue: string,
): Promise<RescheduleFixtureResult> {
  const supabase = getSupabase();
  const { data, error } = await supabase.rpc('reschedule_fixture', {
    p_fixture_id: id,
    p_scheduled_at: new Date(scheduledAt).toISOString(),
    p_venue: venue.trim(),
  });
  if (error) throw new Error(toFriendlyError(error));
  const row = data as Row;
  return {
    id: String(row.id ?? id),
    scheduledAt: String(row.scheduledAt ?? scheduledAt),
    venue: String(row.venue ?? venue),
  };
}

export interface UpdateFixtureInput {
  id: string;
  title: string;
  stage: string;
  scheduledAt: string;
  venue: string;
}

/** Atomic full edit; the database trigger still validates team-time overlaps. */
export async function updateFixture(input: UpdateFixtureInput): Promise<void> {
  const supabase = getSupabase();
  const { error } = await supabase.rpc('update_fixture', {
    p_fixture_id: input.id,
    p_title: input.title.trim(),
    p_stage: input.stage.trim(),
    p_scheduled_at: new Date(input.scheduledAt).toISOString(),
    p_venue: input.venue.trim(),
  });
  if (error) throw new Error(toFriendlyError(error));
}

export async function deleteTournament(id: string): Promise<void> {
  const supabase = getSupabase();
  const { error } = await supabase.from('tournaments').delete().eq('id', id);
  if (error) throw new Error(toFriendlyError(error));
}

/** Atomic, audited status change enforced by the operate_match RPC. */
export async function operateMatch(
  id: string,
  action: MatchAction,
  scores?: { scoreA: number; scoreB: number },
): Promise<OperateMatchResult> {
  const supabase = getSupabase();
  const { data, error } = await supabase.rpc('operate_match', {
    p_match_id: id,
    p_action: action,
    p_score_a: scores?.scoreA ?? null,
    p_score_b: scores?.scoreB ?? null,
  });
  if (error) throw new Error(toFriendlyError(error));
  const row = data as Row;
  return {
    id: String(row.id),
    status: row.status as Match['status'],
    scoreA: typeof row.scoreA === 'number' ? row.scoreA : null,
    scoreB: typeof row.scoreB === 'number' ? row.scoreB : null,
  };
}

// ---------------------------------------------------------------------------
// Live match control
// ---------------------------------------------------------------------------

export interface MatchClockResult {
  id: string;
  status: Match['status'];
  period: Match['period'];
  clockSeconds: number;
  clockRunning: boolean;
  clockStartedAt?: Date;
  scoreA: number | null;
  scoreB: number | null;
  version: number;
  updatedBy?: string;
  updatedAt: Date;
}

export interface MatchEventResult {
  event: MatchEvent;
  match: MatchClockResult;
  replayed: boolean;
}

export interface MatchEventRemovalResult {
  eventId: string;
  match: MatchClockResult;
}

function mapClockResult(row: Row): MatchClockResult {
  const clockStartedAt = row.clockStartedAt ?? row.clock_started_at;
  return {
    id: String(row.id ?? ''),
    status: row.status as Match['status'],
    period: String(row.period ?? 'pre') as Match['period'],
    clockSeconds: Number(row.clockSeconds ?? row.clock_seconds ?? 0),
    clockRunning: Boolean(row.clockRunning ?? row.clock_running),
    ...(clockStartedAt ? { clockStartedAt: new Date(String(clockStartedAt)) } : {}),
    scoreA: nullableNumber(row.scoreA ?? row.score_a),
    scoreB: nullableNumber(row.scoreB ?? row.score_b),
    version: Number(row.version ?? 1),
    ...(row.updatedBy ?? row.updated_by ? { updatedBy: String(row.updatedBy ?? row.updated_by) } : {}),
    updatedAt: new Date(String(row.updatedAt ?? row.updated_at ?? now())),
  };
}

function mapEventPayload(row: Row): MatchEvent {
  return {
    id: String(row.id),
    matchId: String(row.matchId ?? row.match_id),
    tournamentId: String(row.tournamentId ?? row.tournament_id),
    type: String(row.eventType ?? row.event_type) as MatchEventType,
    teamId: String(row.teamId ?? row.team_id),
    ...(row.playerId ?? row.player_id ? { playerId: String(row.playerId ?? row.player_id) } : {}),
    ...(row.relatedPlayerId ?? row.related_player_id
      ? { relatedPlayerId: String(row.relatedPlayerId ?? row.related_player_id) }
      : {}),
    matchSecond: Number(row.matchSecond ?? row.match_second ?? 0),
    note: String(row.note ?? ''),
    ...(row.operatorId ?? row.operator_id ? { operatorId: String(row.operatorId ?? row.operator_id) } : {}),
    version: Number(row.version ?? 1),
    createdAt: new Date(String(row.createdAt ?? row.created_at ?? now())),
    updatedAt: new Date(String(row.updatedAt ?? row.updated_at ?? now())),
  };
}

/** Clock lifecycle; expectedVersion is compared with the locked database row. */
export async function operateMatchClock(
  id: string,
  action: ClockAction,
  expectedVersion: number,
): Promise<MatchClockResult> {
  const supabase = getSupabase();
  const { data, error } = await supabase.rpc('operate_match_clock', {
    p_match_id: id,
    p_action: action,
    p_expected_version: expectedVersion,
  });
  if (error) throw new Error(toFriendlyError(error));
  return mapClockResult(data as Row);
}

export interface RecordMatchEventInput {
  matchId: string;
  type: MatchEventType;
  teamId: string;
  playerId: string;
  relatedPlayerId?: string;
  matchSecond: number;
  note?: string;
  /** Stable client-generated key so a retry never records the event twice. */
  idempotencyKey: string;
  expectedVersion: number;
}

export async function recordMatchEvent(input: RecordMatchEventInput): Promise<MatchEventResult> {
  const supabase = getSupabase();
  const { data, error } = await supabase.rpc('record_match_event', {
    p_match_id: input.matchId,
    p_event_type: input.type,
    p_team_id: input.teamId,
    p_player_id: input.playerId,
    p_related_player_id: input.relatedPlayerId ?? null,
    p_match_second: input.matchSecond,
    p_note: input.note ?? '',
    p_idempotency_key: input.idempotencyKey,
    p_expected_version: input.expectedVersion,
  });
  if (error) throw new Error(toFriendlyError(error));
  const row = data as Row;
  return {
    event: mapEventPayload(row.event as Row),
    match: mapClockResult(row.match as Row),
    replayed: row.replayed === true,
  };
}

export interface EditMatchEventInput {
  eventId: string;
  type: MatchEventType;
  teamId: string;
  playerId: string;
  relatedPlayerId?: string;
  matchSecond: number;
  note?: string;
  expectedEventVersion: number;
  expectedMatchVersion: number;
}

export async function editMatchEvent(input: EditMatchEventInput): Promise<MatchEventResult> {
  const supabase = getSupabase();
  const { data, error } = await supabase.rpc('edit_match_event', {
    p_event_id: input.eventId,
    p_event_type: input.type,
    p_team_id: input.teamId,
    p_player_id: input.playerId,
    p_related_player_id: input.relatedPlayerId ?? null,
    p_match_second: input.matchSecond,
    p_note: input.note ?? '',
    p_expected_event_version: input.expectedEventVersion,
    p_expected_match_version: input.expectedMatchVersion,
  });
  if (error) throw new Error(toFriendlyError(error));
  const row = data as Row;
  return {
    event: mapEventPayload(row.event as Row),
    match: mapClockResult(row.match as Row),
    replayed: false,
  };
}

export interface RemoveMatchEventInput {
  eventId: string;
  expectedEventVersion: number;
  expectedMatchVersion: number;
  reason?: string;
}

export async function removeMatchEvent(input: RemoveMatchEventInput): Promise<MatchEventRemovalResult> {
  const supabase = getSupabase();
  const { data, error } = await supabase.rpc('remove_match_event', {
    p_event_id: input.eventId,
    p_expected_event_version: input.expectedEventVersion,
    p_expected_match_version: input.expectedMatchVersion,
    p_reason: input.reason ?? null,
  });
  if (error) throw new Error(toFriendlyError(error));
  const row = data as Row;
  return {
    eventId: String(row.eventId ?? input.eventId),
    match: mapClockResult(row.match as Row),
  };
}

/** Manual recovery; normally unnecessary because every RPC recalculates. */
export async function recalculateMatch(id: string, expectedVersion?: number): Promise<MatchClockResult> {
  const supabase = getSupabase();
  const { data, error } = await supabase.rpc('recalculate_match', {
    p_match_id: id,
    p_expected_version: expectedVersion ?? null,
  });
  if (error) throw new Error(toFriendlyError(error));
  return mapClockResult(data as Row);
}

function nullableNumber(value: unknown): number | null {
  return typeof value === 'number' ? value : (value === null || value === undefined ? null : Number(value));
}

export interface TeamInput {
  tournamentId: string;
  name: string;
  description: string;
  logoUrl: string;
}

export const TEAM_LOGO_BUCKET = 'team-logos';
export const TEAM_LOGO_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
export const MAX_TEAM_LOGO_BYTES = 5 * 1024 * 1024;

/** Uploads a team logo to Supabase Storage and returns its public URL. */
export async function uploadTeamLogo(file: File): Promise<string> {
  if (!TEAM_LOGO_TYPES.has(file.type)) {
    throw new Error('Choose a PNG, JPG, WEBP or GIF image.');
  }
  if (file.size > MAX_TEAM_LOGO_BYTES) {
    throw new Error('The logo must be 5 MB or smaller.');
  }

  const supabase = getSupabase();
  const extension = file.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') || 'png';
  const path = `teams/${crypto.randomUUID()}.${extension}`;
  const { error } = await supabase.storage
    .from(TEAM_LOGO_BUCKET)
    .upload(path, file, { contentType: file.type, cacheControl: '3600', upsert: false });
  if (error) throw new Error(toFriendlyError(error));

  const { data } = supabase.storage.from(TEAM_LOGO_BUCKET).getPublicUrl(path);
  return data.publicUrl;
}

/** Removes a logo previously uploaded through uploadTeamLogo. */
export async function removeTeamLogo(logoUrl: string | null | undefined): Promise<void> {
  if (!logoUrl) return;
  const marker = `/storage/v1/object/public/${TEAM_LOGO_BUCKET}/`;
  const index = logoUrl.indexOf(marker);
  if (index === -1) return;

  const path = decodeURIComponent(logoUrl.slice(index + marker.length));
  if (!path.startsWith('teams/')) return;

  const { error } = await getSupabase().storage.from(TEAM_LOGO_BUCKET).remove([path]);
  if (error) throw new Error(toFriendlyError(error));
}

export const PLAYER_PHOTO_BUCKET = 'player-photos';
export const PLAYER_PHOTO_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif']);
export const MAX_PLAYER_PHOTO_BYTES = 5 * 1024 * 1024;

/** Uploads a player photo to Supabase Storage and returns its public URL. */
export async function uploadPlayerPhoto(file: File): Promise<string> {
  if (!PLAYER_PHOTO_TYPES.has(file.type)) {
    throw new Error('Choose a PNG, JPG, WEBP, GIF or AVIF image.');
  }
  if (file.size > MAX_PLAYER_PHOTO_BYTES) {
    throw new Error('The photo must be 5 MB or smaller.');
  }

  const supabase = getSupabase();
  const extension = file.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') || 'png';
  const path = `players/${crypto.randomUUID()}.${extension}`;
  const { error } = await supabase.storage
    .from(PLAYER_PHOTO_BUCKET)
    .upload(path, file, { contentType: file.type, cacheControl: '3600', upsert: false });
  if (error) throw new Error(toFriendlyError(error));

  const { data } = supabase.storage.from(PLAYER_PHOTO_BUCKET).getPublicUrl(path);
  return data.publicUrl;
}

/** Removes a photo previously uploaded through uploadPlayerPhoto. */
export async function removePlayerPhoto(photoUrl: string | null | undefined): Promise<void> {
  if (!photoUrl) return;
  const marker = `/storage/v1/object/public/${PLAYER_PHOTO_BUCKET}/`;
  const index = photoUrl.indexOf(marker);
  if (index === -1) return;

  const path = decodeURIComponent(photoUrl.slice(index + marker.length));
  if (!path.startsWith('players/')) return;

  const { error } = await getSupabase().storage.from(PLAYER_PHOTO_BUCKET).remove([path]);
  if (error) throw new Error(toFriendlyError(error));
}

export interface PlayerInput {
  tournamentId: string;
  teamId: string;
  displayName: string;
  jerseyNumber: number | null;
  position: string;
  photoUrl: string;
  status: Player['status'];
}

export interface AnnouncementInput {
  tournamentId?: string;
  title: string;
  body: string;
  pinned: boolean;
  published: boolean;
}

function now(): string {
  return new Date().toISOString();
}

export async function createTeam(input: TeamInput, actorUid: string): Promise<string> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from('teams')
    .insert({
      tournament_id: input.tournamentId,
      name: input.name.trim(),
      slug: toSlug(input.name),
      description: input.description.trim(),
      logo_url: input.logoUrl.trim() || null,
      created_by: actorUid,
    })
    .select('id')
    .single();
  if (error) throw new Error(toFriendlyError(error));
  return String(data.id);
}

export async function updateTeam(id: string, patch: Partial<TeamInput>): Promise<void> {
  const supabase = getSupabase();
  const row: Row = { updated_at: now() };
  if (patch.name !== undefined) {
    row.name = patch.name.trim();
    row.slug = toSlug(patch.name);
  }
  if (patch.description !== undefined) row.description = patch.description.trim();
  if (patch.logoUrl !== undefined) row.logo_url = patch.logoUrl.trim() || null;
  const { error } = await supabase.from('teams').update(row).eq('id', id);
  if (error) throw new Error(toFriendlyError(error));
}

export async function deleteTeam(id: string): Promise<void> {
  const supabase = getSupabase();
  const { error } = await supabase.from('teams').delete().eq('id', id);
  if (error) throw new Error(toFriendlyError(error));
}

export async function createPlayer(input: PlayerInput, actorUid: string): Promise<string> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from('players')
    .insert({
      tournament_id: input.tournamentId,
      team_id: input.teamId,
      display_name: input.displayName.trim(),
      jersey_number: input.jerseyNumber,
      position: input.position.trim(),
      photo_url: input.photoUrl.trim() || null,
      status: input.status,
      created_by: actorUid,
    })
    .select('id')
    .single();
  if (error) throw new Error(toFriendlyError(error));
  return String(data.id);
}

export async function updatePlayer(id: string, patch: Partial<PlayerInput>): Promise<void> {
  const supabase = getSupabase();
  const row: Row = { updated_at: now() };
  if (patch.teamId !== undefined) row.team_id = patch.teamId;
  if (patch.displayName !== undefined) row.display_name = patch.displayName.trim();
  if (patch.jerseyNumber !== undefined) row.jersey_number = patch.jerseyNumber;
  if (patch.position !== undefined) row.position = patch.position.trim();
  if (patch.photoUrl !== undefined) row.photo_url = patch.photoUrl.trim() || null;
  if (patch.status !== undefined) row.status = patch.status;
  const { error } = await supabase.from('players').update(row).eq('id', id);
  if (error) throw new Error(toFriendlyError(error));
}

export async function deletePlayer(id: string): Promise<void> {
  const supabase = getSupabase();
  const { error } = await supabase.from('players').delete().eq('id', id);
  if (error) throw new Error(toFriendlyError(error));
}

/** Atomic captain change: the RPC clears any previous captain on the same team. */
export async function setTeamCaptain(playerId: string): Promise<void> {
  const supabase = getSupabase();
  const { error } = await supabase.rpc('set_team_captain', { p_player_id: playerId });
  if (error) throw new Error(toFriendlyError(error));
}

export async function createAnnouncement(input: AnnouncementInput, actorUid: string): Promise<string> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from('announcements')
    .insert({
      ...(input.tournamentId ? { tournament_id: input.tournamentId } : {}),
      title: input.title.trim(),
      body: input.body.trim(),
      pinned: input.pinned,
      published: input.published,
      published_at: input.published ? now() : null,
      created_by: actorUid,
    })
    .select('id')
    .single();
  if (error) throw new Error(toFriendlyError(error));
  return String(data.id);
}

export async function updateAnnouncement(id: string, patch: Partial<AnnouncementInput>): Promise<void> {
  const supabase = getSupabase();
  const row: Row = { updated_at: now() };
  if (patch.tournamentId !== undefined) row.tournament_id = patch.tournamentId || null;
  if (patch.title !== undefined) row.title = patch.title.trim();
  if (patch.body !== undefined) row.body = patch.body.trim();
  if (patch.pinned !== undefined) row.pinned = patch.pinned;
  if (patch.published !== undefined) {
    row.published = patch.published;
    if (patch.published) row.published_at = now();
  }
  const { error } = await supabase.from('announcements').update(row).eq('id', id);
  if (error) throw new Error(toFriendlyError(error));
}

export async function deleteAnnouncement(id: string): Promise<void> {
  const supabase = getSupabase();
  const { error } = await supabase.from('announcements').delete().eq('id', id);
  if (error) throw new Error(toFriendlyError(error));
}

/** Audited, server-side website content update. */
export async function updateSiteContent(key: string, value: string, label?: string): Promise<void> {
  const supabase = getSupabase();
  const { error } = await supabase.rpc('update_site_content', {
    p_key: key,
    p_value: value,
    p_label: label ?? null,
  });
  if (error) throw new Error(toFriendlyError(error));
}

/** Audited, server-side website content deletion. */
export async function deleteSiteContent(key: string): Promise<void> {
  const supabase = getSupabase();
  const { error } = await supabase.rpc('delete_site_content', { p_key: key });
  if (error) throw new Error(toFriendlyError(error));
}
