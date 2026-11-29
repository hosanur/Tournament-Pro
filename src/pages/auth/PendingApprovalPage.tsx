import { useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { Clock3, LogOut, RefreshCw, ShieldCheck } from 'lucide-react';
import { AuthShell } from '@/components/auth/AuthShell';
import { RoleBadge, UserStatusBadge } from '@/components/domain/RoleBadge';
import { LoadingScreen } from '@/components/ui/Feedback';
import { toFriendlyError } from '@/lib/errors';
import { defaultLandingRoute } from '@/lib/permissions';
import { useAuth } from '@/store/AuthProvider';

export function PendingApprovalPage() {
  const { profile, loading, isAuthenticated, refreshProfile, signOut } = useAuth();
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (loading) return <LoadingScreen />;
  if (!isAuthenticated) return <Navigate to="/login" state={{ from: '/pending' }} replace />;
  if (profile?.status === 'active') return <Navigate to={defaultLandingRoute(profile)} replace />;

  const refresh = async () => {
    setRefreshing(true);
    setError(null);
    try {
      await refreshProfile();
    } catch (refreshError) {
      setError(toFriendlyError(refreshError));
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <AuthShell
      eyebrow="Access review"
      title="Your account is pending approval"
      description="You are signed in, but admin access opens only after hossenahmedjony@gmail.com approves this account."
      footer={
        <>
          Just here to watch? <Link to="/" className="link-button">Browse the public site</Link>
        </>
      }
    >
      {profile ? (
        <div className="glass-subtle" style={{ padding: 20, borderRadius: 18, display: 'grid', gap: 14, marginBottom: 20 }}>
          <div className="row-between wrap" style={{ gap: 10 }}>
            <span className="muted" style={{ fontSize: '0.84rem' }}>Signed in as</span>
            <strong style={{ fontSize: '0.9rem' }}>{profile.email}</strong>
          </div>
          <div className="divider" style={{ margin: 0 }} />
          <div className="row-between wrap" style={{ gap: 10 }}>
            <span className="muted" style={{ fontSize: '0.84rem' }}>Requested role</span>
            <RoleBadge role={profile.role} />
          </div>
          <div className="row-between wrap" style={{ gap: 10 }}>
            <span className="muted" style={{ fontSize: '0.84rem' }}>Account status</span>
            <UserStatusBadge status={profile.status} />
          </div>
        </div>
      ) : (
        <div className="notice" style={{ marginBottom: 20 }}>
          <ShieldCheck size={18} /> <span>Your profile could not be loaded. Sign out and sign in again.</span>
        </div>
      )}

      <div className="notice" style={{ marginBottom: 20 }}>
        <Clock3 size={18} />
        <span>Nothing else is required from you. Reopen this page after the approver has reviewed your account.</span>
      </div>

      {error && (
        <div className="notice" style={{ marginBottom: 18, background: 'color-mix(in srgb, var(--danger) 10%, transparent)', borderColor: 'color-mix(in srgb, var(--danger) 22%, transparent)' }}>
          {error}
        </div>
      )}

      <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
        <button type="button" className="btn btn-primary" onClick={refresh} disabled={refreshing || !profile}>
          {refreshing ? <span className="spinner" /> : <RefreshCw size={17} />}
          {refreshing ? 'Checking…' : 'Check again'}
        </button>
        <button type="button" className="btn btn-glass" onClick={() => void signOut()}>
          <LogOut size={17} /> Sign out
        </button>
      </div>
    </AuthShell>
  );
}
