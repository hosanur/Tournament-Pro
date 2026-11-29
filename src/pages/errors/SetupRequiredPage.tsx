import { REQUIRED_CONFIG_KEYS } from '@/config/supabase';
import { GlassCard, PageHeader } from '@/components/ui/common';
import { Settings2 } from 'lucide-react';

export function SetupRequiredPage() {
  return (
    <div style={{ maxWidth: 820, margin: '0 auto' }}>
      <PageHeader
        eyebrow="One-time setup"
        title="Connect your Supabase project"
        description="Tournament Pro uses real Supabase Authentication and Postgres — there is no mock auth fallback. Add your project URL and anon key to continue."
      />
      <GlassCard>
        <div className="notice" style={{ marginBottom: 20 }}>
          <Settings2 size={18} />
          <span>Copy <code className="code-chip">.env.example</code> to <code className="code-chip">.env</code>, paste your Supabase project URL and anon key, then restart the dev server.</span>
        </div>
        <div className="stack" style={{ gap: 10 }}>
          {REQUIRED_CONFIG_KEYS.map((key) => (
            <div key={key} className="row-between glass-subtle" style={{ padding: '12px 15px', borderRadius: 13 }}>
              <code className="code-chip">{key}</code>
              <span className="badge badge-warning">Required</span>
            </div>
          ))}
        </div>
        <p style={{ margin: '20px 0 0', fontSize: '0.84rem' }}>
          See <code className="code-chip">README.md</code> for the Supabase schema, security policies and sign-in setup.
        </p>
      </GlassCard>
    </div>
  );
}
