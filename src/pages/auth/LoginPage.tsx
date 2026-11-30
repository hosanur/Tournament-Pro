import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, LockKeyhole, Mail } from 'lucide-react';
import { AuthShell } from '@/components/auth/AuthShell';
import { isGoogleSignInEnabled } from '@/config/supabase';
import { toFriendlyError } from '@/lib/errors';
import { defaultLandingRoute } from '@/lib/permissions';
import { signIn, signInWithGoogle } from '@/services/auth-service';
import { useAuth } from '@/store/AuthProvider';
import { useToast } from '@/store/ToastProvider';

export function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { profile, loading } = useAuth();
  const { notify } = useToast();
  const query = new URLSearchParams(location.search);
  const from = (location.state as { from?: string } | null)?.from;
  const inviteToken = query.get('invite');
  const next = query.get('next');
  const destination = inviteToken
    ? `/invite?token=${encodeURIComponent(inviteToken)}`
    : next && next.startsWith('/')
      ? next
      : (from ?? '__auto__');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingRedirect, setPendingRedirect] = useState<string | null>(null);

  useEffect(() => {
    if (!pendingRedirect || loading || !profile) return;
    const destination = pendingRedirect === '__auto__' ? defaultLandingRoute(profile) : pendingRedirect;
    navigate(destination, { replace: true });
    setPendingRedirect(null);
  }, [pendingRedirect, loading, profile, navigate]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await signIn(email, password);
      setPendingRedirect(destination);
      notify('Welcome back!', 'success');
    } catch (signInError) {
      setError(toFriendlyError(signInError));
    } finally {
      setBusy(false);
    }
  };

  const handleGoogle = async () => {
    setBusy(true);
    setError(null);
    try {
      await signInWithGoogle();
      setPendingRedirect(destination);
      notify('Signed in with Google.', 'success');
    } catch (googleError) {
      setError(toFriendlyError(googleError));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell
      eyebrow={inviteToken ? 'Team invitation' : 'Secure access'}
      title={inviteToken ? 'Sign in to accept' : 'Sign in'}
      description={inviteToken
        ? 'Sign in with the invited email to accept your team invitation.'
        : 'Sign in with your player or staff account. Staff roles stay pending until hossenahmedjony@gmail.com approves them; viewers can browse tournaments without an account.'}
      footer={
        <>
          New player? <Link to="/join" className="link-button">Create a player account</Link>
          <div style={{ marginTop: 8 }}>
            Just here to watch? <Link to="/tournaments" className="link-button">Browse as a viewer</Link>
          </div>
          <div style={{ marginTop: 8 }}><Link to="/forgot-password" className="link-button">Forgot your password?</Link></div>
        </>
      }
    >
      {error && <div className="notice" style={{ marginBottom: 18, background: 'color-mix(in srgb, var(--danger) 10%, transparent)', borderColor: 'color-mix(in srgb, var(--danger) 22%, transparent)' }}>{error}</div>}

      <form onSubmit={handleSubmit}>
        <div className="field">
          <label htmlFor="email">Email address</label>
          <div className="input-affix">
            <Mail size={17} />
            <input id="email" className="input" type="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={(event) => setEmail(event.target.value)} required />
          </div>
        </div>
        <div className="field">
          <label htmlFor="password">Password</label>
          <div className="input-affix">
            <LockKeyhole size={17} />
            <input
              id="password"
              className="input"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              placeholder="Your password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
            <button type="button" className="affix-action" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? 'Hide password' : 'Show password'}>
              {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
          </div>
        </div>
        <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={busy}>
          {busy ? <span className="spinner" /> : null} {busy ? 'Signing in…' : 'Sign in'}
        </button>
      </form>

      {isGoogleSignInEnabled ? (
        <>
          <div className="auth-separator">or continue with</div>
          <button type="button" className="btn btn-google btn-block" onClick={handleGoogle} disabled={busy}>
            <strong className="text-gradient" style={{ fontSize: 19, lineHeight: 1 }}>G</strong> Google
          </button>
        </>
      ) : null}
    </AuthShell>
  );
}
