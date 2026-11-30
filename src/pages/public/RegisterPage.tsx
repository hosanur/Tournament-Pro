import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  CreditCard,
  Gamepad2,
  Info,
  LockKeyhole,
  Mail,
  Phone,
  ShieldCheck,
  Trophy,
  UploadCloud,
  UserRound,
  UsersRound,
} from 'lucide-react';
import { PageHeader } from '@/components/ui/common';
import { EmptyState, ErrorState, LoadingBlock } from '@/components/ui/Feedback';
import { usePublicTournaments, useSiteContent, useTournament, useTournamentRegistrations } from '@/hooks/useDomainData';
import { contentValue } from '@/lib/content';
import { toFriendlyError } from '@/lib/errors';
import { formatDate, formatMoney } from '@/lib/format';
import {
  createRegistration,
  getRegistrationSlotInfo,
  uploadPaymentScreenshot,
} from '@/services/database-service';
import { useAuth } from '@/store/AuthProvider';
import { useToast } from '@/store/ToastProvider';
import type { PaymentMethod, Registration, SlotInfo } from '@/types';

const PAYMENT_METHODS: PaymentMethod[] = ['bKash', 'Nagad', 'Rocket', 'Bank Transfer', 'Bank Card'];

const methodContentKey: Record<PaymentMethod, string> = {
  bKash: 'payment_bkash',
  Nagad: 'payment_nagad',
  Rocket: 'payment_rocket',
  'Bank Transfer': 'payment_bank',
  'Bank Card': 'payment_bank',
};

