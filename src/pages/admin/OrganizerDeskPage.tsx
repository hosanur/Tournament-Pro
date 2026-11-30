import { useMemo, useState, type FormEvent } from 'react';
import {
  BadgeCheck,
  CheckCircle2,
  ClipboardCheck,
  CreditCard,
  Download,
  Image as ImageIcon,
  Search,
  ShieldCheck,
  WalletCards,
  XCircle,
} from 'lucide-react';
import { PageHeader } from '@/components/ui/common';
import { EmptyState, ErrorState, LoadingBlock } from '@/components/ui/Feedback';
import { ConfirmDialog, Modal } from '@/components/ui/Modal';
import { PaymentStatusBadge, RegistrationStatusBadge } from '@/components/domain/RoleBadge';
import {
  useAllRegistrations,
  useAllTournaments,
  useOrganizers,
} from '@/hooks/useDomainData';
import { toFriendlyError } from '@/lib/errors';
import { downloadRegistrationsCsv } from '@/lib/exports';
import { formatDateTime, formatMoney } from '@/lib/format';
import {
  getPaymentScreenshotUrl,
  rejectPayment,
  rejectRegistrationScoped,
  updateOrganizerPaymentInfo,
  verifyAndConfirmPayment,
} from '@/services/database-service';
import { useAuth } from '@/store/AuthProvider';
import { useToast } from '@/store/ToastProvider';
import type { Organizer, PaymentRecordStatus, Registration } from '@/types';

interface PaymentDetailsForm {
  bkashNumber: string;
  nagadNumber: string;
  rocketNumber: string;
  bankDetails: string;
}

function paymentBadge(status: PaymentRecordStatus | undefined) {
  const tone = status === 'approved' ? 'badge-success' : status === 'rejected' ? 'badge-danger' : 'badge-warning';
  return <span className={`badge ${tone}`}>{status ?? 'pending'}</span>;
}

