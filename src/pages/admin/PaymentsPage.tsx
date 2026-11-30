import { useMemo, useState } from 'react';
import {
  BadgeCheck,
  CreditCard,
  Download,
  Image as ImageIcon,
  Search,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { PermissionGate } from '@/components/auth/RouteGuards';
import { PageHeader } from '@/components/ui/common';
import { EmptyState, ErrorState, LoadingBlock } from '@/components/ui/Feedback';
import { ConfirmDialog } from '@/components/ui/Modal';
import { useAllPaymentRecords, useAllRegistrations, useAllTournaments } from '@/hooks/useDomainData';
import { toFriendlyError } from '@/lib/errors';
import { downloadPaymentRecordsCsv } from '@/lib/exports';
import { formatDateTime, formatMoney } from '@/lib/format';
import {
  getPaymentScreenshotUrl,
  rejectPayment,
  verifyAndConfirmPayment,
} from '@/services/database-service';
import { useToast } from '@/store/ToastProvider';
import type { PaymentRecord, PaymentRecordStatus, Registration } from '@/types';

function statusBadge(status: PaymentRecordStatus) {
  const tone = status === 'approved' ? 'badge-success' : status === 'rejected' ? 'badge-danger' : 'badge-warning';
  return <span className={`badge ${tone}`}>{status}</span>;
}

export function PaymentsPage() {
  const { data: records, loading, error } = useAllPaymentRecords();
  const { data: registrations } = useAllRegistrations();
  const { data: tournaments } = useAllTournaments();
  const { notify } = useToast();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | PaymentRecordStatus>('all');
  const [tournamentFilter, setTournamentFilter] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejectTarget, setRejectTarget] = useState<PaymentRecord | null>(null);
  const [rejectNote, setRejectNote] = useState('');

  const registrationById = useMemo(
    () => new Map(registrations.map((registration) => [registration.id, registration])),
    [registrations],
  );
  const tournamentNames = useMemo(
    () => new Map(tournaments.map((tournament) => [tournament.id, tournament.name])),
    [tournaments],
  );

  const visibleRecords = useMemo(() => {
    const term = search.trim().toLowerCase();
    return records
      .filter((record) => statusFilter === 'all' || record.status === statusFilter)
      .filter((record) => !tournamentFilter || record.tournamentId === tournamentFilter)
      .filter((record) => {
        if (!term) return true;
        const registration = registrationById.get(record.registrationId);
        return [
          record.transactionId,
          record.paymentNumber,
          record.paymentMethod,
          registration?.registrationCode,
          registration?.playerName,
          registration?.teamName,
        ]
          .filter(Boolean)
          .some((value) => String(value).toLowerCase().includes(term));
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [records, registrationById, search, statusFilter, tournamentFilter]);

  const pendingCount = records.filter((record) => record.status === 'pending').length;
  const approvedRevenue = records
    .filter((record) => record.status === 'approved')
    .reduce((sum, record) => sum + record.amount, 0);

  const openProof = async (record: PaymentRecord) => {
    try {
      const url = await getPaymentScreenshotUrl(record.screenshotPath);
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (proofError) {
      notify(toFriendlyError(proofError), 'error');
    }
  };

  const registrationFor = (record: PaymentRecord): Registration | undefined =>
    registrationById.get(record.registrationId);

  const canReview = (record: PaymentRecord) => {
    const registration = registrationFor(record);
    return Boolean(
      record.status === 'pending'
      && registration
      && registration.paymentStatus === 'pending'
      && registration.transactionId === record.transactionId,
    );
  };

  const approve = async (record: PaymentRecord) => {
    const registration = registrationFor(record);
    if (!registration) {
      notify('The registration for this payment is no longer available.', 'error');
      return;
    }
    setBusyId(record.id);
    try {
      await verifyAndConfirmPayment(
        registration.id,
        registration.version,
        `Approved from payment ledger attempt ${record.attempt}.`,
      );
      notify(`Attempt ${record.attempt} approved and entry confirmed.`, 'success');
    } catch (approveError) {
      notify(toFriendlyError(approveError), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const reject = async () => {
    if (!rejectTarget) return;
    const registration = registrationFor(rejectTarget);
    if (!registration) {
      notify('The registration for this payment is no longer available.', 'error');
      setRejectTarget(null);
      return;
    }
    setBusyId(rejectTarget.id);
    try {
      await rejectPayment(registration.id, registration.version, rejectNote);
      notify(`Attempt ${rejectTarget.attempt} rejected. The guest can resubmit.`, 'success');
      setRejectTarget(null);
    } catch (rejectError) {
      notify(toFriendlyError(rejectError), 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="stack">
      <PageHeader
        eyebrow="Payments"
        title="Payment ledger"
        description="Every submitted Transaction ID and screenshot is kept as a separate attempt. Only an authorised reviewer can approve or reject a pending proof."
        actions={
          <button
            type="button"
            className="btn btn-glass"
            onClick={() => downloadPaymentRecordsCsv(visibleRecords, registrations, tournaments)}
            disabled={visibleRecords.length === 0}
          >
            <Download size={16} /> Export CSV
          </button>
        }
      />

      <div className="stat-grid organizer-stats">
        <div className="glass glass-card stat-card">
          <span className="eyebrow">Payment attempts</span>
          <strong>{records.length}</strong>
          <span className="muted">All attempts visible in your scope</span>
        </div>
        <div className="glass glass-card stat-card">
          <span className="eyebrow">Pending review</span>
          <strong>{pendingCount}</strong>
          <span className="muted">Waiting for TrxID verification</span>
        </div>
        <div className="glass glass-card stat-card">
          <span className="eyebrow">Approved revenue</span>
          <strong>{formatMoney(approvedRevenue)}</strong>
          <span className="muted">Derived only from approved attempts</span>
        </div>
      </div>

      <div className="glass glass-card card-flat">
        <div className="admin-filters">
          <div className="search-field">
            <Search size={16} />
            <input
              className="input"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search TrxID, registration, player or phone…"
            />
          </div>
          <div className="field">
            <select
              className="select"
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value as 'all' | PaymentRecordStatus)}
              aria-label="Filter by payment status"
            >
              <option value="all">All payment statuses</option>
              <option value="pending">Pending</option>
              <option value="approved">Approved</option>
              <option value="rejected">Rejected</option>
            </select>
          </div>
          <div className="field">
            <select
              className="select"
              value={tournamentFilter}
              onChange={(event) => setTournamentFilter(event.target.value)}
              aria-label="Filter by tournament"
            >
              <option value="">All tournaments</option>
              {tournaments.map((tournament) => (
                <option key={tournament.id} value={tournament.id}>{tournament.name}</option>
              ))}
            </select>
          </div>
        </div>

        {loading ? (
          <LoadingBlock rows={5} />
        ) : error ? (
          <ErrorState message={error} />
        ) : visibleRecords.length === 0 ? (
          <EmptyState
            icon={<CreditCard size={26} />}
            title="No payment attempts found"
            description="Submitted proofs will appear here with their full review history."
          />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Attempt</th>
                  <th>Tournament</th>
                  <th>Payment proof</th>
                  <th>Status</th>
                  <th>Review</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {visibleRecords.map((record) => {
                  const registration = registrationFor(record);
                  const reviewable = canReview(record);
                  return (
                    <tr key={record.id}>
                      <td>
                        <strong style={{ fontSize: '0.86rem' }}>Attempt #{record.attempt}</strong>
                        <span className="code-chip" style={{ display: 'inline-block', marginTop: 6 }}>
                          {registration?.registrationCode ?? record.registrationId}
                        </span>
                        <span className="faint" style={{ display: 'block', fontSize: '0.74rem', marginTop: 5 }}>
                          {registration ? `${registration.playerName} · ${registration.teamName}` : 'Registration hidden'}
                        </span>
                      </td>
                      <td>
                        <strong style={{ fontSize: '0.82rem' }}>
                          {tournamentNames.get(record.tournamentId) ?? 'Tournament'}
                        </strong>
                        <span className="faint" style={{ display: 'block', fontSize: '0.74rem', marginTop: 3 }}>
                          {formatMoney(record.amount)}
                        </span>
                      </td>
                      <td>
                        <span className="row" style={{ gap: 6, fontSize: '0.8rem' }}>
                          <CreditCard size={14} /> {record.paymentMethod}
                        </span>
                        <span className="code-chip" style={{ display: 'inline-block', marginTop: 6 }}>{record.transactionId}</span>
                        <span className="faint" style={{ display: 'block', fontSize: '0.72rem', marginTop: 4 }}>
                          To {record.paymentNumber || '—'} · {formatDateTime(record.createdAt)}
                        </span>
                      </td>
                      <td>{statusBadge(record.status)}</td>
                      <td style={{ fontSize: '0.78rem' }}>
                        {record.reviewedAt ? (
                          <>
                            <span className="muted">{formatDateTime(record.reviewedAt)}</span>
                            {record.reviewNote && (
                              <span className="faint" style={{ display: 'block', marginTop: 4 }}>{record.reviewNote}</span>
                            )}
                          </>
                        ) : (
                          <span className="faint">Not reviewed</span>
                        )}
                      </td>
                      <td>
                        <div className="row admin-action-row wrap">
                          <button type="button" className="btn btn-glass btn-sm" onClick={() => void openProof(record)}>
                            <ImageIcon size={14} /> Proof
                          </button>
                          {reviewable && (
                            <PermissionGate permission="payments.manage">
                              <button
                                type="button"
                                className="btn btn-success btn-sm"
                                disabled={busyId === record.id}
                                onClick={() => void approve(record)}
                              >
                                <BadgeCheck size={14} /> Approve
                              </button>
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                disabled={busyId === record.id}
                                onClick={() => { setRejectTarget(record); setRejectNote(''); }}
                              >
                                <XCircle size={14} /> Reject
                              </button>
                            </PermissionGate>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="notice">
        <ShieldCheck size={17} />
        <span>
          Approving a payment also confirms the registration in one backend transaction. Rejecting a proof keeps the attempt in the ledger and lets the guest submit a corrected TrxID.
        </span>
      </div>

      <ConfirmDialog
        open={Boolean(rejectTarget)}
        title="Reject payment attempt"
        description={`Attempt #${rejectTarget?.attempt ?? ''} · ${rejectTarget?.transactionId ?? ''}`}
        message="The previous attempt stays in the audit ledger. The guest can submit a new Transaction ID and screenshot."
        confirmLabel="Reject payment"
        busy={busyId === rejectTarget?.id}
        onCancel={() => setRejectTarget(null)}
        onConfirm={() => void reject()}
      >
        <div className="field">
          <label htmlFor="payment-reject-note">Reason shown to the guest</label>
          <textarea
            id="payment-reject-note"
            className="textarea"
            rows={3}
            value={rejectNote}
            onChange={(event) => setRejectNote(event.target.value)}
            placeholder="Transaction ID not found in the payment statement"
          />
        </div>
      </ConfirmDialog>
    </div>
  );
}