export function RegisterPage() {
  const { tournamentId } = useParams<{ tournamentId: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const { isAuthenticated, profile, loading: authLoading } = useAuth();
  const { notify } = useToast();
  const { data: tournaments, loading: tournamentsLoading, error: tournamentsError } = usePublicTournaments();
  const { data: content } = useSiteContent();
  const [selectedId, setSelectedId] = useState(tournamentId ?? '');
  const { tournament } = useTournament(selectedId || undefined);
  const { data: liveRegistrations } = useTournamentRegistrations(selectedId || undefined);

  const [slot, setSlot] = useState<SlotInfo | null>(null);
  const [slotLoading, setSlotLoading] = useState(false);
  const [slotError, setSlotError] = useState<string | null>(null);
  const [teamName, setTeamName] = useState('');
  const [captainName, setCaptainName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState(profile?.email ?? '');
  const [members, setMembers] = useState('');
  const [gameId, setGameId] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('bKash');
  const [paymentNumber, setPaymentNumber] = useState('');
  const [transactionId, setTransactionId] = useState('');
  const [screenshot, setScreenshot] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (tournamentId) setSelectedId(tournamentId);
  }, [tournamentId]);

  useEffect(() => {
    if (profile?.email && !email) setEmail(profile.email);
  }, [profile?.email, email]);

  useEffect(() => {
    if (!selectedId) {
      setSlot(null);
      return;
    }
    let active = true;
    setSlotLoading(true);
    setSlotError(null);
    getRegistrationSlotInfo(selectedId)
      .then((info) => { if (active) setSlot(info); })
      .catch((error: unknown) => { if (active) setSlotError(toFriendlyError(error)); })
      .finally(() => { if (active) setSlotLoading(false); });
    return () => { active = false; };
  }, [selectedId, liveRegistrations.length]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const paymentInstructions = useMemo(() => {
    const detail = contentValue(content, methodContentKey[paymentMethod], 'Payment details will be announced by the organiser.');
    const general = contentValue(content, 'payment_instructions', '');
    return general ? `${detail}\n\n${general}` : detail;
  }, [content, paymentMethod]);

  const fee = slot?.entryFee ?? tournament?.entryFee ?? 0;
  const slotsLabel = slot?.maxParticipants
    ? `${slot.availableSlots ?? 0} of ${slot.maxParticipants} slots left`
    : 'Open slots';

  const handleFile = (file: File | undefined) => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setScreenshot(file ?? null);
    setPreviewUrl(file ? URL.createObjectURL(file) : null);
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!selectedId) {
      notify('Choose a tournament first.', 'error');
      return;
    }
    if (!isAuthenticated || authLoading) {
      const next = `${location.pathname}${location.search}`;
      navigate(`/login?next=${encodeURIComponent(next)}`);
      return;
    }
    if (profile?.status !== 'active') {
      notify(profile?.status === 'pending' ? 'Your account is waiting for approval.' : 'Your account is not active.', 'error');
      return;
    }
    if (!slot?.isOpen) {
      notify('Registration for this tournament is closed or full.', 'error');
      return;
    }
    if (!screenshot) {
      notify('Upload the payment screenshot before submitting.', 'error');
      return;
    }
    if (!profile) return;

    setBusy(true);
    try {
      const screenshotPath = await uploadPaymentScreenshot(screenshot, profile.uid);
      const registration: Registration = await createRegistration({
        tournamentId: selectedId,
        teamName,
        captainName,
        phone,
        email,
        teamMembers: members,
        gameId,
        paymentMethod,
        paymentNumber,
        transactionId,
        amount: slot.entryFee,
        screenshotPath,
      });
      notify('Registration submitted. Admin verification is required before confirmation.', 'success');
      navigate(`/registration/${registration.id}`);
    } catch (submitError) {
      notify(toFriendlyError(submitError), 'error');
    } finally {
      setBusy(false);
    }
  };

  if (tournamentsError) {
    return (
      <div className="glass glass-card card-flat">
        <ErrorState message={tournamentsError} />
      </div>
    );
  }

  return (
    <div className="stack registration-page">
      <PageHeader
        eyebrow="Tournament registration"
        title="Claim your slot"
        description="Submit your team details and payment proof. Your place is confirmed only after an administrator verifies the transaction."
      />

      {!isAuthenticated && !authLoading && (
        <div className="notice reg-notice">
          <LockKeyhole size={18} />
          <span>
            You can fill the form now. To submit, <Link to={`/join?next=${encodeURIComponent(location.pathname + location.search)}`} className="link-button">create a free player account</Link> or <Link to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`} className="link-button">sign in</Link>.
          </span>
        </div>
      )}

      <div className="registration-layout">
        <form className="stack" onSubmit={handleSubmit}>
          <section className="glass glass-card reg-panel animate-in">
            <div className="reg-section-head">
              <span className="reg-step">01</span>
              <div>
                <h2>Choose your event</h2>
                <p>Pick the tournament you want to join.</p>
              </div>
            </div>
            {tournamentsLoading ? (
              <LoadingBlock rows={2} />
            ) : tournaments.length === 0 ? (
              <EmptyState icon={<Trophy size={24} />} title="No tournaments published" description="Check back after the organiser publishes an event." />
            ) : (
              <div className="field">
                <label htmlFor="reg-tournament">Tournament selection</label>
                <select
                  id="reg-tournament"
                  className="select"
                  value={selectedId}
                  onChange={(event) => setSelectedId(event.target.value)}
                  required
                >
                  <option value="">Select a tournament…</option>
                  {tournaments.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}{item.status === 'registration' ? ' · Registration open' : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}
            {selectedId && tournament && (
              <div className="reg-tournament-summary">
                <div>
                  <strong>{tournament.name}</strong>
                  <span className="muted" style={{ fontSize: '0.8rem' }}>{tournament.format || 'Tournament'} · {formatDate(tournament.startDate)}</span>
                </div>
                <span className="badge badge-brand">{slotsLabel}</span>
              </div>
            )}
            {slotError && <div className="notice"><AlertTriangle size={16} /> {slotError}</div>}
          </section>

          <section className="glass glass-card reg-panel animate-in animate-delay-1">
            <div className="reg-section-head">
              <span className="reg-step">02</span>
              <div>
                <h2>Team & contact details</h2>
                <p>Captain details are used for confirmation and schedule updates.</p>
              </div>
            </div>
            <div className="grid-2">
              <div className="field">
                <label htmlFor="reg-team"><Gamepad2 size={14} /> Player / Team name</label>
                <input id="reg-team" className="input" value={teamName} onChange={(event) => setTeamName(event.target.value)} placeholder="e.g. Banglar Bagh" required />
              </div>
              <div className="field">
                <label htmlFor="reg-captain"><UserRound size={14} /> Captain name</label>
                <input id="reg-captain" className="input" value={captainName} onChange={(event) => setCaptainName(event.target.value)} placeholder="Full name" required />
              </div>
            </div>
            <div className="grid-2">
              <div className="field">
                <label htmlFor="reg-phone"><Phone size={14} /> Phone number</label>
                <input id="reg-phone" className="input" type="tel" value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="01XXXXXXXXX" required />
              </div>
              <div className="field">
                <label htmlFor="reg-email"><Mail size={14} /> Email address</label>
                <input id="reg-email" className="input" type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="captain@example.com" required />
              </div>
            </div>
            <div className="field">
              <label htmlFor="reg-game"><Gamepad2 size={14} /> Game ID / Player ID</label>
              <input id="reg-game" className="input" value={gameId} onChange={(event) => setGameId(event.target.value)} placeholder="In-game ID" required />
            </div>
            <div className="field">
              <label htmlFor="reg-members"><UsersRound size={14} /> Team members</label>
              <textarea
                id="reg-members"
                className="textarea"
                rows={4}
                value={members}
                onChange={(event) => setMembers(event.target.value)}
                placeholder="One member per line"
              />
              <span className="field-hint">Optional for solo registrations. Include the captain in the list if you want them shown on the receipt.</span>
            </div>
          </section>

          <section className="glass glass-card reg-panel animate-in animate-delay-2">
            <div className="reg-section-head">
              <span className="reg-step">03</span>
              <div>
                <h2>Send entry fee & upload proof</h2>
                <p>Use one of the official numbers below, then paste the transaction ID from the confirmation message.</p>
              </div>
            </div>

            <div className="payment-methods">
              {PAYMENT_METHODS.map((method) => (
                <button
                  key={method}
                  type="button"
                  className={`payment-method${paymentMethod === method ? ' active' : ''}`}
                  onClick={() => {
                    setPaymentMethod(method);
                    setPaymentNumber('');
                  }}
                >
                  <CreditCard size={16} />
                  {method}
                </button>
              ))}
            </div>

            <div className="payment-info">
              <div className="row-between wrap" style={{ gap: 12 }}>
                <div>
                  <span className="eyebrow">Payment destination</span>
                  <strong style={{ display: 'block', marginTop: 6, whiteSpace: 'pre-line' }}>{paymentInstructions.split('\n\n')[0]}</strong>
                </div>
                <span className="badge badge-warning">Manual verification</span>
              </div>
              <div className="divider" style={{ margin: '14px 0' }} />
              <div className="grid-2">
                <div className="field" style={{ margin: 0 }}>
                  <label htmlFor="reg-payment-number">Number / account you sent to</label>
                  <input
                    id="reg-payment-number"
                    className="input"
                    value={paymentNumber}
                    onChange={(event) => setPaymentNumber(event.target.value)}
                    placeholder="Copy the number shown above"
                    required
                  />
                </div>
                <div className="field" style={{ margin: 0 }}>
                  <label htmlFor="reg-trx">Transaction ID</label>
                  <input
                    id="reg-trx"
                    className="input code-input"
                    value={transactionId}
                    onChange={(event) => setTransactionId(event.target.value)}
                    placeholder="e.g. ABC123DEF4"
                    minLength={4}
                    required
                  />
                </div>
              </div>
              {paymentInstructions.includes('\n\n') && (
                <p className="muted" style={{ fontSize: '0.8rem', marginTop: 12, whiteSpace: 'pre-line' }}>
                  {paymentInstructions.split('\n\n').slice(1).join('\n\n')}
                </p>
              )}
            </div>

            <div className="field">
              <label htmlFor="reg-screenshot"><Camera size={14} /> Payment screenshot</label>
              <label className="upload-zone" htmlFor="reg-screenshot">
                {previewUrl ? (
                  <img src={previewUrl} alt="Payment proof preview" className="upload-preview" />
                ) : (
                  <UploadCloud size={28} />
                )}
                <strong>{screenshot ? screenshot.name : 'Click to upload confirmation screenshot'}</strong>
                <span className="field-hint">JPG, PNG or WEBP · up to 5 MB · stored privately and visible only to you and authorised staff.</span>
              </label>
              <input
                id="reg-screenshot"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="visually-hidden"
                onChange={(event) => handleFile(event.target.files?.[0])}
              />
            </div>

            <div className="fee-summary">
              <div>
                <span className="muted">Entry fee</span>
                <strong>{slotLoading ? 'Loading…' : formatMoney(fee)}</strong>
              </div>
              <div className="divider" style={{ margin: 0 }} />
              <div className="row-between">
                <span className="row" style={{ gap: 8 }}><Info size={15} /> Total to send</span>
                <strong className="text-gradient" style={{ fontSize: '1.6rem' }}>{formatMoney(fee)}</strong>
              </div>
              {slot && !slot.isOpen && (
                <div className="notice"><AlertTriangle size={16} /> Registration is currently closed or all slots are filled.</div>
              )}
            </div>

            <button type="submit" className="btn btn-primary btn-lg btn-block register-submit" disabled={busy || slotLoading}>
              {busy ? <span className="spinner" /> : <ShieldCheck size={18} />}
              {busy ? 'Submitting…' : 'Submit registration & payment proof'}
            </button>
            <p className="center faint" style={{ fontSize: '0.76rem', margin: '12px 0 0' }}>
              No payment is marked paid automatically. An admin verifies your TrxID and screenshot before approval.
            </p>
          </section>
        </form>

        <aside className="stack reg-aside">
          <div className="glass glass-card reg-help animate-in animate-delay-2">
            <span className="eyebrow">How it works</span>
            <h3>From payment to confirmation</h3>
            <ol className="reg-steps">
              <li><span>1</span> Send the exact fee using one of the listed methods.</li>
              <li><span>2</span> Copy the transaction ID from the confirmation message.</li>
              <li><span>3</span> Upload a screenshot and submit this form.</li>
              <li><span>4</span> Admin verifies the transaction and approves your entry.</li>
            </ol>
            <div className="notice" style={{ margin: 0 }}>
              <CheckCircle2 size={17} /> Your receipt and schedule appear in <Link to="/dashboard" className="link-button">My registrations</Link> after submission.
            </div>
          </div>

          <div className="glass glass-card reg-help animate-in animate-delay-3">
            <span className="eyebrow">Paid securely</span>
            <h3>No card details stored</h3>
            <p className="muted" style={{ fontSize: '0.84rem' }}>
              Bank/card transfers are settled through your bank or mobile banking app. Tournament Pro stores only the transaction reference and your screenshot — never card numbers or PINs.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