export function OrganizerDeskPage() {
  const { profile } = useAuth();
  const { notify } = useToast();
  const { data: tournaments, loading: tournamentsLoading, error: tournamentsError } = useAllTournaments();
  const { data: registrations, loading: registrationsLoading, error: registrationsError } = useAllRegistrations();
  const { data: organizers } = useOrganizers();

  const [search, setSearch] = useState('');
  const [tournamentFilter, setTournamentFilter] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [failTarget, setFailTarget] = useState<Registration | null>(null);
  const [failNote, setFailNote] = useState('');
  const [rejectTarget, setRejectTarget] = useState<Registration | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [paymentForm, setPaymentForm] = useState<PaymentDetailsForm | null>(null);

  const isSuperAdmin = profile?.role === 'super_admin';
  const scopedTournaments = useMemo(() => {
    if (isSuperAdmin) return tournaments;
    const assigned = new Set(
      profile?.organizerId
        ? tournaments.filter((item) => item.organizerId === profile.organizerId).map((item) => item.id)
        : profile?.tournamentIds ?? [],
    );
    return tournaments.filter((item) => assigned.has(item.id));
  }, [isSuperAdmin, profile?.organizerId, profile?.tournamentIds, tournaments]);

  const scopedIds = useMemo(() => new Set(scopedTournaments.map((item) => item.id)), [scopedTournaments]);
  const tournamentNames = useMemo(() => new Map(tournaments.map((item) => [item.id, item.name])), [tournaments]);
  const myOrganizer: Organizer | undefined = profile?.organizerId
    ? organizers.find((item) => item.id === profile.organizerId)
    : undefined;

  const scopedRegistrations = useMemo(() => {
    const term = search.trim().toLowerCase();
    return registrations
      .filter((registration) => scopedIds.has(registration.tournamentId))
      .filter((registration) => !tournamentFilter || registration.tournamentId === tournamentFilter)
      .filter((registration) => !term || [
        registration.registrationCode,
        registration.playerName,
        registration.captainName,
        registration.teamName,
        registration.phone,
        registration.teamPlayers.map((player) => player.name).join(' '),
        registration.transactionId,
      ].some((value) => value.toLowerCase().includes(term)))
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [registrations, scopedIds, search, tournamentFilter]);

  const pending = scopedRegistrations.filter((item) => item.paymentStatus === 'pending').length;
  const confirmed = scopedRegistrations.filter((item) => item.status === 'confirmed').length;
  const visibleRevenue = scopedRegistrations
    .filter((item) => item.paymentStatus === 'paid')
    .reduce((sum, item) => sum + item.amount, 0);

  const runAction = async (registration: Registration, action: () => Promise<Registration>, success: string) => {
    setBusyId(registration.id);
    try {
      await action();
      notify(success, 'success');
    } catch (actionError) {
      notify(toFriendlyError(actionError), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const openProof = async (registration: Registration) => {
    if (!registration.screenshotPath) return;
    try {
      const url = await getPaymentScreenshotUrl(registration.screenshotPath);
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (proofError) {
      notify(toFriendlyError(proofError), 'error');
    }
  };

  const openPaymentEditor = () => {
    if (!myOrganizer) return;
    setPaymentForm({
      bkashNumber: myOrganizer.bkashNumber,
      nagadNumber: myOrganizer.nagadNumber,
      rocketNumber: myOrganizer.rocketNumber,
      bankDetails: myOrganizer.bankDetails,
    });
  };

  const savePaymentDetails = async (event: FormEvent) => {
    event.preventDefault();
    if (!myOrganizer || !paymentForm) return;
    setBusyId(myOrganizer.id);
    try {
      await updateOrganizerPaymentInfo(myOrganizer.id, paymentForm);
      notify('Your payment details were updated.', 'success');
      setPaymentForm(null);
    } catch (saveError) {
      notify(toFriendlyError(saveError), 'error');
    } finally {
      setBusyId(null);
    }
  };

  if (tournamentsError || registrationsError) {
    return <ErrorState message={tournamentsError ?? registrationsError ?? 'Unable to load the organizer desk.'} />;
  }

  return (
    <div className="stack organizer-desk">
      <PageHeader
        eyebrow="Organizer desk"
        title="Assigned tournaments"
        description="Review transaction IDs and screenshots for your tournaments only. A verified payment confirms the entry immediately."
        actions={
          <>
            <button
              type="button"
              className="btn btn-glass"
              onClick={() => downloadRegistrationsCsv(scopedRegistrations, scopedTournaments)}
              disabled={scopedRegistrations.length === 0}
            >
              <Download size={16} /> Export CSV
            </button>
            {myOrganizer?.paymentEditable && (
              <button type="button" className="btn btn-primary" onClick={openPaymentEditor}>
                <WalletCards size={16} /> Edit payment details
              </button>
            )}
          </>
        }
      />

      <div className="stat-grid organizer-stats">
        <div className="glass glass-card stat-card">
          <span className="eyebrow">Assigned tournaments</span>
          <strong>{scopedTournaments.length}</strong>
          <span className="muted">Only these events appear below</span>
        </div>
        <div className="glass glass-card stat-card">
          <span className="eyebrow">Pending review</span>
          <strong>{pending}</strong>
          <span className="muted">Awaiting TrxID and screenshot verification</span>
        </div>
        <div className="glass glass-card stat-card">
          <span className="eyebrow">Confirmed entries</span>
          <strong>{confirmed}</strong>
          <span className="muted">Payments verified and slots confirmed</span>
        </div>
        <div className="glass glass-card stat-card">
          <span className="eyebrow">Verified revenue</span>
          <strong>{formatMoney(visibleRevenue)}</strong>
          <span className="muted">From approved payments in your scope</span>
        </div>
      </div>

      {myOrganizer && (
        <div className="glass glass-card card-flat organizer-payment-strip">
          <div>
            <span className="eyebrow">Payment details guests see</span>
            <strong style={{ display: 'block', marginTop: 6 }}>
              {myOrganizer.name} · {myOrganizer.phone || 'No phone listed'}
            </strong>
            <span className="muted" style={{ fontSize: '0.8rem' }}>
              bKash {myOrganizer.bkashNumber || '—'} · Nagad {myOrganizer.nagadNumber || '—'} · Rocket {myOrganizer.rocketNumber || '—'}
            </span>
          </div>
          <span className={`badge ${myOrganizer.paymentEditable ? 'badge-success' : 'badge-warning'}`}>
            {myOrganizer.paymentEditable ? 'Payment editing authorised' : 'Read-only payment details'}
          </span>
        </div>
      )}

      <div className="glass glass-card card-flat">
        <div className="admin-filters">
          <div className="search-field">
            <Search size={16} />
            <input
              className="input"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search TrxID, player, team or phone…"
            />
          </div>
          <div className="field">
            <select className="select" value={tournamentFilter} onChange={(event) => setTournamentFilter(event.target.value)}>
              <option value="">All assigned tournaments</option>
              {scopedTournaments.map((tournament) => (
                <option key={tournament.id} value={tournament.id}>{tournament.name}</option>
              ))}
            </select>
          </div>
        </div>

        {tournamentsLoading || registrationsLoading ? (
          <LoadingBlock rows={5} />
        ) : scopedRegistrations.length === 0 ? (
          <EmptyState
            icon={<ClipboardCheck size={26} />}
            title="No registrations to review"
            description="Registrations for your assigned tournaments will appear here after guests submit payment proof."
          />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Player / team</th>
                  <th>Tournament</th>
                  <th>Payment proof</th>
                  <th>Status</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {scopedRegistrations.map((registration) => (
                  <tr key={registration.id}>
                    <td>
                      <strong style={{ fontSize: '0.88rem' }}>{registration.teamName}</strong>
                      <span className="faint" style={{ display: 'block', fontSize: '0.74rem', marginTop: 3 }}>
                        {registration.playerName} · {registration.phone} · {registration.registrationCode}
                      </span>
                    </td>
                    <td>
                      <strong style={{ fontSize: '0.82rem' }}>{tournamentNames.get(registration.tournamentId) ?? 'Tournament'}</strong>
                      <span className="faint" style={{ display: 'block', fontSize: '0.74rem', marginTop: 3 }}>{formatMoney(registration.amount)}</span>
                    </td>
                    <td>
                      <span className="row" style={{ gap: 6, fontSize: '0.8rem' }}>
                        <CreditCard size={14} /> {registration.paymentMethod}
                        {paymentBadge(registration.paymentStatus === 'paid' ? 'approved' : registration.paymentStatus === 'failed' ? 'rejected' : 'pending')}
                      </span>
                      <span className="code-chip" style={{ display: 'inline-block', marginTop: 6 }}>{registration.transactionId}</span>
                      <span className="faint" style={{ display: 'block', fontSize: '0.72rem', marginTop: 4 }}>{formatDateTime(registration.createdAt)}</span>
                    </td>
                    <td>
                      <div className="row" style={{ gap: 6 }}>
                        <RegistrationStatusBadge status={registration.status} />
                        <PaymentStatusBadge status={registration.paymentStatus} />
                      </div>
                    </td>
                    <td>
                      <div className="row admin-action-row wrap">
                        {registration.screenshotPath && (
                          <button type="button" className="btn btn-glass btn-sm" onClick={() => void openProof(registration)}>
                            <ImageIcon size={14} /> Proof
                          </button>
                        )}
                        {registration.paymentStatus === 'pending' && (
                          <>
                            <button
                              type="button"
                              className="btn btn-success btn-sm"
                              disabled={busyId === registration.id}
                              onClick={() => void runAction(
                                registration,
                                () => verifyAndConfirmPayment(registration.id, registration.version),
                                'Payment verified and entry confirmed.',
                              )}
                            >
                              <BadgeCheck size={14} /> Verify & approve
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              disabled={busyId === registration.id}
                              onClick={() => { setFailTarget(registration); setFailNote(''); }}
                            >
                              <XCircle size={14} /> Reject payment
                            </button>
                          </>
                        )}
                        {registration.status !== 'rejected' && registration.status !== 'cancelled' && registration.paymentStatus !== 'pending' && (
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            disabled={busyId === registration.id}
                            onClick={() => { setRejectTarget(registration); setRejectReason(''); }}
                          >
                            <XCircle size={14} /> Reject entry
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="notice">
        <ShieldCheck size={17} />
        <span>
          Manual verification only: open the screenshot, match the Transaction ID with the organiser’s payment number, then approve. The backend records who verified each payment.
        </span>
      </div>

      <ConfirmDialog
        open={Boolean(failTarget)}
        title="Reject payment proof"
        description={`${failTarget?.teamName ?? ''} · ${failTarget?.registrationCode ?? ''}`}
        message="The guest will be able to submit a corrected Transaction ID and screenshot."
        confirmLabel="Reject payment"
        busy={busyId === failTarget?.id}
        onCancel={() => setFailTarget(null)}
        onConfirm={() => {
          if (!failTarget) return;
          void (async () => {
            await runAction(
              failTarget,
              () => rejectPayment(failTarget.id, failTarget.version, failNote),
              'Payment rejected. The guest can resubmit proof.',
            );
            setFailTarget(null);
          })();
        }}
      >
        <div className="field">
          <label htmlFor="fail-note">Reason shown to the guest</label>
          <textarea id="fail-note" className="textarea" rows={3} value={failNote} onChange={(event) => setFailNote(event.target.value)} placeholder="Transaction ID not found in the payment statement" />
        </div>
      </ConfirmDialog>

      <ConfirmDialog
        open={Boolean(rejectTarget)}
        title="Reject this entry"
        description={`${rejectTarget?.playerName ?? ''} · ${rejectTarget?.teamName ?? ''}`}
        message="This closes the registration. The guest cannot resubmit a rejected entry."
        confirmLabel="Reject entry"
        danger
        busy={busyId === rejectTarget?.id}
        onCancel={() => setRejectTarget(null)}
        onConfirm={() => {
          if (!rejectTarget) return;
          void (async () => {
            await runAction(
              rejectTarget,
              () => rejectRegistrationScoped(rejectTarget.id, rejectTarget.version, rejectReason),
              'Registration rejected.',
            );
            setRejectTarget(null);
          })();
        }}
      >
        <div className="field">
          <label htmlFor="reject-reason">Reason</label>
          <textarea id="reject-reason" className="textarea" rows={3} value={rejectReason} onChange={(event) => setRejectReason(event.target.value)} required />
        </div>
      </ConfirmDialog>

      <Modal
        open={Boolean(paymentForm)}
        onClose={() => setPaymentForm(null)}
        title="Edit your payment details"
        description="Only numbers configured here are shown to guests for your tournaments. Gateway configuration stays with the Super Admin."
        footer={
          <>
            <button type="button" className="btn btn-glass" onClick={() => setPaymentForm(null)} disabled={Boolean(busyId)}>Cancel</button>
            <button type="submit" form="organizer-payment-form" className="btn btn-primary" disabled={Boolean(busyId)}>
              {busyId && <span className="spinner" />} Save payment details
            </button>
          </>
        }
      >
        {paymentForm && (
          <form id="organizer-payment-form" className="stack" onSubmit={savePaymentDetails}>
            <div className="grid-2">
              <div className="field">
                <label htmlFor="org-bkash">bKash number</label>
                <input id="org-bkash" className="input" value={paymentForm.bkashNumber} onChange={(event) => setPaymentForm({ ...paymentForm, bkashNumber: event.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="org-nagad">Nagad number</label>
                <input id="org-nagad" className="input" value={paymentForm.nagadNumber} onChange={(event) => setPaymentForm({ ...paymentForm, nagadNumber: event.target.value })} />
              </div>
            </div>
            <div className="grid-2">
              <div className="field">
                <label htmlFor="org-rocket">Rocket number</label>
                <input id="org-rocket" className="input" value={paymentForm.rocketNumber} onChange={(event) => setPaymentForm({ ...paymentForm, rocketNumber: event.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="org-bank">Bank details</label>
                <input id="org-bank" className="input" value={paymentForm.bankDetails} onChange={(event) => setPaymentForm({ ...paymentForm, bankDetails: event.target.value })} />
              </div>
            </div>
            <div className="notice" style={{ margin: 0 }}>
              <CheckCircle2 size={16} /> Changes take effect for new submissions immediately. Existing registrations keep the payment number shown at submission time.
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
