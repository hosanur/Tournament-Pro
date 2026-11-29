import { History } from 'lucide-react';
import { PageHeader } from '@/components/ui/common';
import { EmptyState, ErrorState, LoadingBlock } from '@/components/ui/Feedback';
import { useAuditLogs } from '@/hooks/useDomainData';
import { formatDateTime } from '@/lib/format';

export function AuditPage() {
  const { data: logs, loading, error } = useAuditLogs();

  return (
    <div className="stack">
      <PageHeader eyebrow="Administration" title="Audit log" description="Security-relevant actions recorded by database RPCs." />

      <div className="glass glass-card card-flat">
        {loading ? (
          <LoadingBlock rows={3} />
        ) : error ? (
          <ErrorState message={error} />
        ) : logs.length === 0 ? (
          <EmptyState icon={<History size={26} />} title="No audit events yet" description="Invitations, role changes and account updates will be recorded here." />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>When</th><th>Action</th><th>Actor</th><th>Details</th></tr></thead>
              <tbody>
                {logs.map((log) => (
                  <tr key={log.id}>
                    <td className="muted" style={{ fontSize: '0.82rem' }}>{formatDateTime(log.createdAt)}</td>
                    <td><span className="badge badge-brand">{log.action}</span></td>
                    <td className="muted" style={{ fontSize: '0.82rem' }}>{log.actorEmail}</td>
                    <td className="faint" style={{ fontSize: '0.78rem' }}>{Object.entries(log.metadata).map(([key, value]) => `${key}: ${value}`).join(' · ') || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
