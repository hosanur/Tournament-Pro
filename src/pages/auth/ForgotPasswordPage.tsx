import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Mail } from 'lucide-react';
import { AuthShell } from '@/components/auth/AuthShell';
import { toFriendlyError } from '@/lib/errors';
import { requestPasswordReset } from '@/services/auth-service';

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await requestPasswordReset(email);
      setSent(true);
    } catch (resetError) {
      setError(toFriendlyError(resetError));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell
      eyebrow="Account recovery"
      title="Reset your password"
      description="Enter your email and Supabase will send a secure reset link."
      footer={<Link to="/login" className="link-button">Back to sign in</Link>}
    >
      {sent ? (
        <div className="notice">
          <CheckCircle2 size={18} />
          <span>If an account exists for <strong>{email}</strong>, a reset link is on its way. Check your inbox and spam folder.</span>
        </div>
      ) : (
        <form onSubmit={handleSubmit}>
          {error && <div className="notice" style={{ marginBottom: 18, background: 'color-mix(in srgb, var(--danger) 10%, transparent)', borderColor: 'color-mix(in srgb, var(--danger) 22%, transparent)' }}>{error}</div>}
          <div className="field">
            <label htmlFor="email">Email address</label>
            <div className="input-affix">
              <Mail size={17} />
              <input id="email" className="input" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
            </div>
          </div>
          <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={busy}>
            {busy ? <span className="spinner" /> : null} {busy ? 'Sending…' : 'Send reset link'}
          </button>
        </form>
      )}
    </AuthShell>
  );
}
