import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Copy,
  CreditCard,
  Crown,
  Info,
  Phone,
  Plus,
  ShieldCheck,
  Trophy,
  UploadCloud,
  UserRound,
  UsersRound,
} from 'lucide-react';
import { PageHeader } from '@/components/ui/common';
import { EmptyState, ErrorState, LoadingBlock } from '@/components/ui/Feedback';
import { usePublicTournaments } from '@/hooks/useDomainData';
import { toFriendlyError } from '@/lib/errors';
import {
  availablePaymentMethods,
  buildTeamPlayers,
  GUEST_PAYMENT_METHODS,
  MAX_TEAM_PLAYERS,
  normalizeTeamSize,
  teamPlayerLimit,
  validateGuestRegistration,
} from '@/lib/guest-registration';
import { formatDate, formatMoney } from '@/lib/format';
import {
  createGuestRegistration,
  getRegistrationContext,
  uploadPaymentScreenshot,
} from '@/services/database-service';
import { useToast } from '@/store/ToastProvider';
import type { PaymentMethod, RegistrationContext } from '@/types';

export function RegisterPage() {
  const { tournamentId } = useParams<{ tournamentId: string }>();
  const navigate = useNavigate();
  const { notify } = useToast();
  const { data: tournaments, loading: tournamentsLoading, error: tournamentsError } = usePublicTournaments();

  const [selectedId, setSelectedId] = useState(tournamentId ?? '');
  const [context, setContext] = useState<RegistrationContext | null>(null);
  const [contextLoading, setContextLoading] = useState(false);
  const [contextError, setContextError] = useState<string | null>(null);

  const [phone, setPhone] = useState('');
  const [teamName, setTeamName] = useState('');
  const [playerNames, setPlayerNames] = useState<string[]>(['']);
  const [playerDetails, setPlayerDetails] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('bKash');
  const [transactionId, setTransactionId] = useState('');
  const [screenshot, setScreenshot] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (tournamentId) setSelectedId(tournamentId);
  }, [tournamentId]);

  useEffect(() => {
    if (!selectedId) {
      setContext(null);
      setContextError(null);
      return;
    }
    let active = true;
    setContextLoading(true);
    setContextError(null);
    getRegistrationContext(selectedId)
      .then((next) => {
        if (!active) return;
        setContext(next);
        setPlayerNames((current) => {
          const size = normalizeTeamSize(next.teamSize);
          if (size === 0) return [];
          const resized = current.slice(0, size);
          while (resized.length < size) resized.push('');
          return resized;
        });
        const methods = availablePaymentMethods(next);
        if (methods.length > 0) {
          setPaymentMethod((current) => (methods.includes(current) ? current : methods[0]));
        }
      })
      .catch((error: unknown) => {
        if (!active) return;
        setContext(null);
        setContextError(toFriendlyError(error));
      })
      .finally(() => {
        if (active) setContextLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedId]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const methods = useMemo(() => availablePaymentMethods(context), [context]);
  const selectedTournament = tournaments.find((item) => item.id === selectedId);
  const fee = context?.entryFee ?? selectedTournament?.entryFee ?? 0;
  const configuredTeamSize = normalizeTeamSize(context?.teamSize ?? selectedTournament?.teamSize ?? 11);
  const isFlexibleTeam = configuredTeamSize === 0;
  const teamSizeLimit = teamPlayerLimit(configuredTeamSize);
  const visiblePlayerSlots = isFlexibleTeam ? playerNames.length : configuredTeamSize;
  const slotsLabel = context?.maxParticipants
    ? `${context.availableSlots ?? 0} of ${context.maxParticipants} slots left`
    : 'Open slots';
  const paymentDestination = paymentMethod === 'Bank Transfer'
    ? context?.paymentNumbers['Bank Transfer'] ?? ''
    : context?.paymentNumbers[paymentMethod] ?? '';

  const handleFile = (file: File | undefined) => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setScreenshot(file ?? null);
    setPreviewUrl(file ? URL.createObjectURL(file) : null);
  };

  const copyDestination = async () => {
    if (!paymentDestination) return;
    try {
      await navigator.clipboard.writeText(paymentDestination);
      notify('Payment detail copied.', 'success');
    } catch {
      notify('Select and copy the number manually.', 'error');
    }
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!selectedId || !context) {
      notify('Choose a tournament first.', 'error');
      return;
    }
    const teamPlayers = buildTeamPlayers(playerNames);
    const validationError = validateGuestRegistration(
      {
        phone,
        teamName,
        playerNames,
        playerDetails,
        paymentMethod,
        transactionId,
        screenshot,
      },
      configuredTeamSize,
    );
    if (validationError) {
      notify(validationError, 'error');
      return;
    }
    if (!context.isOpen) {
      notify('Registration for this tournament is closed or full.', 'error');
      return;
    }
    if (methods.length === 0) {
      notify('Payment details are not configured for this tournament yet.', 'error');
      return;
    }
    if (!paymentDestination) {
      notify('Choose a payment method shown for this tournament.', 'error');
      return;
    }

    setBusy(true);
    try {
      const path = await uploadPaymentScreenshot(screenshot as File, selectedId);
      const registration = await createGuestRegistration({
        tournamentId: selectedId,
        phone,
        teamName,
        teamPlayers,
        playerDetails,
        paymentMethod,
        transactionId,
        screenshotPath: path,
      });
      notify('Submitted. Save your Registration ID — use it with your phone number to check status.', 'success');
      navigate(`/status?code=${encodeURIComponent(registration.registrationCode)}&phone=${encodeURIComponent(phone)}`);
    } catch (submitError) {
      notify(toFriendlyError(submitError), 'error');
    } finally {
      setBusy(false);
    }
  };

  if (tournamentsError) {
    return <ErrorState message={tournamentsError} />;
  }

  return (
    <div className="stack registration-page">
      <PageHeader
        eyebrow="Guest registration"
        title="Claim your slot — no account needed"
        description="Choose your tournament, send the fee to that tournament’s organiser, and upload payment proof. Your slot is confirmed only after the organiser verifies the transaction."
      />

      <div className="notice reg-notice">
        <ShieldCheck size={18} />
        <span>
          No signup or login. Save your <strong>Registration ID</strong> and the phone number you enter below — those two values are your status lookup key. <Link to="/status" className="link-button">Check an existing registration</Link>.
        </span>
      </div>

      <div className="registration-layout">
        <form className="stack" onSubmit={handleSubmit}>
          <section className="glass glass-card reg-panel animate-in">
            <div className="reg-section-head">
              <span className="reg-step">01</span>
              <div>
                <h2>Choose your event</h2>
                <p>Tournament fee, area, organiser and payment details load from the selected event.</p>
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
                      {item.name}{item.registrationOpen ? ' · Registration open' : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}
            {contextLoading && selectedId && <LoadingBlock rows={3} />}
            {contextError && <div className="notice"><AlertTriangle size={16} /> {contextError}</div>}
            {context && (
              <div className="reg-tournament-summary">
                <div>
                  <strong>{context.tournamentName}</strong>
                  <span className="muted" style={{ fontSize: '0.8rem' }}>
                    {context.areaName} · {context.format || 'Tournament'}{selectedTournament ? ` · ${formatDate(selectedTournament.startDate)}` : ''}
                  </span>
                </div>
                <span className={`badge ${context.isOpen ? 'badge-success' : 'badge-warning'}`}>{slotsLabel}</span>
              </div>
            )}
          </section>

          <section className="glass glass-card reg-panel animate-in animate-delay-1">
            <div className="reg-section-head">
              <span className="reg-step">02</span>
              <div>
                <h2>Players & team details</h2>
                <p>
                  {isFlexibleTeam
                    ? 'Player names are optional for this tournament. Add players up to 30; the first name becomes captain.'
                    : 'Each player gets a separate box. The first player is saved as the captain.'}
                </p>
              </div>
            </div>
            <div className="grid-2">
              <div className="field">
                <label htmlFor="reg-team"><UsersRound size={14} /> Team name</label>
                <input id="reg-team" className="input" value={teamName} onChange={(event) => setTeamName(event.target.value)} placeholder="e.g. Banglar Bagh" required />
              </div>
              <div className="field">
                <label htmlFor="reg-phone"><Phone size={14} /> Phone number</label>
                <input id="reg-phone" className="input" type="tel" value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="01XXXXXXXXX" required />
              </div>
            </div>
            {isFlexibleTeam && playerNames.length === 0 && (
              <div className="notice" style={{ marginTop: 14 }}>
                <Info size={16} /> Player names are not required here. Add players only if you want them saved with this registration.
              </div>
            )}
            <div className="player-grid">
              {Array.from({ length: visiblePlayerSlots }, (_, index) => (
                <div className={`field player-box${index === 0 ? ' player-box-captain' : ''}`} key={index}>
                  <label htmlFor={`reg-player-${index + 1}`}>
                    {index === 0 ? <Crown size={14} /> : <UserRound size={14} />}
                    Player {index + 1}{index === 0 ? ' · Captain' : ''}
                  </label>
                  <input
                    id={`reg-player-${index + 1}`}
                    className="input"
                    value={playerNames[index] ?? ''}
                    onChange={(event) => {
                      const value = event.target.value;
                      setPlayerNames((current) => {
                        const next = isFlexibleTeam ? current.slice(0, MAX_TEAM_PLAYERS) : current.slice(0, configuredTeamSize);
                        while (next.length <= index) next.push('');
                        next[index] = value;
                        return next;
                      });
                    }}
                    placeholder={index === 0 ? 'Captain’s full name' : 'Full name (optional)'}
                    required={!isFlexibleTeam && index === 0}
                  />
                </div>
              ))}
            </div>
            {isFlexibleTeam && (
              <div className="row wrap" style={{ gap: 8, marginBottom: 10 }}>
                {playerNames.length < MAX_TEAM_PLAYERS && (
                  <button
                    type="button"
                    className="btn btn-glass btn-sm"
                    onClick={() => setPlayerNames((current) => [...current.slice(0, MAX_TEAM_PLAYERS - 1), ''])}
                  >
                    <Plus size={15} /> Add player
                  </button>
                )}
                {playerNames.length > 0 && (
                  <button
                    type="button"
                    className="btn btn-glass btn-sm"
                    onClick={() => setPlayerNames((current) => current.slice(0, -1))}
                  >
                    Remove last box
                  </button>
                )}
              </div>
            )}
            <span className="field-hint">
              {isFlexibleTeam
                ? `No fixed player limit. Add up to ${MAX_TEAM_PLAYERS} players; the first name becomes captain.`
                : `${teamSizeLimit} player slots for this tournament. The first name is the captain; leave a later box blank if that player is not confirmed yet.`}
            </span>
            <div className="field" style={{ marginTop: 14 }}>
              <label htmlFor="reg-details">Squad notes</label>
              <textarea
                id="reg-details"
                className="textarea"
                rows={3}
                value={playerDetails}
                onChange={(event) => setPlayerDetails(event.target.value)}
                placeholder="Anything else the organiser should know about the team"
                required
              />
              <span className="field-hint">Used only by the organiser reviewing your entry.</span>
            </div>
          </section>

          <section className="glass glass-card reg-panel animate-in animate-delay-2">
            <div className="reg-section-head">
              <span className="reg-step">03</span>
              <div>
                <h2>Send fee & upload proof</h2>
                <p>Use the number shown for this tournament, then paste the Transaction ID and upload the screenshot.</p>
              </div>
            </div>

            {context && !context.hasPaymentConfig && (
              <div className="notice">
                <AlertTriangle size={16} /> Payment details for this tournament have not been configured yet. Please check back later.
              </div>
            )}

            <div className="payment-methods">
              {GUEST_PAYMENT_METHODS.map((method) => {
                const configured = Boolean(context?.paymentNumbers[method]?.trim());
                return (
                  <button
                    key={method}
                    type="button"
                    className={`payment-method${paymentMethod === method ? ' active' : ''}`}
                    disabled={!configured}
                    onClick={() => setPaymentMethod(method)}
                  >
                    <CreditCard size={16} />
                    {method}
                  </button>
                );
              })}
            </div>

            <div className="payment-info">
              <div className="row-between wrap" style={{ gap: 12 }}>
                <div>
                  <span className="eyebrow">Pay this organiser</span>
                  <strong style={{ display: 'block', marginTop: 6 }}>
                    {context?.organizerName ?? 'Organiser not assigned'}
                    {context?.organizerPhone ? ` · ${context.organizerPhone}` : ''}
                  </strong>
                </div>
                <span className="badge badge-warning">Manual verification</span>
              </div>
              <div className="divider" style={{ margin: '14px 0' }} />
              <div className="row-between wrap" style={{ gap: 12 }}>
                <div>
                  <span className="eyebrow">{paymentMethod === 'Bank Transfer' ? 'Bank account details' : `${paymentMethod} number`}</span>
                  <strong className="code-chip" style={{ display: 'block', marginTop: 6, whiteSpace: 'pre-line' }}>
                    {paymentDestination || 'Not configured for this tournament'}
                  </strong>
                </div>
                {paymentDestination && (
                  <button type="button" className="btn btn-glass btn-sm" onClick={() => void copyDestination()}>
                    <Copy size={15} /> Copy
                  </button>
                )}
              </div>
              {context?.instructions && (
                <p className="muted" style={{ fontSize: '0.82rem', marginTop: 14 }}>
                  {context.instructions}
                </p>
              )}
              {context?.gateway.enabled && (
                <div className="notice" style={{ marginTop: 12 }}>
                  <Info size={16} /> A gateway account is configured for this organiser, but this tournament currently uses manual verification. Do not use a card number here.
                </div>
              )}
              <div className="field" style={{ marginTop: 16 }}>
                <label htmlFor="reg-trx"><CreditCard size={14} /> Transaction ID</label>
                <input
                  id="reg-trx"
                  className="input code-input"
                  value={transactionId}
                  onChange={(event) => setTransactionId(event.target.value)}
                  placeholder="Copy the ID from your payment confirmation"
                  minLength={4}
                  required
                />
              </div>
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
                <span className="field-hint">JPG, PNG or WEBP · up to 5 MB · stored privately and visible only to the organiser reviewing this tournament.</span>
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
                <strong>{contextLoading ? 'Loading…' : formatMoney(fee)}</strong>
              </div>
              <div className="divider" style={{ margin: 0 }} />
              <div className="row-between">
                <span className="row" style={{ gap: 8 }}><Info size={15} /> Total to send</span>
                <strong className="text-gradient" style={{ fontSize: '1.6rem' }}>{formatMoney(fee)}</strong>
              </div>
              {context && !context.isOpen && (
                <div className="notice"><AlertTriangle size={16} /> Registration is currently closed or all slots are filled.</div>
              )}
            </div>

            <button
              type="submit"
              className="btn btn-primary btn-lg btn-block register-submit"
              disabled={busy || contextLoading || !context?.isOpen || methods.length === 0}
            >
              {busy ? <span className="spinner" /> : <ShieldCheck size={18} />}
              {busy ? 'Submitting…' : 'Submit registration & payment proof'}
            </button>
            <p className="center faint" style={{ fontSize: '0.76rem', margin: '12px 0 0' }}>
              Nothing is marked approved automatically. The organiser checks the TrxID and screenshot before confirming your entry.
            </p>
          </section>
        </form>

        <aside className="stack reg-aside">
          <div className="glass glass-card reg-help animate-in animate-delay-2">
            <span className="eyebrow">How it works</span>
            <h3>From payment to confirmation</h3>
            <ol className="reg-steps">
              <li><span>1</span> Send the exact fee to the number shown for your tournament.</li>
              <li><span>2</span> Copy the Transaction ID from the confirmation message.</li>
              <li><span>3</span> Upload the screenshot and submit the guest form.</li>
              <li><span>4</span> Save your Registration ID and check status with your phone number.</li>
              <li><span>5</span> The organiser verifies the transaction and approves your entry.</li>
            </ol>
            <div className="notice" style={{ margin: 0 }}>
              <CheckCircle2 size={17} /> Already registered? <Link to="/status" className="link-button">Look up your status</Link> with your Registration ID and phone number.
            </div>
          </div>

          <div className="glass glass-card reg-help animate-in animate-delay-3">
            <span className="eyebrow">Private by design</span>
            <h3>No account, no card data</h3>
            <p className="muted" style={{ fontSize: '0.84rem' }}>
              Tournament Pro stores the transaction reference and your screenshot only. Payment screenshots are private and scoped to the organiser handling your tournament.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
