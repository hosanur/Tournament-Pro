import { useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Download,
  Eye,
  Image as ImageIcon,
  RotateCcw,
  Trophy,
  XCircle,
} from 'lucide-react';
import { PaymentStatusBadge, RegistrationStatusBadge } from '@/components/domain/RoleBadge';
import { PageHeader } from '@/components/ui/common';
import { EmptyState, ErrorState, LoadingBlock } from '@/components/ui/Feedback';
import { ConfirmDialog, Modal } from '@/components/ui/Modal';
import { useAllTournaments, useFixtures, useMatches, useMyRegistrations } from '@/hooks/useDomainData';
import { toFriendlyError } from '@/lib/errors';
import { downloadReceipt } from '@/lib/exports';
import { formatDateTime, formatMoney } from '@/lib/format';
import {
  cancelRegistration,
  getPaymentScreenshotUrl,
  resubmitRegistrationPayment,
  uploadPaymentScreenshot,
} from '@/services/database-service';
import { useAuth } from '@/store/AuthProvider';
import { useToast } from '@/store/ToastProvider';
import type { PaymentMethod, Registration } from '@/types';

const RESUBMIT_METHODS: PaymentMethod[] = ['bKash', 'Nagad', 'Rocket', 'Bank Transfer', 'Bank Card'];

interface ResubmitForm {
  registration: Registration;
  method: PaymentMethod;
  paymentNumber: string;
  transactionId: string;
  screenshot: File | null;
}

