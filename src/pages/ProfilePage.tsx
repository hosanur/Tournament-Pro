import { Link } from 'react-router-dom';
import { ArrowRight, CalendarDays, ShieldCheck } from 'lucide-react';
import { Avatar, GlassCard, PageHeader, SectionTitle } from '@/components/ui/common';
import { formatDate } from '@/lib/format';
import { ROLE_DESCRIPTIONS, ROLE_LABELS } from '@/lib/permissions';
import { RoleBadge } from '@/components/domain/RoleBadge';
import { useAuth } from '@/store/AuthProvider';

export function ProfilePage() {
  const { profile, supabaseUser } = useAuth();

  return (
    <div className="stack">
      <PageHeader eyebrow="Account" title="My profile" description="Your identity and access at a glance." />

      <div className="grid-2">
        <GlassCard>
          <div className="row" style={{ marginBottom: 24 }}>
            <Avatar name={profile?.displayName} email={supabaseUser?.email ?? undefined} src={profile?.photoURL} size="lg" />
            <div>
              <h3 style={{ margin: 0 }}>{profile?.displayName ?? 'Member'}</h3>
              <span className="muted">{supabaseUser?.email}</span>
              <div style={{ marginTop: 8 }}><RoleBadge role={profile?.role ?? 'public_viewer'} /></div>
            </div>
          </div>
          <div className="stack" style={{ gap: 12 }}>
            <span className="row muted"><ShieldCheck size={16} /> {ROLE_DESCRIPTIONS[profile?.role ?? 'public_viewer']}</span>
            <span className="row muted"><CalendarDays size={16} /> Joined {formatDate(profile?.createdAt)}</span>
          </div>
        </GlassCard>

        <GlassCard>
          <SectionTitle title="Manage your account" subtitle="Update your details or review what you can access." />
          <div className="stack" style={{ gap: 10, marginTop: 16 }}>
            <Link to="/admin/settings" className="sidebar-link"><ArrowRight size={17} /> Edit profile & appearance</Link>
            <Link to="/my-access" className="sidebar-link"><ArrowRight size={17} /> View my permissions</Link>
            <Link to="/admin" className="sidebar-link"><ArrowRight size={17} /> Open {ROLE_LABELS[profile?.role ?? 'public_viewer']} console</Link>
          </div>
        </GlassCard>
      </div>
    </div>
  );
}
