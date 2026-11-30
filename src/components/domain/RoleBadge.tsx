import { ROLE_LABELS } from '@/lib/permissions';
import { MATCH_STATUS_LABELS } from '@/lib/matches';
import type {
  AppRole,
  Fixture,
  InvitationStatus,
  Match,
  PaymentStatus,
  RegistrationStatus,
  TournamentStatus,
  UserStatus,
} from '@/types';

const ROLE_TONE: Record<AppRole, string> = {
  super_admin: 'badge-danger',
  tournament_admin: 'badge-brand',
  fixture_manager: 'badge-info',
  match_operator: 'badge-warning',
  organizer: 'badge-brand',
  public_viewer: '',
};

export function RoleBadge({ role }: { role: AppRole }) {
  return <span className={`badge ${ROLE_TONE[role]}`}>{ROLE_LABELS[role]}</span>;
}

export function UserStatusBadge({ status }: { status: UserStatus }) {
  const tone = status === 'active' ? 'badge-success' : status === 'pending' ? 'badge-warning' : 'badge-danger';
  return <span className={`badge ${tone}`}>{status}</span>;
}

export function InvitationStatusBadge({ status }: { status: InvitationStatus }) {
  const tone =
    status === 'pending' ? 'badge-warning' : status === 'accepted' ? 'badge-success' : status === 'revoked' ? 'badge-danger' : '';
  return <span className={`badge ${tone}`}>{status}</span>;
}

export function TournamentStatusBadge({ status }: { status: TournamentStatus }) {
  const tone =
    status === 'ongoing' ? 'badge-success' : status === 'registration' ? 'badge-info' : status === 'completed' ? '' : 'badge-warning';
  return <span className={`badge ${tone}`}>{status}</span>;
}

export function MatchStatusBadge({ status }: { status: Match['status'] }) {
  const tone =
    status === 'live' ? 'badge-success' : status === 'completed' ? 'badge-info' : status === 'cancelled' ? 'badge-danger' : 'badge-warning';
  return <span className={`badge ${tone}`}>{MATCH_STATUS_LABELS[status]}</span>;
}

export function FixtureStatusBadge({ status }: { status: Fixture['status'] }) {
  const tone =
    status === 'in_progress' ? 'badge-success' : status === 'completed' ? 'badge-info' : status === 'cancelled' ? 'badge-danger' : 'badge-warning';
  return <span className={`badge ${tone}`}>{status.replace('_', ' ')}</span>;
}

export function PaymentStatusBadge({ status }: { status: PaymentStatus }) {
  const tone = status === 'paid' ? 'badge-success' : status === 'failed' ? 'badge-danger' : 'badge-warning';
  return <span className={`badge ${tone}`}>{status === 'paid' ? 'Approved' : status === 'failed' ? 'Rejected' : 'Pending'}</span>;
}

export function RegistrationStatusBadge({ status }: { status: RegistrationStatus }) {
  const tone = status === 'confirmed' ? 'badge-success' : status === 'rejected' ? 'badge-danger' : status === 'cancelled' ? '' : 'badge-info';
  const label = status === 'confirmed' ? 'Approved' : status === 'pending' ? 'Pending' : status === 'rejected' ? 'Rejected' : 'Cancelled';
  return <span className={`badge ${tone}`}>{label}</span>;
}
