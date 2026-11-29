import { Check, LockKeyhole, Minus } from 'lucide-react';
import { GlassCard, PageHeader, SectionTitle } from '@/components/ui/common';
import { RoleBadge } from '@/components/domain/RoleBadge';
import { PERMISSION_GROUPS, PERMISSION_LABELS, ROLE_LABELS, hasPermission } from '@/lib/permissions';
import { useAuth } from '@/store/AuthProvider';

export function MyAccessPage() {
  const { profile } = useAuth();

  return (
    <div className="stack">
      <PageHeader
        eyebrow="Security"
        title="My access"
        description="Your effective permissions, including any custom grants or denies applied by an administrator."
        actions={<RoleBadge role={profile?.role ?? 'public_viewer'} />}
      />

      <div className="grid-2">
        {PERMISSION_GROUPS.map((group) => (
          <GlassCard key={group.label} className="card-flat">
            <SectionTitle title={group.label} />
            <div className="stack" style={{ gap: 8 }}>
              {group.permissions.map((permission) => {
                const allowed = hasPermission(profile, permission);
                const override = profile?.permissionOverrides[permission];
                return (
                  <div key={permission} className="row-between glass-subtle" style={{ padding: '11px 14px', borderRadius: 13 }}>
                    <span style={{ fontSize: '0.86rem' }}>{PERMISSION_LABELS[permission]}</span>
                    <span className={`badge ${allowed ? 'badge-success' : 'badge-danger'}`}>
                      {allowed ? <Check size={12} /> : <LockKeyhole size={12} />}
                      {allowed ? 'Allowed' : 'Denied'}
                    </span>
                    {override !== undefined && (
                      <span className="badge" title={`Custom ${override ? 'grant' : 'deny'}`}>
                        <Minus size={11} /> override
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </GlassCard>
        ))}
      </div>

      <p className="faint center" style={{ fontSize: '0.8rem' }}>
        Role: {ROLE_LABELS[profile?.role ?? 'public_viewer']} · Server-side rules apply the same matrix.
      </p>
    </div>
  );
}
