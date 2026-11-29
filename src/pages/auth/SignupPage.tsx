import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AlertTriangle, Eye, EyeOff, LockKeyhole, Mail, ShieldCheck, UserRound } from 'lucide-react';
import { AuthShell } from '@/components/auth/AuthShell';
import { LoadingBlock } from '@/components/ui/Feedback';
import { formatDateTime } from '@/lib/format';
import { toFriendlyError } from '@/lib/errors';
import { ROLE_DESCRIPTIONS, ROLE_LABELS } from '@/lib/permissions';
import { signUp } from '@/services/auth-service';
import { functionsApi, type InvitationPreviewDTO } from '@/services/functions-api';
import { useAuth } from '@/store/AuthProvider';
import { useToast } from '@/store/ToastProvider';

export function SignupPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const inviteToken = new URLSearchParams(location.search).get('invite');
  const { profile, loading } = useAuth();
  const { notify } = useToast();

  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState(false);
  const [preview, setPreview] = useState<InvitationPreviewDTO | null>(null);
  const [previewLoading, setPreviewLoading] = useState(Boolean(inviteToken));
  const [previewError, setPreviewError] = useState<string | null>(null);

  useEffect(() => {
    setError(null);
    setPreview(null);
    setPreviewError(null);

    if (!inviteToken) {
      setPreviewLoading(false);
      return;
    }

    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(inviteToken)) {
      setPreviewError('This invitation link is invalid.');
      setPreviewLoading(false);
      return;
    }

    let active = true;
    setPreviewLoading(true);
    functionsApi
      .getInvitationPreview(inviteToken)
      .then((invitation) => {
        if (!active) return;
        setPreview(invitation);
      })
      .catch((invitationError: unknown) => {
        if (!active) return;
        setPreviewError(toFriendlyError(invitationError));
      })
      .finally(() => {
        if (active) setPreviewLoading(false);
      });

    return () => {
      active = false;
    };
  }, [inviteToken]);

  useEffect(() => {
    if (created && !loading && profile && inviteToken) {
      navigate(`/invite?token=${encodeURIComponent(inviteToken)}`, { replace: true });
    }
  }, [created, loading, profile, navigate, inviteToken]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!preview || preview.status !== 'pending') return;

    setBusy(true);
    setError(null);
    try {
      await signUp(name, preview.email, password);
      setCreated(true);
      notify('Staff account created. Opening your invitation…', 'success');
    } catch (signUpError) {
      setError(toFriendlyError(signUpError));
    } finally {
      setBusy(false);
    }
  };

  const dangerNoticeStyle = {
    background: 'color-mix(in srgb, var(--danger) 10%, transparent)',
    borderColor: 'color-mix(in srgb, var(--danger) 22%, transparent)',
  };
  const warningNoticeStyle = {
    background: 'color-mix(in srgb, var(--warning) 10%, transparent)',
    borderColor: 'color-mix(in srgb, var(--warning) 22%, transparent)',
  };
  const signInLink = inviteToken ? `/login?invite=${encodeURIComponent(inviteToken)}` : '/login';

  if (created) {
    return (
      <AuthShell
        eyebrow="Team invitation"
        title="Account created"
        description="Opening your invitation…"
        footer={<Link to="/" className="link-button">Return to public site</Link>}
      >
        <LoadingBlock rows={1} />
      </AuthShell>
    );
  }

  return (
    <AuthShell
      eyebrow={preview ? 'Team invitation' : 'Invitation required'}
      title={preview ? 'Create your staff account' : 'Staff accounts are invite-only'}
      description={preview
        ? `You were invited to join as ${ROLE_LABELS[preview.role]}. Set a password to finish.`
        : 'Visitors and viewers can browse published tournaments without an account. To join the team, open the invitation link from your administrator.'}
      footer={preview ? (
        <>Already have an account? <Link to={signInLink} className="link-button">Sign in</Link></>
      ) : (
        <>
          Just here to watch? <Link to="/tournaments" className="link-button">Browse tournaments</Link>
          <div style={{ marginTop: 8 }}><Link to={signInLink} className="link-button">Staff sign in</Link></div>
        </>
      )}
    >
      {!inviteToken ? (
        <div className="notice" style={warningNoticeStyle}>
          <AlertTriangle size={18} />
          <span>Public tournaments are open to everyone. Staff accounts can only be created from an administrator's invitation link.</span>
        </div>
      ) : previewLoading ? (
        <LoadingBlock rows={2} />
      ) : previewError ? (
        <div className="notice" style={dangerNoticeStyle}>
          <AlertTriangle size={18} /> <span>{previewError}</span>
        </div>
      ) : preview && preview.status !== 'pending' ? (
        <div className="notice" style={warningNoticeStyle}>
          <AlertTriangle size={18} />
          <span>This invitation is no longer pending. Ask an administrator for a new link.</span>
        </div>
      ) : preview ? (
        <>
          {error && (
            <div className="notice" style={{ ...dangerNoticeStyle, marginBottom: 18 }}>{error}</div>
          )}

          <div className="glass-subtle" style={{ padding: 18, borderRadius: 18, marginBottom: 20, display: 'grid', gap: 10 }}>
            <div className="row-between wrap">
              <span className="row muted" style={{ gap: 8, fontSize: '0.84rem' }}><Mail size={16} /> Invited email</span>
              <strong style={{ fontSize: '0.9rem' }}>{preview.email}</strong>
            </div>
            <div className="divider" style={{ margin: 0 }} />
            <div>
              <span className="row muted" style={{ gap: 8, fontSize: '0.84rem' }}><ShieldCheck size={16} /> Staff role</span>
              <strong style={{ display: 'block', margin: '6px 0' }}>{ROLE_LABELS[preview.role]}</strong>
              <p style={{ margin: 0, fontSize: '0.84rem' }}>{ROLE_DESCRIPTIONS[preview.role]}</p>
            </div>
            <div className="divider" style={{ margin: 0 }} />
            <div className="row-between wrap" style={{ fontSize: '0.84rem' }}>
              <span className="muted">Invited by <strong style={{ color: 'var(--text)' }}>{preview.invitedByName}</strong></span>
              <span className="muted">Expires {formatDateTime(new Date(preview.expiresAt))}</span>
            </div>
          </div>

          <form onSubmit={handleSubmit}>
            <div className="field">
              <label htmlFor="name">Display name</label>
              <div className="input-affix">
                <UserRound size={17} />
                <input id="name" className="input" autoComplete="name" placeholder="Your name" value={name} onChange={(event) => setName(event.target.value)} required />
              </div>
            </div>
            <div className="field">
              <label htmlFor="email">Email address</label>
              <div className="input-affix">
                <Mail size={17} />
                <input id="email" className="input" type="email" value={preview.email} readOnly />
              </div>
              <span className="field-hint">This address comes from the invitation and cannot be changed.</span>
            </div>
            <div className="field">
              <label htmlFor="password">Password</label>
              <div className="input-affix">
                <LockKeyhole size={17} />
                <input
                  id="password"
                  className="input"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  placeholder="At least 6 characters"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  minLength={6}
                  required
                />
                <button type="button" className="affix-action" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? 'Hide password' : 'Show password'}>
                  {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
              <span className="field-hint">Your role is applied when you accept the invitation, but admin access stays locked until hossenahmedjony@gmail.com approves it.</span>
            </div>
            <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={busy}>
              {busy ? <span className="spinner" /> : null} {busy ? 'Creating account…' : 'Create staff account'}
            </button>
          </form>
        </>
      ) : null}
    </AuthShell>
  );
}
