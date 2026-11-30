import type { AppRole, AppUser, Permission } from '@/types';

export const ALL_ROLES: readonly AppRole[] = [
  'super_admin',
  'tournament_admin',
  'fixture_manager',
  'match_operator',
  'organizer',
  'public_viewer',
];

export const STAFF_ROLES: readonly AppRole[] = [
  'super_admin',
  'tournament_admin',
  'fixture_manager',
  'match_operator',
  'organizer',
];

export const ASSIGNABLE_ROLES: readonly Exclude<AppRole, 'public_viewer'>[] = [
  'super_admin',
  'tournament_admin',
  'fixture_manager',
  'match_operator',
  'organizer',
];

export const ROLE_LABELS: Record<AppRole, string> = {
  super_admin: 'Super Admin',
  tournament_admin: 'Tournament Admin',
  fixture_manager: 'Fixture Manager',
  match_operator: 'Match Operator',
  organizer: 'Area Organizer',
  public_viewer: 'Public Viewer',
};

export const ROLE_DESCRIPTIONS: Record<AppRole, string> = {
  super_admin: 'Unrestricted control of the whole platform, including content and admin accounts.',
  tournament_admin: 'Owns tournaments, teams, schedules, announcements and day-to-day operations.',
  fixture_manager: 'Builds fixtures, schedules and team rosters; follows public results.',
  match_operator: 'Runs live matches and updates scores and match status.',
  organizer: 'Invite-only desk for assigned tournaments: verifies payments and manages participants.',
  public_viewer: 'Can browse published tournaments, teams, fixtures, results and news without signing in.',
};

export const PERMISSION_LABELS: Record<Permission, string> = {
  'admin.access': 'Access admin console',
  'tournaments.view': 'View tournaments',
  'tournaments.create': 'Create tournaments',
  'tournaments.update': 'Edit tournaments',
  'tournaments.delete': 'Delete tournaments',
  'registrations.view': 'View registrations',
  'registrations.manage': 'Verify payments and approve registrations',
  'areas.view': 'View tournament areas',
  'areas.manage': 'Add, edit and delete areas',
  'organizers.view': 'View organizers',
  'organizers.manage': 'Add, edit and assign organizers',
  'payments.view': 'View payment transactions',
  'payments.manage': 'Review payment transactions',
  'revenue.view': 'View revenue reports',
  'organizer.access': 'Access assigned organizer desk',
  'teams.view': 'View teams',
  'teams.manage': 'Manage teams',
  'players.view': 'View players',
  'players.manage': 'Manage players and captains',
  'announcements.view': 'View announcements',
  'announcements.manage': 'Manage announcements',
  'content.view': 'View website content',
  'content.manage': 'Edit website content',
  'fixtures.view': 'View fixtures',
  'fixtures.manage': 'Manage fixtures',
  'matches.view': 'View matches',
  'matches.operate': 'Operate live matches',
  'users.view': 'View users',
  'users.manage': 'Manage users and roles',
  'invitations.view': 'View invitations',
  'invitations.manage': 'Invite and revoke team members',
  'settings.view': 'View settings',
  'settings.manage': 'Change settings',
  'audit.view': 'View audit log',
};

export const PERMISSION_GROUPS: { label: string; permissions: Permission[] }[] = [
  { label: 'Access', permissions: ['admin.access', 'audit.view'] },
  {
    label: 'Tournaments',
    permissions: [
      'tournaments.view',
      'tournaments.create',
      'tournaments.update',
      'tournaments.delete',
    ],
  },
  {
    label: 'Registrations',
    permissions: ['registrations.view', 'registrations.manage'],
  },
  {
    label: 'Areas, organizers & payments',
    permissions: [
      'areas.view',
      'areas.manage',
      'organizers.view',
      'organizers.manage',
      'payments.view',
      'payments.manage',
      'revenue.view',
      'organizer.access',
    ],
  },
  { label: 'Teams & players', permissions: ['teams.view', 'teams.manage', 'players.view', 'players.manage'] },
  { label: 'Fixtures', permissions: ['fixtures.view', 'fixtures.manage'] },
  { label: 'Matches', permissions: ['matches.view', 'matches.operate'] },
  { label: 'Communication', permissions: ['announcements.view', 'announcements.manage', 'content.view', 'content.manage'] },
  { label: 'People', permissions: ['users.view', 'users.manage', 'invitations.view', 'invitations.manage'] },
  { label: 'Settings', permissions: ['settings.view', 'settings.manage'] },
];

