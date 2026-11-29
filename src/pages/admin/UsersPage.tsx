import { useMemo, useState } from 'react';
import { Search, ShieldCheck, Trash2, UserCog } from 'lucide-react';
import { Avatar, PageHeader, SectionTitle } from '@/components/ui/common';
import { EmptyState, ErrorState, LoadingBlock } from '@/components/ui/Feedback';
import { ConfirmDialog, Modal } from '@/components/ui/Modal';
import { PermissionGate } from '@/components/auth/RouteGuards';
import { RoleBadge, UserStatusBadge } from '@/components/domain/RoleBadge';
import { ALL_ROLES, PERMISSION_GROUPS, PERMISSION_LABELS, ROLE_LABELS } from '@/lib/permissions';
import { toFriendlyError } from '@/lib/errors';
import { formatDate } from '@/lib/format';
import { functionsApi } from '@/services/functions-api';
import { useUsers } from '@/hooks/useDomainData';
import { useAuth } from '@/store/AuthProvider';
import { useToast } from '@/store/ToastProvider';
import type { AppRole, AppUser, Permission, UserStatus } from '@/types';

interface EditState {
  uid: string;
  displayName: string;
  role: AppRole;
  status: UserStatus;
  permissionOverrides: Partial<Record<Permission, boolean>>;
}

