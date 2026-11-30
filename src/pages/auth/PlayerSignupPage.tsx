import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AlertTriangle, Eye, EyeOff, LockKeyhole, Mail, ShieldCheck, UserRound } from 'lucide-react';
import { AuthShell } from '@/components/auth/AuthShell';
import { LoadingBlock } from '@/components/ui/Feedback';
import { toFriendlyError } from '@/lib/errors';
import { ensureUserProfile, signUp } from '@/services/auth-service';
import { useAuth } from '@/store/AuthProvider';
import { useToast } from '@/store/ToastProvider';

export function PlayerSignupPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const next = new URLSearchParams(location.search).get('next') || '/dashboard';
  const { profile, loading, refreshProfile } = useAuth();
  const { notify } = useToast();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState(false);
  const [needsConfirmation, setNeedsConfirmation] = useState(false);

  useEffect(() => {
    if (!created || needsConfirmation || loading || !profile || profile.status !== 'active') return;
    navigate(next.startsWith('/') ? next : '/dashboard', { replace: true });
  }, [created, needsConfirmation, loading, profile, navigate, next]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const result = await signUp(name, email, password);
      if (!result.hasSession) {
        setNeedsConfirmation(true);
        notify('Account created. Confirm your email to continue.', 'success');
        return;
      }
      if (result.user) await ensureUserProfile(result.user);
      await refreshProfile();
      setCreated(true);
      notify('Player account ready. You can now register for tournaments.', 'success');
    } catch (signUpError) {
      setError(toFriendlyError(signUpError));
    } finally {
      setBusy(false);
    }
  };

  if (needsConfirmation) {
    return (
      <AuthShell
        eyebrow="Player account"
        title="Check your inbox"
        description="Your account was created, but email confirmation is enabled. Open the confirmation link, then sign in to register."
        footer={<><Link to="/login" className="link-button">Sign in</Link> · <Link to="/tournaments" className="link-button">Browse tournaments</Link></>}
      >
        <div className="notice">
          <Mail size={18} />
          <span>We sent a confirmation link to <strong>{email}</strong>. Registration buttons stay available to viewers.</span>
        </div>
      </AuthShell>
    );
  }

  if (created) {
    return (
      <AuthShell
        eyebrow="Player account"
        title="You are in"
        description="Opening your registration dashboard…"
        footer={<Link to="/" className="link-button">Return to home</Link>}
      >
        <LoadingBlock rows={1} />
      </AuthShell>
    );
  }

  return (
    <AuthShell
      eyebrow="Player account"
      title="Join the arena"
      description="Create a free player account to register, submit payment proof, download receipts and track your schedules."
      footer={
        <>
          Already registered? <Link to={`/login${next !== '/dashboard' ? `?next=${encodeURIComponent(next)}` : ''}`} className="link-button">Sign in</Link>
          <div style={{ marginTop: 8 }}>
            Looking for a staff role? <Link to="/signup" className="link-button">Staff invitations</Link>
          </div>
        </>
      }
    >
      {error && (
        <div className="notice" style={{ marginBottom: 18, background: 'color-mix(in srgb, var(--danger) 10%, transparent)', borderColor: 'color-mix(in srgb, var(--danger) 22%, transparent)' }}>
          <AlertTriangle size={18} /> <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit}>
        <div className="field">
          <label htmlFor="player-name">Full name</label>
          <div className="input-affix">
            <UserRound size={17} />
            <input id="player-name" className="input" autoComplete="name" placeholder="Your name" value={name} onChange={(event) => setName(event.target.value)} required />
          </div>
        </div>
        <div className="field">
          <label htmlFor="player-email">Email address</label>
          <div className="input-affix">
            <Mail size={17} />
            <input id="player-email" className="input" type="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={(event) => setEmail(event.target.value)} required />
          </div>
        </div>
        <div className="field">
          <label htmlFor="player-password">Password</label>
          <div className="input-affix">
            <LockKeyhole size={17} />
            <input
              id="player-password"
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
          <span className="field-hint">This is a player account, not staff access. Admin roles still require an invitation and approval.</span>
        </div>
        <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={busy}>
          {busy ? <span className="spinner" /> : <ShieldCheck size={18} />} {busy ? 'Creating account…' : 'Create player account'}
        </button>
      </form>
    </AuthShell>
  );
}
