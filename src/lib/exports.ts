import type { PaymentRecord, Registration, RevenueReport, Tournament } from '@/types';
import { formatDateTime, formatMoney } from './format';

function squadNames(registration: Registration): string {
  if (registration.teamPlayers.length > 0) {
    return registration.teamPlayers.map((player) => (player.isCaptain ? `${player.name} (C)` : player.name)).join(', ');
  }
  return registration.teamMembers;
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function downloadFile(filename: string, contents: string, mime: string) {
  const blob = new Blob([contents], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

/** Generates a self-contained receipt from server-owned registration data. */
export function downloadReceipt(registration: Registration, tournament?: Tournament | null): void {
  const rows: [string, string][] = [
    ['Registration ID', registration.registrationCode],
    ['Tournament', tournament?.name ?? registration.tournamentId],
    ['Team / player', registration.teamName],
    ['Captain', registration.captainName],
    ['Phone', registration.phone],
    ['Email', registration.email],
    ['Squad', squadNames(registration) || '—'],
    ['Payment method', registration.paymentMethod],
    ['Payment number', registration.paymentNumber || '—'],
    ['Transaction ID', registration.transactionId],
    ['Amount', formatMoney(registration.amount)],
    ['Payment status', registration.paymentStatus],
    ['Registration status', registration.status],
    ['Submitted', formatDateTime(registration.createdAt)],
    ['Verified', registration.paymentVerifiedAt ? formatDateTime(registration.paymentVerifiedAt) : '—'],
  ];

  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8" /><title>Receipt ${escapeHtml(registration.registrationCode)}</title>
<style>
  body { font-family: Inter, Arial, sans-serif; color: #111827; background: #f3f4f6; padding: 32px; }
  .paper { max-width: 720px; margin: auto; background: #fff; border-radius: 18px; padding: 36px; box-shadow: 0 18px 50px rgba(15,23,42,.12); }
  .top { display:flex; justify-content:space-between; align-items:start; border-bottom: 2px solid #6d28d9; padding-bottom:18px; }
  h1 { margin:0; font-size: 26px; } h2 { margin: 0 0 6px; font-size: 13px; letter-spacing:.12em; text-transform:uppercase; color:#6d28d9; }
  .code { font-family: monospace; font-size: 14px; color:#4b5563; }
  table { width:100%; border-collapse: collapse; margin-top: 22px; }
  td { padding: 10px 8px; border-bottom: 1px solid #e5e7eb; font-size: 14px; vertical-align: top; }
  td:first-child { width: 38%; color:#6b7280; font-weight:600; }
  .amount { margin-top:24px; padding:18px; border-radius:14px; background:#f5f3ff; font-size:20px; font-weight:700; }
  .foot { margin-top:28px; font-size:12px; color:#6b7280; text-align:center; }
</style></head><body><div class="paper">
  <div class="top"><div><h2>Tournament Pro</h2><h1>Payment receipt</h1></div><div class="code">${escapeHtml(registration.registrationCode)}</div></div>
  <table>${rows.map(([label, value]) => `<tr><td>${escapeHtml(label)}</td><td>${escapeHtml(value)}</td></tr>`).join('')}</table>
  <div class="amount">Total paid: ${escapeHtml(formatMoney(registration.amount))}</div>
  <div class="foot">Generated from the tournament registration record. Verification is completed by an authorised administrator.</div>
</div></body></html>`;

  downloadFile(`receipt-${registration.registrationCode}.html`, html, 'text/html;charset=utf-8');
}

function csvCell(value: unknown): string {
  const text = String(value ?? '').replace(/\r?\n/g, ' ');
  return `"${text.replace(/"/g, '""')}"`;
}

export function downloadRegistrationsCsv(
  registrations: Registration[],
  tournaments: Tournament[] = [],
): void {
  const tournamentNames = new Map(tournaments.map((tournament) => [tournament.id, tournament.name]));
  const headers = [
    'Registration ID', 'Tournament', 'Team / Player', 'Captain', 'Phone', 'Email',
    'Squad', 'Payment method', 'Payment number', 'Transaction ID',
    'Amount (BDT)', 'Payment status', 'Registration status', 'Submitted', 'Verified',
  ];
  const lines = registrations.map((registration) =>
    [
      registration.registrationCode,
      tournamentNames.get(registration.tournamentId) ?? registration.tournamentId,
      registration.teamName,
      registration.captainName,
      registration.phone,
      registration.email,
      squadNames(registration),
      registration.paymentMethod,
      registration.paymentNumber,
      registration.transactionId,
      registration.amount,
      registration.paymentStatus,
      registration.status,
      formatDateTime(registration.createdAt),
      registration.paymentVerifiedAt ? formatDateTime(registration.paymentVerifiedAt) : '',
    ]
      .map(csvCell)
      .join(','),
  );
  const csv = [headers.map(csvCell).join(','), ...lines].join('\r\n');
  downloadFile(`registrations-${new Date().toISOString().slice(0, 10)}.csv`, `\uFEFF${csv}`, 'text/csv;charset=utf-8');
}

/** One row per payment attempt, including rejected proofs kept in the ledger. */
export function downloadPaymentRecordsCsv(
  records: PaymentRecord[],
  registrations: Registration[] = [],
  tournaments: Tournament[] = [],
): void {
  const registrationNames = new Map(
    registrations.map((registration) => [registration.id, registration.registrationCode]),
  );
  const tournamentNames = new Map(tournaments.map((tournament) => [tournament.id, tournament.name]));
  const headers = [
    'Attempt', 'Registration ID', 'Tournament', 'Method', 'Sent to', 'Transaction ID',
    'Amount (BDT)', 'Status', 'Review note', 'Submitted', 'Reviewed',
  ];
  const lines = records.map((record) =>
    [
      record.attempt,
      registrationNames.get(record.registrationId) ?? record.registrationId,
      tournamentNames.get(record.tournamentId) ?? record.tournamentId,
      record.paymentMethod,
      record.paymentNumber,
      record.transactionId,
      record.amount,
      record.status,
      record.reviewNote ?? '',
      formatDateTime(record.createdAt),
      record.reviewedAt ? formatDateTime(record.reviewedAt) : '',
    ]
      .map(csvCell)
      .join(','),
  );
  const csv = [headers.map(csvCell).join(','), ...lines].join('\r\n');
  downloadFile(`payment-attempts-${new Date().toISOString().slice(0, 10)}.csv`, `\uFEFF${csv}`, 'text/csv;charset=utf-8');
}

export function downloadRevenueCsv(report: RevenueReport): void {
  const headers = ['Scope', 'ID', 'Name', 'Approved payments', 'Revenue (BDT)'];
  const lines = [
    ...report.byArea.map((row) => ['Area', row.areaId ?? '', row.areaName, row.payments, row.revenue]),
    ...report.byTournament.map((row) => [
      'Tournament',
      row.tournamentId,
      row.tournamentName,
      row.payments,
      row.revenue,
    ]),
  ].map((row) => row.map(csvCell).join(','));
  const csv = [headers.map(csvCell).join(','), ...lines].join('\r\n');
  downloadFile(`revenue-${new Date().toISOString().slice(0, 10)}.csv`, `\uFEFF${csv}`, 'text/csv;charset=utf-8');
}