export const ROLE_PERMISSIONS: Record<AppRole, readonly Permission[]> = {
  super_admin: Object.keys(PERMISSION_LABELS) as Permission[],
  tournament_admin: [
    'admin.access',
    'tournaments.view',
    'tournaments.create',
    'tournaments.update',
    'tournaments.delete',
    'teams.view',
    'teams.manage',
    'players.view',
    'players.manage',
    'announcements.view',
    'announcements.manage',
    'content.view',
    'fixtures.view',
    'fixtures.manage',
    'matches.view',
    'matches.operate',
    'users.view',
    'invitations.view',
    'settings.view',
    'registrations.view',
    'registrations.manage',
    'areas.view',
    'organizers.view',
    'payments.view',
    'payments.manage',
    'revenue.view',
  ],
  fixture_manager: [
    'admin.access',
    'tournaments.view',
    'teams.view',
    'players.view',
    'announcements.view',
    'fixtures.view',
    'fixtures.manage',
    'matches.view',
    'settings.view',
    'registrations.view',
    'areas.view',
    'organizers.view',
    'revenue.view',
  ],
  match_operator: [
    'admin.access',
    'tournaments.view',
    'teams.view',
    'players.view',
    'announcements.view',
    'fixtures.view',
    'matches.view',
    'matches.operate',
    'registrations.view',
    'areas.view',
    'organizers.view',
  ],
  organizer: [
    'admin.access',
    'tournaments.view',
    'registrations.view',
    'registrations.manage',
    'areas.view',
    'organizers.view',
    'payments.view',
    'payments.manage',
    'revenue.view',
    'organizer.access',
  ],
  public_viewer: [
    'tournaments.view',
    'teams.view',
    'players.view',
    'announcements.view',
    'content.view',
    'fixtures.view',
    'matches.view',
    'areas.view',
  ],
};

/** Super Admin is unconditional; explicit grants/denies refine the other roles. */
export function hasPermission(
  user: Pick<AppUser, 'role' | 'permissionOverrides' | 'status'> | null | undefined,
  permission: Permission,
): boolean {
  if (!user || user.status !== 'active') return false;
  if (user.role === 'super_admin') return true;
  const override = user.permissionOverrides?.[permission];
  if (typeof override === 'boolean') return override;
  return ROLE_PERMISSIONS[user.role].includes(permission);
}

export function hasAnyPermission(
  user: Pick<AppUser, 'role' | 'permissionOverrides' | 'status'> | null | undefined,
  permissions: readonly Permission[],
): boolean {
  return permissions.some((permission) => hasPermission(user, permission));
}

export function hasRole(user: Pick<AppUser, 'role'> | null | undefined, ...roles: AppRole[]): boolean {
  return Boolean(user && roles.includes(user.role));
}

export function isStaff(user: Pick<AppUser, 'role'> | null | undefined): boolean {
  return hasRole(user, ...STAFF_ROLES);
}

export function isSuperAdmin(user: Pick<AppUser, 'role'> | null | undefined): boolean {
  return hasRole(user, 'super_admin');
}

export function defaultLandingRoute(user: Pick<AppUser, 'role' | 'status'> | null | undefined): string {
  if (user?.status === 'pending') return '/pending';
  return isStaff(user) ? '/admin' : '/';
}
