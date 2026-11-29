import { Link } from 'react-router-dom';
import { ArrowRight, Fingerprint, Layers3, LockKeyhole, Workflow } from 'lucide-react';
import { GlassCard, PageHeader } from '@/components/ui/common';
import { ROLE_DESCRIPTIONS, ROLE_LABELS, ALL_ROLES } from '@/lib/permissions';
import { useSiteContent } from '@/hooks/useDomainData';
import { contentValue } from '@/lib/content';

export function AboutPage() {
  const { data: content } = useSiteContent();
  const title = contentValue(content, 'about_title', 'Built for the whole team');
  const body = contentValue(
    content,
    'about_body',
    'From the first fixture draft to the final whistle, every role has the right tools and the right boundaries.',
  );

  return (
    <div className="stack">
      <PageHeader
        eyebrow="About the platform"
        title={title}
        description={`${body} Public results are open to everyone; behind the scenes, real Supabase identity, live Postgres data and server-enforced permission boundaries keep staff work organized.`}
      />

      <div className="grid-2">
        <GlassCard>
          <span className="stat-icon" style={{ marginBottom: 16 }}><LockKeyhole size={21} /></span>
          <h3>Real security, not UI theatre</h3>
          <p style={{ margin: 0 }}>
            Public browsing needs no account. Staff sign-in uses Supabase Auth, privileged actions run through database
            functions and every Postgres table is protected by row-level security.
          </p>
        </GlassCard>
        <GlassCard>
          <span className="stat-icon" style={{ marginBottom: 16 }}><Workflow size={21} /></span>
          <h3>One realtime source of truth</h3>
          <p style={{ margin: 0 }}>
            Tournaments, teams, players, fixtures, scores, announcements and website content live in the same database.
            A change in the admin console appears on the public site instantly.
          </p>
        </GlassCard>
      </div>

      <div className="stack">
        <div className="center" style={{ maxWidth: 700, margin: '0 auto 12px' }}>
          <span className="eyebrow"><Fingerprint size={14} /> Five clear roles</span>
          <h2 style={{ margin: '10px 0' }}>The right access for every job</h2>
          <p>Permissions are checked in the browser for convenience and again on the server for security.</p>
        </div>
        <div className="grid-3">
          {ALL_ROLES.map((role) => (
            <GlassCard key={role}>
              <span className="row" style={{ gap: 8, marginBottom: 10 }}>
                <Layers3 size={16} style={{ color: 'var(--brand-500)' }} />
                <strong>{ROLE_LABELS[role]}</strong>
              </span>
              <p style={{ margin: 0, fontSize: '0.88rem' }}>{ROLE_DESCRIPTIONS[role]}</p>
            </GlassCard>
          ))}
        </div>
      </div>

      <GlassCard style={{ textAlign: 'center', padding: 'clamp(32px, 6vw, 56px)' }}>
        <h2 style={{ marginBottom: 12 }}>Looking for a tournament?</h2>
        <p style={{ maxWidth: 560, margin: '0 auto 22px' }}>
          Browse every published event without creating an account.
        </p>
        <Link to="/tournaments" className="btn btn-primary btn-lg">Browse tournaments <ArrowRight size={18} /></Link>
      </GlassCard>
    </div>
  );
}
