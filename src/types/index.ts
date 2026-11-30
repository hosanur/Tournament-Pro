/** Supabase/Postgres returns ISO strings; the client normalises them to Date. */
export type AppTimestamp = Date | string;

/** Platform roles, including invite-only area organizers. */
export type AppRole =
  | 'super_admin'
  | 'tournament_admin'
  | 'fixture_manager'
  | 'match_operator'
  | 'organizer'
  | 'public_viewer';

export type UserStatus = 'active' | 'pending' | 'suspended';

export type Permission =
  | 'admin.access'
  | 'tournaments.view'
  | 'tournaments.create'
  | 'tournaments.update'
  | 'tournaments.delete'
  | 'teams.view'
  | 'teams.manage'
  | 'players.view'
  | 'players.manage'
  | 'announcements.view'
  | 'announcements.manage'
  | 'content.view'
  | 'content.manage'
  | 'fixtures.view'
  | 'fixtures.manage'
  | 'matches.view'
  | 'matches.operate'
  | 'users.view'
  | 'users.manage'
  | 'invitations.view'
  | 'invitations.manage'
  | 'settings.view'
  | 'settings.manage'
  | 'audit.view'
  | 'registrations.view'
  | 'registrations.manage'
  | 'areas.view'
  | 'areas.manage'
  | 'organizers.view'
  | 'organizers.manage'
  | 'payments.view'
  | 'payments.manage'
  | 'revenue.view'
  | 'organizer.access';

export type PermissionOverrides = Partial<Record<Permission, boolean>>;

export interface AppUser {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string | null;
  role: AppRole;
  status: UserStatus;
  accountType?: 'staff' | 'player';
  organizerId?: string;
  permissionOverrides: PermissionOverrides;
  tournamentIds: string[];
  createdAt: AppTimestamp;
  updatedAt: AppTimestamp;
  lastLoginAt?: AppTimestamp;
  createdBy?: string;
}

export type InvitationStatus = 'pending' | 'accepted' | 'revoked' | 'expired';

export interface Invitation {
  id: string;
  email: string;
  role: Exclude<AppRole, 'public_viewer'>;
  status: InvitationStatus;
  token: string;
  tournamentIds: string[];
  invitedBy: string;
  invitedByName: string;
  createdAt: AppTimestamp;
  expiresAt: AppTimestamp;
  acceptedBy?: string;
  acceptedAt?: AppTimestamp;
  revokedBy?: string;
  revokedAt?: AppTimestamp;
}

/** Safe subset returned by the public invitation-preview RPC. */
export interface InvitationPreview {
  email: string;
  role: Exclude<AppRole, 'public_viewer'>;
  invitedByName: string;
  expiresAt: AppTimestamp;
  status: InvitationStatus;
}

export type TournamentStatus = 'draft' | 'registration' | 'ongoing' | 'completed';
export type Visibility = 'public' | 'private';

export interface Tournament {
  id: string;
  name: string;
  slug: string;
  description: string;
  location: string;
  format: string;
  startDate: AppTimestamp;
  endDate: AppTimestamp;
  status: TournamentStatus;
  visibility: Visibility;
  entryFee: number;
  maxParticipants: number;
  /** Number of player slots rendered on the guest registration form. */
  teamSize: number;
  registrationOpen: boolean;
  registrationDeadline?: AppTimestamp;
  areaId?: string;
  organizerId?: string;
  createdBy: string;
  createdAt: AppTimestamp;
  updatedAt: AppTimestamp;
}

export type PaymentStatus = 'pending' | 'paid' | 'failed';
export type RegistrationStatus = 'pending' | 'confirmed' | 'rejected' | 'cancelled';
export type PaymentMethod = 'bKash' | 'Nagad' | 'Rocket' | 'Bank Transfer' | 'Bank Card';
export type PaymentRecordStatus = 'pending' | 'approved' | 'rejected';
export type GatewayProvider = 'none' | 'sslcommerz' | 'bkash' | 'nagad' | 'rocket' | 'other';
export type GatewayMode = 'disabled' | 'sandbox' | 'live';

export interface Area {
  id: string;
  name: string;
  slug: string;
  description: string;
  city: string;
  isActive: boolean;
  createdAt: AppTimestamp;
  updatedAt: AppTimestamp;
}

export interface Organizer {
  id: string;
  areaId: string;
  areaName?: string;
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
  /** A secret reference name, never an API secret exposed to the browser. */
  gatewaySecretRef: string;
  paymentEditable: boolean;
  isActive: boolean;
  linkedUserId?: string;
  createdBy?: string;
  createdAt: AppTimestamp;
  updatedAt: AppTimestamp;
}

export interface TeamPlayer {
  name: string;
  isCaptain: boolean;
}

export interface Registration {
  id: string;
  registrationCode: string;
  tournamentId: string;
  userId: string | null;
  isGuest: boolean;
  playerName: string;
  playerDetails: string;
  areaId?: string;
  organizerId?: string;
  teamName: string;
  captainName: string;
  phone: string;
  phoneDigits: string;
  email: string;
  teamMembers: string;
  teamPlayers: TeamPlayer[];
  paymentMethod: PaymentMethod;
  paymentNumber: string;
  transactionId: string;
  screenshotPath: string | null;
  amount: number;
  status: RegistrationStatus;
  statusLabel: string;
  paymentStatus: PaymentStatus;
  paymentStatusLabel: string;
  paymentVerifiedAt?: AppTimestamp;
  reviewedAt?: AppTimestamp;
  reviewedBy?: string;
  rejectionReason?: string;
  version: number;
  createdAt: AppTimestamp;
  updatedAt: AppTimestamp;
}

