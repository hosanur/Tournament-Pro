import { getSupabase } from '@/config/supabase';
import { toFriendlyError } from '@/lib/errors';
import type { AppRole, InvitationStatus, Permission, PermissionOverrides, UserStatus } from '@/types';

export interface CreateInvitationRequest {
  email: string;
  role: Exclude<AppRole, 'public_viewer'>;
  tournamentIds?: string[];
  expiresInDays?: number;
}

export interface CreateInvitationResponse {
  id: string;
  token: string;
  email: string;
  role: Exclude<AppRole, 'public_viewer'>;
  expiresAt: string;
}

export interface InvitationPreviewDTO {
  email: string;
  role: Exclude<AppRole, 'public_viewer'>;
  invitedByName: string;
  expiresAt: string;
  status: InvitationStatus;
}

export interface UpdateUserRequest {
  uid: string;
  role?: AppRole;
  status?: UserStatus;
  permissionOverrides?: PermissionOverrides;
  tournamentIds?: string[];
}

export interface UpdateUserResponse {
  uid: string;
  role: AppRole;
  status: UserStatus;
}

export interface ApproveUserResponse {
  uid: string;
  role: AppRole;
  status: 'active';
}

export interface DeleteUserResponse {
  uid: string;
  email: string;
}

export interface AcceptInvitationResponse {
  uid: string;
  role: AppRole;
  invitationId: string;
}

export interface RoleOption {
  role: Exclude<AppRole, 'public_viewer'>;
  label: string;
}

export interface PlatformStats {
  totalUsers: number;
  staffUsers: number;
  pendingInvitations: number;
  pendingUsers: number;
  tournaments: number;
}

type Row = Record<string, unknown>;

async function call<Response>(name: string, args: Record<string, unknown>): Promise<Response> {
  const supabase = getSupabase();
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw new Error(toFriendlyError(error));
  return data as Response;
}

function string(value: unknown): string {
  return typeof value === 'string' ? value : String(value ?? '');
}

export const functionsApi = {
  async createInvitation(data: CreateInvitationRequest): Promise<CreateInvitationResponse> {
    const row = await call<Row>('create_invitation', {
      p_email: data.email,
      p_role: data.role,
      p_tournament_ids: data.tournamentIds ?? [],
      p_expires_in_days: data.expiresInDays ?? 7,
    });
    return {
      id: string(row.id),
      token: string(row.token),
      email: string(row.email),
      role: row.role as CreateInvitationResponse['role'],
      expiresAt: string(row.expires_at),
    };
  },

  async getInvitationPreview(token: string): Promise<InvitationPreviewDTO> {
    const row = await call<Row>('get_invitation_preview', { p_token: token });
    return {
      email: string(row.email),
      role: row.role as InvitationPreviewDTO['role'],
      invitedByName: string(row.invited_by_name),
      expiresAt: string(row.expires_at),
      status: row.status as InvitationStatus,
    };
  },

  async acceptInvitation(token: string): Promise<AcceptInvitationResponse> {
    const row = await call<Row>('accept_invitation', { p_token: token });
    return {
      uid: string(row.uid),
      role: row.role as AppRole,
      invitationId: string(row.invitation_id),
    };
  },

  async revokeInvitation(invitationId: string): Promise<{ id: string }> {
    const row = await call<Row>('revoke_invitation', { p_invitation_id: invitationId });
    return { id: string(row.id) };
  },

  async updateUser(data: UpdateUserRequest): Promise<UpdateUserResponse> {
    const row = await call<Row>('update_user', {
      p_uid: data.uid,
      p_role: data.role ?? null,
      p_status: data.status ?? null,
      p_permission_overrides: data.permissionOverrides ?? null,
      p_tournament_ids: data.tournamentIds ?? null,
    });
    return {
      uid: string(row.uid),
      role: row.role as AppRole,
      status: row.status as UserStatus,
    };
  },

  async approveUser(uid: string, role?: AppRole): Promise<ApproveUserResponse> {
    const row = await call<Row>('approve_user_access', {
      p_uid: uid,
      p_role: role ?? null,
    });
    return {
      uid: string(row.uid),
      role: row.role as AppRole,
      status: 'active',
    };
  },

  async deleteUser(uid: string): Promise<DeleteUserResponse> {
    const row = await call<Row>('delete_user_account', { p_uid: uid });
    return {
      uid: string(row.uid),
      email: string(row.email),
    };
  },

  async getAssignableRoles(): Promise<RoleOption[]> {
    const rows = await call<Row[]>('get_assignable_roles', {});
    return (rows ?? []).map((row) => ({ role: row.role as RoleOption['role'], label: string(row.label) }));
  },

  async getPlatformStats(): Promise<PlatformStats> {
    const row = await call<Row>('get_platform_stats', {});
    return {
      totalUsers: Number(row.total_users ?? 0),
      staffUsers: Number(row.staff_users ?? 0),
      pendingInvitations: Number(row.pending_invitations ?? 0),
      pendingUsers: Number(row.pending_users ?? 0),
      tournaments: Number(row.tournaments ?? 0),
    };
  },

  async getPermissionCatalog(): Promise<{ permission: Permission; label: string }[]> {
    const rows = await call<Row[]>('get_permission_catalog', {});
    return (rows ?? []).map((row) => ({
      permission: row.permission as Permission,
      label: string(row.label),
    }));
  },
};
