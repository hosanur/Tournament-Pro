import { Link, useLocation } from 'react-router-dom';
import { LockKeyhole } from 'lucide-react';
import { GlassCard, PageHeader } from '@/components/ui/common';

export function ForbiddenPage() {
  const location = useLocation();
  const reason = (location.state as { reason?: string } | null)?.reason;

  return (
    <div style={{ maxWidth: 720, margin: '0 auto' }}>
      <PageHeader eyebrow="403 · Access denied" title="You don't have access to this area." description={reason ?? 'Your current role does not include the permission required for this page.'} />
      <GlassCard style={{ textAlign: 'center' }}>
        <LockKeyhole size={34} style={{ color: 'var(--brand-500)', marginBottom: 18 }} />
        <p style={{ marginBottom: 24 }}>
          If you believe this is a mistake, ask a super admin to review your role or permission overrides.
        </p>
        <div className="row" style={{ justifyContent: 'center' }}>
          <Link to="/" className="btn btn-primary">Go home</Link>
          <Link to="/my-access" className="btn btn-glass">Check my access</Link>
        </div>
      </GlassCard>
    </div>
  );
}