export function UsersPage() {
  const { data: users, loading, error } = useUsers();
  const { profile, refreshProfile } = useAuth();
  const { notify } = useToast();
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<EditState | null>(null);
  const [saving, setSaving] = useState(false);
  const [approvingUid, setApprovingUid] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AppUser | null>(null);
  const [deleting, setDeleting] = useState(false);

  const isApprover =
    profile?.status === 'active' &&
    profile.role === 'super_admin' &&
    profile.email.toLowerCase() === 'hossenahmedjony@gmail.com';

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return users;
    return users.filter((user) =>
      [user.displayName, user.email, ROLE_LABELS[user.role]].some((value) => value.toLowerCase().includes(needle)),
    );
  }, [users, query]);

  const openEditor = (user: AppUser) => {
    setEditing({
      uid: user.uid,
      displayName: user.displayName,
      role: user.role,
      status: user.status,
      permissionOverrides: { ...user.permissionOverrides },
    });
  };

  const toggleOverride = (permission: Permission, value: boolean | undefined) => {
    setEditing((current) => {
      if (!current) return current;
      const overrides = { ...current.permissionOverrides };
      if (value === undefined) delete overrides[permission];
      else overrides[permission] = value;
      return { ...current, permissionOverrides: overrides };
    });
  };

  const save = async () => {
    if (!editing) return;
    setSaving(true);
    try {
      await functionsApi.updateUser({
        uid: editing.uid,
        role: editing.role,
        status: editing.status,
        permissionOverrides: editing.permissionOverrides,
      });
      if (editing.uid === profile?.uid) await refreshProfile();
      notify('User access updated.', 'success');
      setEditing(null);
    } catch (saveError) {
      notify(toFriendlyError(saveError), 'error');
    } finally {
      setSaving(false);
    }
  };

  const approve = async (user: AppUser) => {
    setApprovingUid(user.uid);
    try {
      await functionsApi.approveUser(user.uid);
      notify(`${user.displayName} is now active.`, 'success');
    } catch (approveError) {
      notify(toFriendlyError(approveError), 'error');
    } finally {
      setApprovingUid(null);
    }
  };

  const remove = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await functionsApi.deleteUser(deleteTarget.uid);
      notify(`${deleteTarget.displayName} deleted.`, 'success');
      setDeleteTarget(null);
    } catch (deleteError) {
      notify(toFriendlyError(deleteError), 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="stack">
      <PageHeader
        eyebrow="Administration"
        title="Users & roles"
        description="Review accounts, approve pending staff, assign roles, remove access and delete accounts. Changes are enforced server-side."
        actions={<PermissionGate permission="users.manage"><span className="badge badge-brand"><ShieldCheck size={13} /> Manage access enabled</span></PermissionGate>}
      />

      <div className="glass glass-card card-flat">
        <div className="row-between wrap" style={{ marginBottom: 18 }}>
          <SectionTitle title={`${filtered.length} account${filtered.length === 1 ? '' : 's'}`} subtitle="Live from Postgres" />
          <div className="input-affix" style={{ maxWidth: 280 }}>
            <Search size={16} />
            <input className="input" placeholder="Search users…" value={query} onChange={(event) => setQuery(event.target.value)} />
          </div>
        </div>

        {loading ? (
          <LoadingBlock rows={4} />
        ) : error ? (
          <ErrorState message={error} />
        ) : filtered.length === 0 ? (
          <EmptyState icon={<UserCog size={26} />} title="No users found" description="Accounts appear here after their first sign-in, or when an invitation is accepted." />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Member</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th>Overrides</th>
                  <th>Joined</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {filtered.map((user) => (
                  <tr key={user.uid}>
                    <td>
                      <div className="row">
                        <Avatar name={user.displayName} email={user.email} src={user.photoURL} size="sm" />
                        <div style={{ minWidth: 0 }}>
                          <strong style={{ display: 'block', fontSize: '0.88rem' }}>{user.displayName}</strong>
                          <span className="faint" style={{ fontSize: '0.78rem' }}>{user.email}</span>
                        </div>
                      </div>
                    </td>
                    <td><RoleBadge role={user.role} /></td>
                    <td><UserStatusBadge status={user.status} /></td>
                    <td>{Object.keys(user.permissionOverrides).length || '—'}</td>
                    <td className="muted" style={{ fontSize: '0.82rem' }}>{formatDate(user.createdAt)}</td>
                    <td>
                      <PermissionGate permission="users.manage">
                        <div className="row" style={{ gap: 6 }}>
                          {user.status === 'pending' && isApprover && (
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              onClick={() => approve(user)}
                              disabled={approvingUid === user.uid}
                              title="Approve this account for staff access"
                            >
                              {approvingUid === user.uid ? <span className="spinner" /> : <ShieldCheck size={14} />}
                              Approve
                            </button>
                          )}
                          <button type="button" className="btn btn-glass btn-sm" onClick={() => openEditor(user)}>Edit access</button>
                          {user.uid !== profile?.uid && user.email.toLowerCase() !== 'hossenahmedjony@gmail.com' && (
                            <button
                              type="button"
                              className="btn btn-danger btn-sm btn-icon"
                              aria-label={`Delete ${user.displayName}`}
                              onClick={() => setDeleteTarget(user)}
                            >
                              <Trash2 size={15} />
                            </button>
                          )}
                        </div>
                      </PermissionGate>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title="Edit user access"
        description={editing ? `${editing.displayName} · ${editing.uid}` : ''}
        wide
        footer={
          <>
            <button type="button" className="btn btn-glass" onClick={() => setEditing(null)} disabled={saving}>Cancel</button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={save}
              disabled={saving || (editing?.status === 'pending' && !isApprover)}
            >
              {saving && <span className="spinner" />} Save changes
            </button>
          </>
        }
      >
        {editing && (
          <div className="stack">
            <div className="grid-2">
              <div className="field">
                <label htmlFor="edit-role">Role</label>
                <select id="edit-role" className="select" value={editing.role} onChange={(event) => setEditing({ ...editing, role: event.target.value as AppRole })}>
                  {ALL_ROLES.map((role) => <option key={role} value={role}>{ROLE_LABELS[role]}</option>)}
                </select>
              </div>
              <div className="field">
                <label htmlFor="edit-status">Account status</label>
                <select
                  id="edit-status"
                  className="select"
                  value={editing.status}
                  onChange={(event) => setEditing({ ...editing, status: event.target.value as UserStatus })}
                >
                  <option value="pending" disabled>Pending · approval required</option>
                  <option value="active">Active</option>
                  <option value="suspended">Suspended</option>
                </select>
                <span className="field-hint">
                  Pending accounts can only be activated by hossenahmedjony@gmail.com.
                </span>
              </div>
            </div>

            <div className="divider" />
            <div>
              <h3 style={{ fontSize: '1rem' }}>Permission overrides</h3>
              <p style={{ fontSize: '0.82rem', margin: '4px 0 16px' }}>
                Inherit uses the role default. Grant or deny overrides the default for this user only.
              </p>
              <div className="stack" style={{ gap: 18 }}>
                {PERMISSION_GROUPS.map((group) => (
                  <div key={group.label}>
                    <span className="sidebar-section-label" style={{ padding: 0, marginBottom: 8 }}>{group.label}</span>
                    <div className="stack" style={{ gap: 8 }}>
                      {group.permissions.map((permission) => {
                        const value = editing.permissionOverrides[permission];
                        return (
                          <div key={permission} className="row-between glass-subtle" style={{ padding: '10px 14px', borderRadius: 12 }}>
                            <span style={{ fontSize: '0.85rem' }}>{PERMISSION_LABELS[permission]}</span>
                            <div className="row" style={{ gap: 6 }}>
                              {([undefined, true, false] as const).map((option) => (
                                <button
                                  key={String(option)}
                                  type="button"
                                  className={`btn btn-sm ${value === option ? 'btn-primary' : 'btn-ghost'}`}
                                  style={{ minHeight: 30, padding: '0 10px', fontSize: '0.74rem' }}
                                  onClick={() => toggleOverride(permission, option)}
                                >
                                  {option === undefined ? 'Inherit' : option ? 'Grant' : 'Deny'}
                                </button>
                              ))}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete this account?"
        message={`“${deleteTarget?.displayName ?? ''}” (${deleteTarget?.email ?? ''}) will lose access immediately. The Supabase Auth identity and staff profile are permanently deleted; audit history is kept.`}
        confirmLabel="Delete account"
        danger
        busy={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void remove()}
      />
    </div>
  );
}
