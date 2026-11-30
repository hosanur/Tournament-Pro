import { useEffect, useMemo, useState } from 'react';
import {
  BadgeCheck,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Eye,
  Image as ImageIcon,
  RotateCcw,
  Search,
  XCircle,
} from 'lucide-react';
import { PermissionGate } from '@/components/auth/RouteGuards';
import { PaymentStatusBadge, RegistrationStatusBadge } from '@/components/domain/RoleBadge';
import { PageHeader } from '@/components/ui/common';
import { EmptyState, ErrorState, LoadingBlock } from '@/components/ui/Feedback';
import { Modal } from '@/components/ui/Modal';
import { useAllRegistrations, useAllTournaments } from '@/hooks/useDomainData';
import { toFriendlyError } from '@/lib/errors';
import { downloadRegistrationsCsv } from '@/lib/exports';
import { formatDateTime, formatMoney } from '@/lib/format';
import {
  approveRegistration,
  failRegistrationPayment,
  getPaymentScreenshotUrl,
  getRegistrationStats,
  rejectRegistration,
  verifyRegistrationPayment,
} from '@/services/database-service';
import { useToast } from '@/store/ToastProvider';
import type { Registration, RegistrationStats } from '@/types';

const emptyStats: RegistrationStats = {
  total: 0,
  pending: 0,
  confirmed: 0,
  rejected: 0,
  cancelled: 0,
  paymentPending: 0,
  paymentPaid: 0,
  paymentFailed: 0,
  verifiedRevenue: 0,
  confirmedRevenue: 0,
  byTournament: [],
};