export function PlayerDashboardPage() {
  const { profile } = useAuth();
  const { notify } = useToast();
  const { data: registrations, loading, error } = useMyRegistrations(profile?.uid);
  const { data: tournaments } = useAllTournaments();
  const { data: fixtures } = useFixtures();
  const { data: matches } = useMatches();

  const [resubmit, setResubmit] = useState<ResubmitForm | null>(null);
  const [resubmitting, setResubmitting] = useState(false);
  const [cancelTarget, setCancelTarget] = useState<Registration | null>(null);
  const [cancelling, setCancelling] = useState(false);

  const tournamentNames = useMemo(
    () => new Map(tournaments.map((tournament) => [tournament.id, tournament])),
    [tournaments],
  );

  const stats = useMemo(() => {
    const confirmed = registrations.filter((item) => item.status === 'confirmed').length;
    const pending = registrations.filter((item) => item.status === 'pending').length;
    const paid = registrations.filter((item) => item.paymentStatus === 'paid').length;
    const total = registrations.reduce((sum, item) => sum + Number(item.amount ?? 0), 0);
    return { confirmed, pending, paid, total };
  }, [registrations]);

  const schedules = useMemo(() => {
    const myTournamentIds = new Set(registrations.map((item) => item.tournamentId));
    const now = Date.now();
    const fixtureRows = fixtures
      .filter((fixture) => myTournamentIds.has(fixture.tournamentId) && new Date(fixture.scheduledAt).getTime() >= now)
      .map((fixture) => ({
        id: fixture.id,
        title: fixture.title,
        tournament: tournamentNames.get(fixture.tournamentId)?.name ?? 'Tournament',
        scheduledAt: fixture.scheduledAt,
        venue: fixture.venue,
        status: fixture.status,
      }));
    const matchRows = matches
      .filter((match) => myTournamentIds.has(match.tournamentId) && match.status !== 'completed' && match.status !== 'cancelled')
      .map((match) => ({
        id: match.id,
        title: match.title || `${match.teamA} vs ${match.teamB}`,
        tournament: tournamentNames.get(match.tournamentId)?.name ?? 'Tournament',
        scheduledAt: match.updatedAt,
        venue: 'Live match board',
        status: match.status,
      }));
    return [...fixtureRows, ...matchRows]
      .sort((a, b) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime())
      .slice(0, 8);
  }, [fixtures, matches, registrations, tournamentNames]);

  const openScreenshot = async (registration: Registration) => {
    if (!registration.screenshotPath) return;
    try {
      const url = await getPaymentScreenshotUrl(registration.screenshotPath);
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (screenshotError) {
      notify(toFriendlyError(screenshotError), 'error');
    }
  };

  const submitResubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!resubmit || !profile?.uid || !resubmit.screenshot) return;
    setResubmitting(true);
    try {
      const path = await uploadPaymentScreenshot(resubmit.screenshot, profile.uid);
      await resubmitRegistrationPayment({
        registrationId: resubmit.registration.id,
        paymentMethod: resubmit.method,
        paymentNumber: resubmit.paymentNumber,
        transactionId: resubmit.transactionId,
        screenshotPath: path,
      });
      notify('New payment proof submitted for verification.', 'success');
      setResubmit(null);
    } catch (resubmitError) {
      notify(toFriendlyError(resubmitError), 'error');
    } finally {
      setResubmitting(false);
    }
  };

  const confirmCancel = async () => {
    if (!cancelTarget) return;
    setCancelling(true);
    try {
      await cancelRegistration(cancelTarget.id, cancelTarget.version);
      notify('Registration cancelled.', 'success');
      setCancelTarget(null);
    } catch (cancelError) {
      notify(toFriendlyError(cancelError), 'error');
    } finally {
      setCancelling(false);
    }
  };

  return (
    <div className="stack">
      <PageHeader
        eyebrow="Player dashboard"
        title="My registrations"
        description="Track submissions, payment verification, receipts and upcoming schedules in real time."
        actions={<Link to="/tournaments" className="btn btn-glass"><Trophy size={16} /> Find a tournament</Link>}
      />

      <div className="grid-4 dashboard-stats">
        <div className="stat-card"><span className="stat-icon"><ClipboardList size={18} /></span><strong className="stat-value">{registrations.length}</strong><span className="stat-label">Total entries</span></div>
        <div className="stat-card"><span className="stat-icon"><CheckCircle2 size={18} /></span><strong className="stat-value">{stats.confirmed}</strong><span className="stat-label">Confirmed</span></div>
        <div className="stat-card"><span className="stat-icon"><CalendarClock size={18} /></span><strong className="stat-value">{stats.pending}</strong><span className="stat-label">Awaiting review</span></div>
        <div className="stat-card"><span className="stat-icon"><Trophy size={18} /></span><strong className="stat-value">{formatMoney(stats.total)}</strong><span className="stat-label">Submitted fees ({stats.paid} verified)</span></div>
      </div>

      {loading ? (
        <div className="glass glass-card card-flat"><LoadingBlock rows={4} /></div>
      ) : error ? (
        <div className="glass glass-card card-flat"><ErrorState message={error} /></div>
      ) : registrations.length === 0 ? (
        <div className="glass glass-card card-flat">
          <EmptyState
            icon={<ClipboardList size={26} />}
            title="No registrations yet"
            description="Choose a tournament, send the entry fee and submit your payment proof to get started."
            action={<Link to="/tournaments" className="btn btn-primary">Browse tournaments</Link>}
          />
        </div>
      ) : (
        <div className="registration-list">
          {registrations.map((registration) => {
            const tournament = tournamentNames.get(registration.tournamentId);
            return (
              <div key={registration.id} className="glass glass-card registration-card animate-in">
                <div className="row-between wrap" style={{ gap: 12 }}>
                  <div>
                    <span className="eyebrow">{tournament?.name ?? 'Tournament'}</span>
                    <h3 style={{ margin: '6px 0 4px' }}>{registration.teamName}</h3>
                    <span className="faint code-chip">{registration.registrationCode}</span>
                  </div>
                  <div className="row wrap" style={{ gap: 8 }}>
                    <RegistrationStatusBadge status={registration.status} />
                    <PaymentStatusBadge status={registration.paymentStatus} />
                  </div>
                </div>

                <div className="registration-meta">
                  <span><strong>Captain</strong> {registration.captainName}</span>
                  <span><strong>Game ID</strong> {registration.gameId}</span>
                  <span><strong>Phone</strong> {registration.phone}</span>
                  <span><strong>Method</strong> {registration.paymentMethod}</span>
                  <span><strong>TrxID</strong> {registration.transactionId}</span>
                  <span><strong>Fee</strong> {formatMoney(registration.amount)}</span>
                </div>

                {registration.status === 'confirmed' && (
                  <div className="confirm-banner"><CheckCircle2 size={18} /> Registration confirmed. Your slot is reserved.</div>
                )}
                {registration.paymentStatus === 'failed' && (
                  <div className="notice" style={{ background: 'color-mix(in srgb, var(--danger) 10%, transparent)' }}>
                    <XCircle size={17} /> Payment could not be verified. Submit a new transaction ID and screenshot.
                  </div>
                )}
                {registration.rejectionReason && (
                  <div className="notice"><strong>Review note:</strong> {registration.rejectionReason}</div>
                )}

                <div className="row wrap registration-actions">
                  <Link to={`/registration/${registration.id}`} className="btn btn-glass btn-sm"><Eye size={15} /> Confirmation</Link>
                  <button type="button" className="btn btn-glass btn-sm" onClick={() => downloadReceipt(registration, tournament)}><Download size={15} /> Receipt</button>
                  {registration.screenshotPath && (
                    <button type="button" className="btn btn-glass btn-sm" onClick={() => void openScreenshot(registration)}><ImageIcon size={15} /> Payment proof</button>
                  )}
                  {registration.paymentStatus === 'failed' && (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => setResubmit({ registration, method: registration.paymentMethod, paymentNumber: '', transactionId: '', screenshot: null })}
                    >
                      <RotateCcw size={15} /> Resubmit proof
                    </button>
                  )}
                  {registration.status === 'pending' && (
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setCancelTarget(registration)}>Cancel entry</button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <section className="glass glass-card card-flat">
        <div style={{ padding: '20px 20px 0' }}>
          <span className="eyebrow">Your schedule</span>
          <h2 style={{ margin: '6px 0 4px' }}>Upcoming fixtures</h2>
          <p className="muted" style={{ fontSize: '0.84rem' }}>Live updates arrive automatically from the tournament schedule.</p>
        </div>
        {schedules.length === 0 ? (
          <EmptyState icon={<CalendarClock size={24} />} title="No upcoming schedule" description="Fixtures and matches for your tournaments will appear here." />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Event</th><th>Tournament</th><th>When</th><th>Venue</th><th>Status</th></tr></thead>
              <tbody>
                {schedules.map((item) => (
                  <tr key={item.id}>
                    <td><strong>{item.title}</strong></td>
                    <td className="muted">{item.tournament}</td>
                    <td className="muted">{formatDateTime(item.scheduledAt)}</td>
                    <td className="muted">{item.venue || 'TBA'}</td>
                    <td><span className="badge badge-info">{item.status.replace('_', ' ')}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <Modal
        open={Boolean(resubmit)}
        onClose={() => setResubmit(null)}
        title="Resubmit payment proof"
        description="Only a failed payment can be resubmitted. An admin will verify the new transaction."
        footer={
          <>
            <button type="button" className="btn btn-glass" onClick={() => setResubmit(null)} disabled={resubmitting}>Cancel</button>
            <button type="submit" form="resubmit-form" className="btn btn-primary" disabled={resubmitting}>
              {resubmitting && <span className="spinner" />} Submit proof
            </button>
          </>
        }
      >
        {resubmit && (
          <form id="resubmit-form" className="stack" onSubmit={submitResubmit}>
            <div className="field">
              <label htmlFor="resubmit-method">Payment method</label>
              <select
                id="resubmit-method"
                className="select"
                value={resubmit.method}
                onChange={(event) => setResubmit({ ...resubmit, method: event.target.value as PaymentMethod })}
              >
                {RESUBMIT_METHODS.map((method) => <option key={method} value={method}>{method}</option>)}
              </select>
            </div>
            <div className="grid-2">
              <div className="field">
                <label htmlFor="resubmit-number">Number / account used</label>
                <input id="resubmit-number" className="input" value={resubmit.paymentNumber} onChange={(event) => setResubmit({ ...resubmit, paymentNumber: event.target.value })} required />
              </div>
              <div className="field">
                <label htmlFor="resubmit-trx">New transaction ID</label>
                <input id="resubmit-trx" className="input" value={resubmit.transactionId} onChange={(event) => setResubmit({ ...resubmit, transactionId: event.target.value })} minLength={4} required />
              </div>
            </div>
            <div className="field">
              <label htmlFor="resubmit-screenshot">New screenshot</label>
              <input id="resubmit-screenshot" className="input" type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => setResubmit({ ...resubmit, screenshot: event.target.files?.[0] ?? null })} required />
            </div>
          </form>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        title="Cancel this registration?"
        message="Your entry will be released so another player can take the slot. Verified payments are not refunded automatically — contact the organiser for refunds."
        confirmLabel="Cancel registration"
        busy={cancelling}
        onCancel={() => setCancelTarget(null)}
        onConfirm={() => void confirmCancel()}
      />
    </div>
  );
}
