import { Link, useParams } from 'react-router-dom';
import {
  CalendarClock,
  CheckCircle2,
  Clock3,
  Download,
  Image as ImageIcon,
  MapPin,
  ShieldCheck,
  Trophy,
  XCircle,
} from 'lucide-react';
import { PaymentStatusBadge, RegistrationStatusBadge } from '@/components/domain/RoleBadge';
import { GlassCard } from '@/components/ui/common';
import { EmptyState, ErrorState, LoadingBlock } from '@/components/ui/Feedback';
import { useRegistration, useTournament, useTournamentFixtures } from '@/hooks/useDomainData';
import { downloadReceipt } from '@/lib/exports';
import { formatDateTime, formatMoney } from '@/lib/format';
import { getPaymentScreenshotUrl } from '@/services/database-service';
import { useToast } from '@/store/ToastProvider';
import { toFriendlyError } from '@/lib/errors';

export function RegistrationConfirmationPage() {
  const { id } = useParams<{ id: string }>();
  const { registration, loading, error } = useRegistration(id);
  const { tournament } = useTournament(registration?.tournamentId);
  const { data: fixtures } = useTournamentFixtures(registration?.tournamentId);
  const { notify } = useToast();

  if (loading) return <GlassCard><LoadingBlock rows={3} /></GlassCard>;
  if (error || !registration) {
    return (
      <GlassCard>
        <ErrorState message={error ?? 'This registration could not be found.'} />
        <div className="center"><Link to="/dashboard" className="btn btn-glass">Back to dashboard</Link></div>
      </GlassCard>
    );
  }

  const isConfirmed = registration.status === 'confirmed';
  const nextFixtures = fixtures
    .filter((fixture) => new Date(fixture.scheduledAt).getTime() >= Date.now())
    .sort((a, b) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime())
    .slice(0, 5);

  const openProof = async () => {
    if (!registration.screenshotPath) return;
    try {
      const url = await getPaymentScreenshotUrl(registration.screenshotPath);
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (proofError) {
      notify(toFriendlyError(proofError), 'error');
    }
  };

  return (
    <div className="stack confirmation-page">
      <GlassCard className={`confirmation-hero ${isConfirmed ? 'confirmed' : ''}`}>
        <div className="confirmation-icon">
          {isConfirmed ? <CheckCircle2 size={36} /> : registration.status === 'rejected' ? <XCircle size={36} /> : <Clock3 size={36} />}
        </div>
        <span className="eyebrow">Registration {registration.registrationCode}</span>
        <h1 style={{ margin: '10px 0 8px' }}>
          {isConfirmed ? 'You are confirmed!' : registration.status === 'rejected' ? 'Registration rejected' : 'Payment under review'}
        </h1>
        <p className="muted" style={{ maxWidth: 640 }}>
          {isConfirmed
            ? 'Your entry is approved. Keep this confirmation and your receipt for check-in.'
            : registration.status === 'rejected'
              ? 'An administrator reviewed this entry and rejected it. See the note below or contact the organiser.'
              : 'Your details and payment proof are saved. An administrator must verify the transaction ID and screenshot before this entry is approved.'}
        </p>
        <div className="row wrap center" style={{ gap: 8, justifyContent: 'center', marginTop: 18 }}>
          <RegistrationStatusBadge status={registration.status} />
          <PaymentStatusBadge status={registration.paymentStatus} />
        </div>
        {registration.rejectionReason && (
          <div className="notice" style={{ marginTop: 18, maxWidth: 640, textAlign: 'left' }}>
            <strong>Admin note:</strong> {registration.rejectionReason}
          </div>
        )}
        <div className="row wrap center" style={{ gap: 10, justifyContent: 'center', marginTop: 24 }}>
          <button type="button" className="btn btn-primary" onClick={() => downloadReceipt(registration, tournament)}><Download size={16} /> Download receipt</button>
          {registration.screenshotPath && (
            <button type="button" className="btn btn-glass" onClick={() => void openProof()}><ImageIcon size={16} /> View payment proof</button>
          )}
          <Link to="/dashboard" className="btn btn-glass">My dashboard</Link>
        </div>
      </GlassCard>

      <div className="grid-2">
        <GlassCard className="reg-panel">
          <span className="eyebrow"><Trophy size={14} /> Tournament</span>
          <h2 style={{ margin: '8px 0' }}>{tournament?.name ?? 'Tournament'}</h2>
          <p className="muted" style={{ fontSize: '0.86rem' }}>{tournament?.description || 'Details are managed by the organiser.'}</p>
          <div className="divider" style={{ margin: '18px 0' }} />
          <div className="registration-meta">
            <span><strong>Team</strong> {registration.teamName}</span>
            <span><strong>Captain</strong> {registration.captainName}</span>
            <span><strong>Squad</strong> {registration.teamPlayers.length ? registration.teamPlayers.map((player) => player.name).join(', ') : '—'}</span>
            <span><strong>Email</strong> {registration.email}</span>
            <span><strong>Phone</strong> {registration.phone}</span>
            <span><strong>Fee</strong> {formatMoney(registration.amount)}</span>
          </div>
          {tournament && (
            <div className="row wrap" style={{ gap: 16, marginTop: 18, fontSize: '0.84rem' }}>
              <span className="row muted" style={{ gap: 6 }}><CalendarClock size={15} /> {formatDateTime(tournament.startDate)}</span>
              <span className="row muted" style={{ gap: 6 }}><MapPin size={15} /> {tournament.location || 'Venue TBA'}</span>
            </div>
          )}
        </GlassCard>

        <GlassCard className="reg-panel">
          <span className="eyebrow"><ShieldCheck size={14} /> Payment record</span>
          <h2 style={{ margin: '8px 0 16px' }}>Submitted proof</h2>
          <div className="registration-meta">
            <span><strong>Method</strong> {registration.paymentMethod}</span>
            <span><strong>Sent to</strong> {registration.paymentNumber || '—'}</span>
            <span><strong>Transaction ID</strong> {registration.transactionId}</span>
            <span><strong>Submitted</strong> {formatDateTime(registration.createdAt)}</span>
            <span><strong>Verified</strong> {registration.paymentVerifiedAt ? formatDateTime(registration.paymentVerifiedAt) : 'Pending admin review'}</span>
            <span><strong>Amount</strong> {formatMoney(registration.amount)}</span>
          </div>
          <div className="notice" style={{ marginTop: 18 }}>
            <ShieldCheck size={17} /> Payment status changes only when an authorised administrator verifies the transaction. No automatic confirmation is possible in this manual-transfer flow.
          </div>
        </GlassCard>
      </div>

      <GlassCard className="card-flat">
        <div style={{ padding: '20px 20px 0' }}>
          <span className="eyebrow">Schedule</span>
          <h2 style={{ margin: '6px 0 4px' }}>Your next fixtures</h2>
        </div>
        {nextFixtures.length === 0 ? (
          <EmptyState icon={<CalendarClock size={24} />} title="Schedule not published yet" description="Fixtures for this tournament will appear here as soon as they are available." />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Fixture</th><th>Stage</th><th>Scheduled</th><th>Venue</th></tr></thead>
              <tbody>
                {nextFixtures.map((fixture) => (
                  <tr key={fixture.id}>
                    <td><strong>{fixture.title}</strong></td>
                    <td className="muted">{fixture.stage || '—'}</td>
                    <td className="muted">{formatDateTime(fixture.scheduledAt)}</td>
                    <td className="muted">{fixture.venue || 'TBA'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </GlassCard>
    </div>
  );
}
