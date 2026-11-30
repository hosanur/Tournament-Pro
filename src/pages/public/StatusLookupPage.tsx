import { useEffect, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Clock3,
  CreditCard,
  Image as ImageIcon,
  Phone,
  RotateCcw,
  Search,
  ShieldCheck,
  UploadCloud,
  XCircle,
} from 'lucide-react';
import { PaymentStatusBadge, RegistrationStatusBadge } from '@/components/domain/RoleBadge';
import { PageHeader } from '@/components/ui/common';
import { EmptyState, LoadingBlock } from '@/components/ui/Feedback';
import { toFriendlyError } from '@/lib/errors';
import {
  availablePaymentMethods,
  validateStatusLookup,
} from '@/lib/guest-registration';
import { formatDateTime, formatMoney } from '@/lib/format';
import {
  getPaymentScreenshotUrl,
  getRegistrationContext,
  lookupRegistration,
  resubmitGuestPayment,
  uploadPaymentScreenshot,
  type LookupRegistrationResult,
} from '@/services/database-service';
import { useToast } from '@/store/ToastProvider';
import type { PaymentMethod, RegistrationContext } from '@/types';

interface ResubmitState {
  paymentMethod: PaymentMethod;
  transactionId: string;
  screenshot: File | null;
}

export function StatusLookupPage() {
  const [searchParams] = useSearchParams();
  const { notify } = useToast();

  const [code, setCode] = useState(searchParams.get('code') ?? '');
  const [phone, setPhone] = useState(searchParams.get('phone') ?? '');
  const [result, setResult] = useState<LookupRegistrationResult | null>(null);
  const [context, setContext] = useState<RegistrationContext | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resubmit, setResubmit] = useState<ResubmitState | null>(null);
  const [resubmitting, setResubmitting] = useState(false);

  const load = async (lookupCode: string, lookupPhone: string) => {
    const validationError = validateStatusLookup(lookupCode, lookupPhone);
    if (validationError) {
      setError(validationError);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const found = await lookupRegistration(lookupCode, lookupPhone);
      setResult(found);
      setResubmit(null);
      try {
        setContext(await getRegistrationContext(found.tournamentId));
      } catch {
        setContext(null);
      }
    } catch (lookupError) {
      setResult(null);
      setContext(null);
      setError(toFriendlyError(lookupError));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const initialCode = searchParams.get('code');
    const initialPhone = searchParams.get('phone');
    if (initialCode && initialPhone) {
      void load(initialCode, initialPhone);
    }
    // Run only for the initial deep link.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleLookup = async (event: FormEvent) => {
    event.preventDefault();
    await load(code, phone);
  };

  const openOldProof = async () => {
    if (!result?.screenshotPath) return;
    try {
      const url = await getPaymentScreenshotUrl(result.screenshotPath);
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (proofError) {
      notify(toFriendlyError(proofError), 'error');
    }
  };

  const submitResubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!result || !resubmit?.screenshot) return;
    setResubmitting(true);
    try {
      const path = await uploadPaymentScreenshot(resubmit.screenshot, result.tournamentId);
      await resubmitGuestPayment({
        registrationCode: result.registrationCode,
        phone,
        paymentMethod: resubmit.paymentMethod,
        transactionId: resubmit.transactionId,
        screenshotPath: path,
      });
      notify('New payment proof submitted for verification.', 'success');
      setResubmit(null);
      await load(result.registrationCode, phone);
    } catch (resubmitError) {
      notify(toFriendlyError(resubmitError), 'error');
    } finally {
      setResubmitting(false);
    }
  };

  const methods = availablePaymentMethods(context);
  const destination = resubmit?.paymentMethod === 'Bank Transfer'
    ? context?.paymentNumbers['Bank Transfer'] ?? ''
    : resubmit ? context?.paymentNumbers[resubmit.paymentMethod] ?? '' : '';

  return (
    <div className="stack status-page">
      <PageHeader
        eyebrow="Guest status lookup"
        title="Check your registration"
        description="Enter the Registration ID saved after submission and the phone number used on the form. No account or password is required."
      />

      <div className="glass glass-card card-flat">
        <form className="status-lookup-form" onSubmit={handleLookup}>
          <div className="field">
            <label htmlFor="status-code"><ShieldCheck size={14} /> Registration ID</label>
            <input
              id="status-code"
              className="input code-input"
              value={code}
              onChange={(event) => setCode(event.target.value.toUpperCase())}
              placeholder="TRP-YYYYMMDD-XXXXXXXX"
              required
            />
          </div>
          <div className="field">
            <label htmlFor="status-phone"><Phone size={14} /> Phone number</label>
            <input
              id="status-phone"
              className="input"
              type="tel"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              placeholder="01XXXXXXXXX"
              required
            />
          </div>
          <button type="submit" className="btn btn-primary" disabled={loading}>
            {loading ? <span className="spinner" /> : <Search size={16} />}
            {loading ? 'Checking…' : 'Check status'}
          </button>
        </form>
        {error && (
          <div className="notice" style={{ margin: '0 20px 20px' }}>
            <AlertTriangle size={16} /> {error}
          </div>
        )}
      </div>

      {loading && !result && <LoadingBlock rows={4} />}

      {!loading && !result && !error && (
        <EmptyState
          icon={<Search size={26} />}
          title="Nothing to show yet"
          description="Your registration status will appear here after you look it up."
        />
      )}

      {result && (
        <div className="stack" style={{ gap: 16 }}>
          <div className={`glass glass-card confirmation-hero ${result.status === 'confirmed' ? 'confirmed' : ''}`}>
            <div className="confirmation-icon">
              {result.status === 'confirmed' ? <CheckCircle2 size={34} /> : result.paymentStatus === 'failed' ? <XCircle size={34} /> : <Clock3 size={34} />}
            </div>
            <span className="eyebrow">{result.registrationCode}</span>
            <h1 style={{ margin: '10px 0 8px' }}>
              {result.status === 'confirmed'
                ? 'Approved — your slot is confirmed'
                : result.paymentStatus === 'failed'
                  ? 'Payment rejected — resubmit proof'
                  : 'Payment under review'}
            </h1>
            <p className="muted" style={{ maxWidth: 660 }}>
              {result.status === 'confirmed'
                ? `Your entry for ${result.tournamentName} is confirmed. Keep this Registration ID for check-in.`
                : result.paymentStatus === 'failed'
                  ? `The organiser could not verify the last transaction. ${result.areaName} · ${result.organizerName}.`
                  : `Your proof is saved. ${result.organizerName} verifies the transaction before approval.`}
            </p>
            <div className="row wrap center" style={{ gap: 8, justifyContent: 'center', marginTop: 18 }}>
              <RegistrationStatusBadge status={result.status} />
              <PaymentStatusBadge status={result.paymentStatus} />
            </div>
            {result.rejectionReason && (
              <div className="notice" style={{ marginTop: 18, maxWidth: 660, textAlign: 'left' }}>
                <strong>Review note:</strong> {result.rejectionReason}
              </div>
            )}
          </div>

          <div className="grid-2">
            <div className="glass glass-card reg-panel">
              <span className="eyebrow">Registration</span>
              <h2 style={{ margin: '8px 0 16px' }}>{result.teamName}</h2>
              <div className="registration-meta">
                <span><strong>Captain</strong> {result.captainName || result.playerName}</span>
                <span><strong>Phone</strong> {result.phone}</span>
                <span><strong>Squad</strong> {result.teamPlayers.length ? result.teamPlayers.map((player) => player.name).join(', ') : '—'}</span>
                <span><strong>Area</strong> {result.areaName || '—'}</span>
                <span><strong>Tournament</strong> {result.tournamentName || '—'}</span>
                <span><strong>Fee</strong> {formatMoney(result.amount)}</span>
              </div>
              <p className="muted" style={{ fontSize: '0.82rem', marginTop: 14 }}>{result.playerDetails}</p>
            </div>

            <div className="glass glass-card reg-panel">
              <span className="eyebrow"><CreditCard size={14} /> Payment record</span>
              <h2 style={{ margin: '8px 0 16px' }}>Submitted proof</h2>
              <div className="registration-meta">
                <span><strong>Method</strong> {result.paymentMethod}</span>
                <span><strong>Sent to</strong> {result.paymentNumber || '—'}</span>
                <span><strong>Transaction ID</strong> {result.transactionId}</span>
                <span><strong>Submitted</strong> {formatDateTime(result.createdAt)}</span>
                <span><strong>Last review</strong> {result.reviewedAt ? formatDateTime(result.reviewedAt) : 'Pending'}</span>
                <span><strong>Status</strong> {result.statusLabel}</span>
              </div>
              <div className="notice" style={{ marginTop: 16 }}>
                <ShieldCheck size={17} /> Payment status changes only when the assigned organiser verifies the transaction and screenshot.
              </div>
            </div>
          </div>

          {result.paymentStatus === 'failed' && !resubmit && (
            <div className="glass glass-card reg-panel">
              <div className="row-between wrap" style={{ gap: 12 }}>
                <div>
                  <span className="eyebrow">Resubmit payment</span>
                  <h2 style={{ margin: '6px 0' }}>Send a corrected proof</h2>
                  <p className="muted" style={{ fontSize: '0.84rem' }}>Use the same Registration ID and phone number. The previous rejected TrxID stays in the audit record.</p>
                </div>
                <button type="button" className="btn btn-primary" onClick={() => {
                  const nextMethod = methods.includes(result.paymentMethod) ? result.paymentMethod : methods[0];
                  setResubmit({
                    paymentMethod: nextMethod ?? result.paymentMethod,
                    transactionId: '',
                    screenshot: null,
                  });
                }}>
                  <RotateCcw size={16} /> Start resubmission
                </button>
              </div>
            </div>
          )}

          {resubmit && (
            <form className="glass glass-card reg-panel stack" onSubmit={submitResubmit}>
              <span className="eyebrow">Resubmit payment proof</span>
              <div className="payment-methods">
                {methods.map((method) => (
                  <button
                    key={method}
                    type="button"
                    className={`payment-method${resubmit.paymentMethod === method ? ' active' : ''}`}
                    onClick={() => setResubmit({ ...resubmit, paymentMethod: method })}
                  >
                    <CreditCard size={16} /> {method}
                  </button>
                ))}
              </div>
              {destination && (
                <div className="payment-info">
                  <span className="eyebrow">Pay this organiser</span>
                  <strong className="code-chip" style={{ display: 'block', marginTop: 6, whiteSpace: 'pre-line' }}>{destination}</strong>
                </div>
              )}
              <div className="grid-2">
                <div className="field">
                  <label htmlFor="resubmit-trx">New Transaction ID</label>
                  <input
                    id="resubmit-trx"
                    className="input code-input"
                    value={resubmit.transactionId}
                    onChange={(event) => setResubmit({ ...resubmit, transactionId: event.target.value })}
                    minLength={4}
                    required
                  />
                </div>
                <div className="field">
                  <label htmlFor="resubmit-proof"><Camera size={14} /> New screenshot</label>
                  <label className="upload-zone" htmlFor="resubmit-proof">
                    <UploadCloud size={26} />
                    <strong>{resubmit.screenshot?.name ?? 'Upload confirmation screenshot'}</strong>
                  </label>
                  <input
                    id="resubmit-proof"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="visually-hidden"
                    onChange={(event) => setResubmit({ ...resubmit, screenshot: event.target.files?.[0] ?? null })}
                  />
                </div>
              </div>
              <div className="row wrap" style={{ gap: 10 }}>
                <button type="submit" className="btn btn-primary" disabled={resubmitting || methods.length === 0}>
                  {resubmitting ? <span className="spinner" /> : <RotateCcw size={16} />}
                  {resubmitting ? 'Submitting…' : 'Submit for review'}
                </button>
                <button type="button" className="btn btn-ghost" onClick={() => setResubmit(null)}>Cancel</button>
              </div>
            </form>
          )}

          {result.status === 'confirmed' && (
            <div className="confirm-banner">
              <CheckCircle2 size={18} /> Approved by {result.organizerName || 'the organiser'}. Show this Registration ID at check-in.
            </div>
          )}

          {result.screenshotPath && result.status === 'confirmed' && (
            <div className="row">
              <button type="button" className="btn btn-glass btn-sm" onClick={() => void openOldProof()}>
                <ImageIcon size={15} /> View my uploaded proof
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
