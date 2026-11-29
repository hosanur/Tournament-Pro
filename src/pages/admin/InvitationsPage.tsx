import { useState, type FormEvent } from 'react';
import { Copy, MailPlus, Send, ShieldCheck } from 'lucide-react';
import { Avatar, PageHeader, SectionTitle } from '@/components/ui/common';
import { EmptyState, ErrorState, LoadingBlock } from '@/components/ui/Feedback';
import { ConfirmDialog } from '@/components/ui/Modal';
import { PermissionGate } from '@/components/auth/RouteGuards';
import { InvitationStatusBadge, RoleBadge } from '@/components/domain/RoleBadge';
import { ASSIGNABLE_ROLES, ROLE_DESCRIPTIONS, ROLE_LABELS } from '@/lib/permissions';
import { toFriendlyError } from '@/lib/errors';
import { formatDate } from '@/lib/format';
import { publicAppUrl } from '@/config/supabase';
import { functionsApi } from '@/services/functions-api';
import { useInvitations } from '@/hooks/useDomainData';
import { useToast } from '@/store/ToastProvider';
import type { AppRole, Invitation } from '@/types';

export function InvitationsPage() {
  const { data: invitations, loading, error } = useInvitations();
  const { notify } = useToast();

  const [email, setEmail] = useState('');
  const [role, setRole] = useState<Exclude<AppRole, 'public_viewer'>>('match_operator');
  const [expiresInDays, setExpiresInDays] = useState(7);
  const [sending, setSending] = useState(false);
  const [revokeTarget, setRevokeTarget] = useState<Invitation | null>(null);
  const [revoking, setRevoking] = useState(false);

  const sendInvite = async (event: FormEvent) => {
    event.preventDefault();
    setSending(true);
    try {
      const result = await functionsApi.createInvitation({ email, role, expiresInDays });
      notify(`Invite sent to ${result.email}.`, 'success');
      setEmail('');
    } catch (sendError) {
      notify(toFriendlyError(sendError), 'error');
    } finally {
      setSending(false);
    }
  };

  const copyLink = async (token: string) => {
    const link = `${publicAppUrl}/invite?token=${encodeURIComponent(token)}`;
    try {
      await navigator.clipboard.writeText(link);
      notify('Invitation link copied.', 'success');
    } catch {
      notify(`Copy this link: ${link}`, 'info');
    }
  };

  const revoke = async () => {
    if (!revokeTarget) return;
    setRevoking(true);
    try {
      await functionsApi.revokeInvitation(revokeTarget.id);
      notify('Invitation revoked.', 'success');
      setRevokeTarget(null);
    } catch (revokeError) {
      notify(toFriendlyError(revokeError), 'error');
    } finally {
      setRevoking(false);
    }
  };

  return (
    <div className="stack">
      <PageHeader
        eyebrow="Administration"
        title="Invitations"
        description="Invite team members with a specific role. Tokens are validated server-side against the invited email."
      />

      <div className="grid-2">
        <PermissionGate permission="invitations.manage">
          <form className="glass glass-card" onSubmit={sendInvite}>
            <SectionTitle title="Invite a team member" subtitle="They will receive a secure, expiring link." />
            <div className="field" style={{ marginBottom: 16 }}>
              <label htmlFor="invite-email">Email address</label>
              <input id="invite-email" className="input" type="email" placeholder="colleague@example.com" value={email} onChange={(event) => setEmail(event.target.value)} required />
            </div>
            <div className="field" style={{ marginBottom: 16 }}>
              <label htmlFor="invite-role">Role</label>
              <select id="invite-role" className="select" value={role} onChange={(event) => setRole(event.target.value as Exclude<AppRole, 'public_viewer'>)}>
                {ASSIGNABLE_ROLES.map((option) => <option key={option} value={option}>{ROLE_LABELS[option]}</option>)}
              </select>
              <span className="field-hint">{ROLE_DESCRIPTIONS[role]}</span>
            </div>
            <div className="field" style={{ marginBottom: 22 }}>
              <label htmlFor="invite-expiry">Expires in (days)</label>
              <select id="invite-expiry" className="select" value={expiresInDays} onChange={(event) => setExpiresInDays(Number(event.target.value))}>
                {[1, 3, 7, 14, 30].map((days) => <option key={days} value={days}>{days} day{days === 1 ? '' : 's'}</option>)}
              </select>
            </div>
            <button type="submit" className="btn btn-primary btn-block btn-lg" disabled={sending}>
              {sending ? <span className="spinner" /> : <Send size={17} />} {sending ? 'Sending…' : 'Send invitation'}
            </button>
            <div className="notice" style={{ marginTop: 18 }}>
              <ShieldCheck size={17} />
              <span>Only super admins can create invitations. The database function validates the requester and the invited email before accepting.</span>
            </div>
          </form>
        </PermissionGate>

        <div className="glass glass-card card-flat">
          <SectionTitle title={`${invitations.length} invitation${invitations.length === 1 ? '' : 's'}`} subtitle="Pending and historical invites" />
          {loading ? (
            <LoadingBlock rows={3} />
          ) : error ? (
            <ErrorState message={error} />
          ) : invitations.length === 0 ? (
            <EmptyState icon={<MailPlus size={26} />} title="No invitations yet" description="Create your first invitation to add someone to the team." />
          ) : (
            <div className="stack" style={{ gap: 10, maxHeight: 520, overflowY: 'auto', paddingRight: 4 }}>
              {invitations.map((invitation) => (
                <div key={invitation.id} className="glass-subtle row-between wrap" style={{ padding: 14, borderRadius: 16, gap: 12 }}>
                  <div className="row" style={{ minWidth: 0 }}>
                    <Avatar name={invitation.email} size="sm" />
                    <div style={{ minWidth: 0 }}>
                      <strong style={{ display: 'block', fontSize: '0.86rem' }}>{invitation.email}</strong>
                      <span className="faint" style={{ fontSize: '0.75rem' }}>
                        {ROLE_LABELS[invitation.role]} · expires {formatDate(invitation.expiresAt)}
                      </span>
                    </div>
                  </div>
                  <div className="row wrap" style={{ gap: 8 }}>
                    <RoleBadge role={invitation.role} />
                    <InvitationStatusBadge status={invitation.status} />
                    {invitation.status === 'pending' && (
                      <PermissionGate permission="invitations.manage">
                        <button type="button" className="icon-button" aria-label="Copy invitation link" onClick={() => copyLink(invitation.token)}><Copy size={15} /></button>
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setRevokeTarget(invitation)}>Revoke</button>
                      </PermissionGate>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(revokeTarget)}
        title="Revoke invitation?"
        message={`The link for ${revokeTarget?.email ?? ''} will stop working immediately.`}
        confirmLabel="Revoke invitation"
        danger
        busy={revoking}
        onCancel={() => setRevokeTarget(null)}
        onConfirm={revoke}
      />
    </div>
  );
}
