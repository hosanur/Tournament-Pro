import { useEffect, useMemo, useState } from 'react';
import { BarChart3, Download, MapPin, Trophy } from 'lucide-react';
import { PageHeader } from '@/components/ui/common';
import { EmptyState, ErrorState, LoadingBlock } from '@/components/ui/Feedback';
import { useAllTournaments, useAreas } from '@/hooks/useDomainData';
import { toFriendlyError } from '@/lib/errors';
import { downloadRevenueCsv } from '@/lib/exports';
import { formatMoney } from '@/lib/format';
import { getRevenueReport } from '@/services/database-service';
import { useToast } from '@/store/ToastProvider';
import type { RevenueReport } from '@/types';

export function RevenuePage() {
  const { data: areas } = useAreas();
  const { data: tournaments } = useAllTournaments();
  const { notify } = useToast();

  const [areaId, setAreaId] = useState('');
  const [tournamentId, setTournamentId] = useState('');
  const [report, setReport] = useState<RevenueReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const visibleTournaments = useMemo(
    () => tournaments.filter((tournament) => !areaId || tournament.areaId === areaId),
    [areaId, tournaments],
  );

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    getRevenueReport(areaId || undefined, tournamentId || undefined)
      .then((next) => {
        if (active) setReport(next);
      })
      .catch((reportError) => {
        if (!active) return;
        setReport(null);
        setError(toFriendlyError(reportError));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [areaId, tournamentId]);

  const exportReport = () => {
    if (!report) return;
    downloadRevenueCsv(report);
    notify('Revenue report exported.', 'success');
  };

  return (
    <div className="stack">
      <PageHeader
        eyebrow="Payments"
        title="Revenue report"
        description="Revenue is calculated from approved payment attempts only. Filters are enforced by Postgres row-level security."
        actions={
          <button type="button" className="btn btn-glass" onClick={exportReport} disabled={!report}>
            <Download size={16} /> Export CSV
          </button>
        }
      />

      <div className="glass glass-card card-flat">
        <div className="admin-filters">
          <div className="field">
            <select
              className="select"
              value={areaId}
              onChange={(event) => { setAreaId(event.target.value); setTournamentId(''); }}
              aria-label="Filter by area"
            >
              <option value="">All areas</option>
              {areas.map((area) => <option key={area.id} value={area.id}>{area.name}</option>)}
            </select>
          </div>
          <div className="field">
            <select
              className="select"
              value={tournamentId}
              onChange={(event) => setTournamentId(event.target.value)}
              aria-label="Filter by tournament"
            >
              <option value="">All tournaments</option>
              {visibleTournaments.map((tournament) => (
                <option key={tournament.id} value={tournament.id}>{tournament.name}</option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {loading ? (
        <LoadingBlock rows={4} />
      ) : error ? (
        <ErrorState message={error} />
      ) : !report ? (
        <EmptyState
          icon={<BarChart3 size={26} />}
          title="No revenue data"
          description="Approved payments will be summarised here by area and tournament."
        />
      ) : (
        <>
          <div className="stat-grid organizer-stats">
            <div className="glass glass-card stat-card">
              <span className="eyebrow">Approved payments</span>
              <strong>{report.approvedPayments}</strong>
              <span className="muted">Verified transaction attempts</span>
            </div>
            <div className="glass glass-card stat-card">
              <span className="eyebrow">Approved revenue</span>
              <strong>{formatMoney(report.approvedRevenue)}</strong>
              <span className="muted">Total from approved proofs</span>
            </div>
            <div className="glass glass-card stat-card">
              <span className="eyebrow">Areas reporting</span>
              <strong>{report.byArea.length}</strong>
              <span className="muted">Areas with approved revenue</span>
            </div>
            <div className="glass glass-card stat-card">
              <span className="eyebrow">Tournaments reporting</span>
              <strong>{report.byTournament.length}</strong>
              <span className="muted">Events with approved revenue</span>
            </div>
          </div>

          <div className="grid-2">
            <div className="glass glass-card card-flat">
              <div className="report-head">
                <MapPin size={18} /> <h2>By area</h2>
              </div>
              {report.byArea.length === 0 ? (
                <EmptyState title="No area data" description="No approved payments match the current filter." />
              ) : (
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr><th>Area</th><th>Payments</th><th>Revenue</th></tr>
                    </thead>
                    <tbody>
                      {report.byArea.map((row) => (
                        <tr key={row.areaId ?? 'unassigned'}>
                          <td>{row.areaName || 'Unassigned'}</td>
                          <td>{row.payments}</td>
                          <td><strong>{formatMoney(row.revenue)}</strong></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="glass glass-card card-flat">
              <div className="report-head">
                <Trophy size={18} /> <h2>By tournament</h2>
              </div>
              {report.byTournament.length === 0 ? (
                <EmptyState title="No tournament data" description="No approved payments match the current filter." />
              ) : (
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr><th>Tournament</th><th>Payments</th><th>Revenue</th></tr>
                    </thead>
                    <tbody>
                      {report.byTournament.map((row) => (
                        <tr key={row.tournamentId}>
                          <td>{row.tournamentName || row.tournamentId}</td>
                          <td>{row.payments}</td>
                          <td><strong>{formatMoney(row.revenue)}</strong></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