export interface PaymentRecord {
  id: string;
  registrationId: string;
  tournamentId: string;
  organizerId?: string;
  attempt: number;
  paymentMethod: PaymentMethod;
  paymentNumber: string;
  transactionId: string;
  screenshotPath: string;
  amount: number;
  status: PaymentRecordStatus;
  reviewNote?: string;
  submittedBy?: string;
  reviewedBy?: string;
  reviewedAt?: AppTimestamp;
  createdAt: AppTimestamp;
  updatedAt: AppTimestamp;
}

export interface SlotInfo {
  tournamentId: string;
  entryFee: number;
  maxParticipants: number;
  taken: number;
  availableSlots: number | null;
  teamSize: number;
  registrationOpen: boolean;
  registrationDeadline?: AppTimestamp;
  isOpen: boolean;
}

export interface RegistrationContext extends SlotInfo {
  tournamentName: string;
  location: string;
  format: string;
  areaId?: string;
  areaName: string;
  organizerId?: string;
  organizerName: string;
  organizerPhone: string;
  paymentNumbers: Partial<Record<PaymentMethod, string>>;
  hasPaymentConfig: boolean;
  gateway: {
    provider: GatewayProvider;
    mode: GatewayMode;
    storeId?: string;
    enabled: boolean;
  };
  instructions: string;
}

export interface RegistrationStats {
  total: number;
  pending: number;
  confirmed: number;
  rejected: number;
  cancelled: number;
  paymentPending: number;
  paymentPaid: number;
  paymentFailed: number;
  verifiedRevenue: number;
  confirmedRevenue: number;
  byTournament: {
    tournamentId: string;
    tournamentName: string;
    registrations: number;
    confirmed: number;
    revenue: number;
  }[];
}

export interface RevenueReport {
  approvedPayments: number;
  approvedRevenue: number;
  byArea: {
    areaId?: string;
    areaName: string;
    payments: number;
    revenue: number;
  }[];
  byTournament: {
    tournamentId: string;
    tournamentName: string;
    payments: number;
    revenue: number;
  }[];
}

export interface Fixture {
  id: string;
  tournamentId: string;
  title: string;
  stage: string;
  scheduledAt: AppTimestamp;
  venue: string;
  status: 'scheduled' | 'in_progress' | 'completed' | 'cancelled';
  createdAt: AppTimestamp;
  updatedAt: AppTimestamp;
  teamAId?: string;
  teamBId?: string;
  groupLabel?: string;
  roundNumber?: number;
  bracketPosition?: number;
  key?: string;
  matchMinutes?: number;
}

export type MatchPeriod =
  | 'pre'
  | 'first_half'
  | 'half_time'
  | 'second_half'
  | 'full_time'
  | 'cancelled';

export type MatchEventType =
  | 'goal'
  | 'own_goal'
  | 'penalty_goal'
  | 'yellow_card'
  | 'red_card'
  | 'substitution';

export interface Match {
  id: string;
  tournamentId: string;
  fixtureId?: string;
  title: string;
  status: 'scheduled' | 'live' | 'completed' | 'cancelled';
  scoreA: number | null;
  scoreB: number | null;
  teamA: string;
  teamB: string;
  teamAId?: string;
  teamBId?: string;
  period: MatchPeriod;
  clockSeconds: number;
  clockRunning: boolean;
  clockStartedAt?: AppTimestamp;
  version: number;
  startedAt?: AppTimestamp;
  completedAt?: AppTimestamp;
  updatedAt: AppTimestamp;
  updatedBy?: string;
}

export interface MatchEvent {
  id: string;
  matchId: string;
  tournamentId: string;
  type: MatchEventType;
  teamId: string;
  playerId?: string;
  relatedPlayerId?: string;
  matchSecond: number;
  note: string;
  operatorId?: string;
  createdAt: AppTimestamp;
  updatedAt: AppTimestamp;
  version: number;
}

export interface MatchStatistics {
  matchId: string;
  teamId: string;
  tournamentId: string;
  goalsFor: number;
  goalsAgainst: number;
  ownGoals: number;
  penaltyGoals: number;
  yellowCards: number;
  redCards: number;
  substitutions: number;
  updatedAt: AppTimestamp;
}

export interface AuditLog {
  id: string;
  action: string;
  actorUid: string;
  actorEmail: string;
  targetUid?: string;
  metadata: Record<string, string | number | boolean | null>;
  createdAt: AppTimestamp;
}

export interface Team {
  id: string;
  tournamentId: string;
  name: string;
  slug: string;
  description: string;
  logoUrl: string | null;
  createdBy: string;
  createdAt: AppTimestamp;
  updatedAt: AppTimestamp;
}

export interface Player {
  id: string;
  tournamentId: string;
  teamId: string;
  displayName: string;
  jerseyNumber: number | null;
  position: string;
  isCaptain: boolean;
  photoUrl: string | null;
  status: 'active' | 'inactive';
  createdAt: AppTimestamp;
  updatedAt: AppTimestamp;
}

export interface Announcement {
  id: string;
  tournamentId?: string;
  title: string;
  body: string;
  pinned: boolean;
  published: boolean;
  publishedAt?: AppTimestamp;
  createdAt: AppTimestamp;
  updatedAt: AppTimestamp;
}

export interface SiteContent {
  key: string;
  label: string;
  value: string;
  isPublic: boolean;
  updatedAt: AppTimestamp;
}