export function RegistrationsAdminPage() {
  const { data: registrations, loading, error } = useAllRegistrations();
  const { data: tournaments } = useAllTournaments();
  const { notify } = useToast();

  const [stats, setStats] = useState<RegistrationStats>(emptyStats);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [paymentFilter, setPaymentFilter] = useState('all');
  const [tournamentFilter, setTournamentFilter] = useState('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [proof, setProof] = useState<{ registration: Registration; url: string } | null>(null);
  const [proofLoading, setProofLoading] = useState(false);
  const [rejectTarget, setRejectTarget] = useState<Registration | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [failTarget, setFailTarget] = useState<Registration | null>(null);
  const [failNote, setFailNote] = useState('');

  const tournamentNames = useMemo(
    () => new Map(tournaments.map((tournament) => [tournament.id, tournament.name])),
    [tournaments],
  );

  // Status/payment/version changes arrive through realtime without changing the
  // row count, so refresh stats whenever any reviewed registration changes.
  const statsSignature = useMemo(
    () => registrations.map((item) => `${item.id}:${item.status}:${item.paymentStatus}:${item.version}`).join('|'),
    [registrations],
  );

  useEffect(() => {
    let active = true;
    getRegistrationStats()
      .then((next) => { if (active) setStats(next); })
      .catch(() => { if (active) setStats(emptyStats); });
    return () => { active = false; };
  }, [statsSignature]);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return registrations.filter((registration) => {
      if (statusFilter !== 'all' && registration.status !== statusFilter) return false;
      if (paymentFilter !== 'all' && registration.paymentStatus !== paymentFilter) return false;
      if (tournamentFilter !== 'all' && registration.tournamentId !== tournamentFilter) return false;
      if (!query) return true;
      return [
        registration.registrationCode,
        registration.teamName,
        registration.captainName,
        registration.phone,
        registration.email,
        registration.gameId,
        registration.transactionId,
      ].some((value) => value.toLowerCase().includes(query));
    });
  }, [registrations, search, statusFilter, paymentFilter, tournamentFilter]);

  const runAction = async (registration: Registration, action: () => Promise<unknown>, message: string) => {
    setBusyId(registration.id);
    try {
      await action();
      notify(message, 'success');
    } catch (actionError) {
      notify(toFriendlyError(actionError), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const openProof = async (registration: Registration) => {
    if (!registration.screenshotPath) return;
    setProofLoading(true);
    try {
      const url = await getPaymentScreenshotUrl(registration.screenshotPath);
      setProof({ registration, url });
    } catch (proofError) {
      notify(toFriendlyError(proofError), 'error');
    } finally {
      setProofLoading(false);
    }
  };

  return (
    <div className="stack">
      <PageHeader
        eyebrow="Competition operations"
        title="Registrations"
        description="Verify manual transfers by TrxID and screenshot, then approve confirmed slots."
        actions={
          <PermissionGate permission="registrations.manage">
            <button
              type="button"
              className="btn btn-glass"
              onClick={() => downloadRegistrationsCsv(filtered, tournaments)}
              disabled={filtered.length === 0}
            >
              <Download size={16} /> Export CSV
            </button>
          </PermissionGate>
        }
      />

      <div className="grid-4 dashboard-stats">
        <div className="stat-card"><span className="stat-icon"><ClipboardCheck size={18} /></span><strong className="stat-value">{stats.total}</strong><span className="stat-label">Total registrations</span></div>
        <div className="stat-card"><span className="stat-icon"><CheckCircle2 size={18} /></span><strong className="stat-value">{stats.confirmed}</strong><span className="stat-label">Approved teams</span></div>
        <div className="stat-card"><span className="stat-icon"><Eye size={18} /></span><strong className="stat-value">{stats.paymentPending}</strong><span className="stat-label">Payments awaiting review</span></div>
        <div className="stat-card"><span className="stat-icon"><BadgeCheck size={18} /></span><strong className="stat-value">{formatMoney(stats.verifiedRevenue)}</strong><span className="stat-label">Verified revenue</span></div>
      </div>

      <div className="glass glass-card card-flat">
        <div className="admin-filters">
          <div className="search-field">
            <Search size={16} />
            <input className="input" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search team, captain, phone, TrxID…" />
          </div>
          <select className="select" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
            <option value="all">All statuses</option>
            <option value="pending">Pending</option>
            <option value="confirmed">Confirmed</option>
            <option value="rejected">Rejected</option>
            <option value="cancelled">Cancelled</option>
          </select>
          <select className="select" value={paymentFilter} onChange={(event) => setPaymentFilter(event.target.value)}>
            <option value="all">All payments</option>
            <option value="pending">Awaiting verification</option>
            <option value="paid">Verified</option>
            <option value="failed">Failed</option>
          </select>
          <select className="select" value={tournamentFilter} onChange={(event) => setTournamentFilter(event.target.value)}>
            <option value="all">All tournaments</option>
            {tournaments.map((tournament) => <option key={tournament.id} value={tournament.id}>{tournament.name}</option>)}
          </select>
        </div>

        {loading ? (
          <LoadingBlock rows={4} />
        ) : error ? (
          <ErrorState message={error} />
        ) : filtered.length === 0 ? (
          <EmptyState icon={<ClipboardCheck size={26} />} title="No registrations found" description="New submissions appear here in real time." />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Entry</th><th>Tournament</th><th>Payment proof</th><th>Amount</th>
                  <th>Payment</th><th>Status</th><th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {filtered.map((registration) => (
                  <tr key={registration.id}>
                    <td>
                      <strong style={{ fontSize: '0.86rem' }}>{registration.teamName}</strong>
                      <span className="row faint" style={{ fontSize: '0.74rem', marginTop: 4, gap: 6 }}>
                        {registration.registrationCode}
                      </span>
                      <span className="muted" style={{ display: 'block', fontSize: '0.76rem' }}>
                        {registration.captainName} · {registration.gameId}
                      </span>
                      <span className="muted" style={{ display: 'block', fontSize: '0.76rem' }}>
                        {registration.phone} · {registration.email}
                      </span>
                    </td>
                    <td className="muted" style={{ fontSize: '0.8rem' }}>
                      {tournamentNames.get(registration.tournamentId) ?? 'Tournament'}
                      <span style={{ display: 'block' }}>{formatDateTime(registration.createdAt)}</span>
                    </td>
                    <td>
                      <span style={{ fontSize: '0.78rem' }}>{registration.paymentMethod}</span>
                      <span className="code-chip" style={{ display: 'block', marginTop: 4 }}>{registration.transactionId}</span>
                      {registration.paymentNumber && (
                        <span className="faint" style={{ fontSize: '0.7rem', display: 'block', marginTop: 3 }}>To: {registration.paymentNumber}</span>
                      )}
                    </td>
                    <td><strong>{formatMoney(registration.amount)}</strong></td>
                    <td><PaymentStatusBadge status={registration.paymentStatus} /></td>
                    <td><RegistrationStatusBadge status={registration.status} /></td>
                    <td>
                      <div className="row wrap admin-action-row">
                        <button type="button" className="btn btn-glass btn-sm" onClick={() => void openProof(registration)} disabled={!registration.screenshotPath || proofLoading}>
                          <ImageIcon size={14} /> Proof
                        </button>
                        <PermissionGate permission="registrations.manage">
                          {registration.paymentStatus === 'pending' && (
                            <>
                              <button
                                type="button"
                                className="btn btn-success btn-sm"
                                disabled={busyId === registration.id}
                                onClick={() => void runAction(registration, () => verifyRegistrationPayment(registration.id, registration.version), 'Payment verified. Approve the registration next.')}
                              >
                                <CheckCircle2 size={14} /> Verify
                              </button>
                              <button type="button" className="btn btn-ghost btn-sm" disabled={busyId === registration.id} onClick={() => setFailTarget(registration)}>Fail</button>
                            </>
                          )}
                          {registration.paymentStatus === 'paid' && registration.status === 'pending' && (
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              disabled={busyId === registration.id}
                              onClick={() => void runAction(registration, () => approveRegistration(registration.id, registration.version), 'Registration approved.')}
                            >
                              <BadgeCheck size={14} /> Approve
                            </button>
                          )}
                          {registration.status !== 'rejected' && registration.status !== 'cancelled' && (
                            <button type="button" className="btn btn-danger btn-sm" disabled={busyId === registration.id} onClick={() => { setRejectTarget(registration); setRejectReason(''); }}>
                              <XCircle size={14} /> Reject
                            </button>
                          )}
                          {registration.paymentStatus === 'failed' && (
                            <span className="badge badge-warning"><RotateCcw size={12} /> Awaiting resubmission</span>
                          )}
                        </PermissionGate>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {stats.byTournament.length > 0 && (
        <div className="glass glass-card card-flat">
          <div style={{ padding: '20px 20px 0' }}>
            <span className="eyebrow">Revenue & slots</span>
            <h2 style={{ margin: '6px 0 4px' }}>By tournament</h2>
          </div>
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Tournament</th><th>Registrations</th><th>Approved</th><th>Verified revenue</th></tr></thead>
              <tbody>
                {stats.byTournament.map((item) => (
                  <tr key={item.tournamentId}>
                    <td><strong>{item.tournamentName}</strong></td>
                    <td className="muted">{item.registrations}</td>
                    <td className="muted">{item.confirmed}</td>
                    <td><strong>{formatMoney(item.revenue)}</strong></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal
        open={Boolean(proof)}
        onClose={() => setProof(null)}
        title={`Payment proof · ${proof?.registration.registrationCode ?? ''}`}
        description={`${proof?.registration.paymentMethod ?? ''} · TrxID ${proof?.registration.transactionId ?? ''}`}
        wide
      >
        {proof && (
          <div className="stack">
            <img src={proof.url} alt="Submitted payment screenshot" className="proof-image" />
            <div className="row-between wrap">
              <span className="muted">Amount: <strong>{formatMoney(proof.registration.amount)}</strong></span>
              <a className="btn btn-glass btn-sm" href={proof.url} target="_blank" rel="noreferrer">Open full size</a>
            </div>
            <div className="notice"><Eye size={16} /> Compare the TrxID, amount and sender details on the screenshot before verifying. Verification is recorded in the audit log.</div>
          </div>
        )}
      </Modal>

      <Modal
        open={Boolean(rejectTarget)}
        onClose={() => setRejectTarget(null)}
        title="Reject registration"
        description={`${rejectTarget?.teamName ?? ''} · ${rejectTarget?.registrationCode ?? ''}`}
        footer={
          <>
            <button type="button" className="btn btn-glass" onClick={() => setRejectTarget(null)}>Cancel</button>
            <button
              type="button"
              className="btn btn-danger"
              disabled={!rejectTarget || busyId === rejectTarget.id}
              onClick={async () => {
                if (!rejectTarget) return;
                await runAction(rejectTarget, () => rejectRegistration(rejectTarget.id, rejectTarget.version, rejectReason), 'Registration rejected.');
                setRejectTarget(null);
              }}
            >
              Confirm rejection
            </button>
          </>
        }
      >
        <div className="field">
          <label htmlFor="reject-reason">Reason shown to the player</label>
          <textarea id="reject-reason" className="textarea" rows={3} value={rejectReason} onChange={(event) => setRejectReason(event.target.value)} placeholder="e.g. Transaction ID could not be matched" />
        </div>
      </Modal>

      <Modal
        open={Boolean(failTarget)}
        onClose={() => setFailTarget(null)}
        title="Mark payment failed"
        description={`${failTarget?.teamName ?? ''} · ${failTarget?.registrationCode ?? ''}`}
        footer={
          <>
            <button type="button" className="btn btn-glass" onClick={() => setFailTarget(null)}>Cancel</button>
            <button
              type="button"
              className="btn btn-danger"
              disabled={!failTarget || busyId === failTarget.id}
              onClick={async () => {
                if (!failTarget) return;
                await runAction(failTarget, () => failRegistrationPayment(failTarget.id, failTarget.version, failNote), 'Payment marked failed. The player can resubmit proof.');
                setFailTarget(null);
              }}
            >
              Mark failed
            </button>
          </>
        }
      >
        <div className="field">
          <label htmlFor="fail-note">Review note</label>
          <textarea id="fail-note" className="textarea" rows={3} value={failNote} onChange={(event) => setFailNote(event.target.value)} placeholder="What did not match?" />
        </div>
      </Modal>
    </div>
  );
}
