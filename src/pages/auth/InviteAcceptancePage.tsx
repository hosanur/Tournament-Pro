import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, ShieldCheck, TicketCheck } from 'lucide-react';
import { AuthShell } from '@/components/auth/AuthShell';
import { LoadingBlock } from '@/components/ui/Feedback';
import { ROLE_DESCRIPTIONS, ROLE_LABELS } from '@/lib/permissions';
import { formatDateTime } from '@/lib/format';
import { toFriendlyError } from '@/lib/errors';
import { functionsApi, type InvitationPreviewDTO } from '@/services/functions-api';
import { useAuth } from '@/store/AuthProvider';
import { useToast } from '@/store/ToastProvider';

export function InviteAcceptancePage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') ?? '';
  const navigate = useNavigate();
  const { isAuthenticated, supabaseUser, refreshProfile } = useAuth();
  const { notify } = useToast();

  const [preview, setPreview] = useState<InvitationPreviewDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadPreview = useCallback(async () => {
    if (!token) {
      setError('This invitation link is missing its token.');
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      setPreview(await functionsApi.getInvitationPreview(token));
      setError(null);
    } catch (previewError) {
      setError(toFriendlyError(previewError));
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadPreview();
  }, [loadPreview]);

  const accept = async () => {
    setBusy(true);
    setError(null);
    try {
      await functionsApi.acceptInvitation(token);
      await refreshProfile();
      notify('Invitation accepted. Your role is awaiting approval.', 'success');
      navigate('/pending', { replace: true });
    } catch (acceptError) {
      setError(toFriendlyError(acceptError));
    } finally {
      setBusy(false);
    }
  };

  const emailMismatch = Boolean(preview && supabaseUser?.email && supabaseUser.email.toLowerCase() !== preview.email.toLowerCase());

  return (
    <AuthShell
      eyebrow="Team invitation"
      title="You're invited to join the team"
      description="Review the role below before accepting. Accepted roles are written securely by a database function."
      footer={<Link to="/" className="link-button">Return to public site</Link>}
    >
      {loading ? (
        <LoadingBlock rows={2} />
      ) : error ? (
        <div className="notice" style={{ background: 'color-mix(in srgb, var(--danger) 10%, transparent)', borderColor: 'color-mix(in srgb, var(--danger) 22%, transparent)' }}>
          <AlertTriangle size={18} /> <span>{error}</span>
        </div>
      ) : preview ? (
        <div className="stack">
          <div className="glass-subtle" style={{ padding: 20, borderRadius: 20, display: 'grid', gap: 14 }}>
            <div className="row-between wrap">
              <span className="row muted" style={{ gap: 8, fontSize: '0.84rem' }}><TicketCheck size={16} /> Invited email</span>
              <strong style={{ fontSize: '0.9rem' }}>{preview.email}</strong>
            </div>
            <div className="divider" style={{ margin: 0 }} />
            <div>
              <span className="row muted" style={{ gap: 8, fontSize: '0.84rem' }}><ShieldCheck size={16} /> Role</span>
              <strong style={{ display: 'block', margin: '6px 0' }}>{ROLE_LABELS[preview.role]}</strong>
              <p style={{ margin: 0, fontSize: '0.84rem' }}>{ROLE_DESCRIPTIONS[preview.role]}</p>
            </div>
            <div className="divider" style={{ margin: 0 }} />
            <div className="row-between wrap" style={{ fontSize: '0.84rem' }}>
              <span className="muted">Invited by <strong style={{ color: 'var(--text)' }}>{preview.invitedByName}</strong></span>
              <span className="muted">Expires {formatDateTime(new Date(preview.expiresAt))}</span>
            </div>
            {preview.status !== 'pending' && <span className="badge badge-warning">This invitation is no longer pending</span>}
          </div>

          {emailMismatch && (
            <div className="notice" style={{ background: 'color-mix(in srgb, var(--warning) 10%, transparent)', borderColor: 'color-mix(in srgb, var(--warning) 22%, transparent)' }}>
              <AlertTriangle size={18} />
              <span>You are signed in as <strong>{supabaseUser?.email}</strong>. Sign in with <strong>{preview.email}</strong> to accept this invite.</span>
            </div>
          )}

          {isAuthenticated ? (
            <button type="button" className="btn btn-primary btn-lg btn-block" onClick={accept} disabled={busy || emailMismatch || preview.status !== 'pending'}>
              {busy ? <span className="spinner" /> : <CheckCircle2 size={18} />}
              {busy ? 'Accepting…' : 'Accept invitation'}
            </button>
          ) : (
            <div className="stack">
              <Link to={`/signup?invite=${encodeURIComponent(token)}`} className="btn btn-primary btn-lg btn-block">Create staff account</Link>
              <Link to={`/login?invite=${encodeURIComponent(token)}`} className="btn btn-glass btn-block">I already have an account</Link>
            </div>
          )}
        </div>
      ) : null}
    </AuthShell>
  );
}
