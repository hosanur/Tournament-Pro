import type { PaymentMethod, RegistrationContext, TeamPlayer } from '@/types';

/** Manual-transfer methods supported by the guest registration RPC. */
export const GUEST_PAYMENT_METHODS: readonly PaymentMethod[] = ['bKash', 'Nagad', 'Rocket', 'Bank Transfer'];

export interface GuestRegistrationValues {
  phone: string;
  teamName: string;
  playerNames: string[];
  playerDetails: string;
  paymentMethod: PaymentMethod;
  transactionId: string;
  screenshot: File | null;
}

export function phoneDigits(value: string): string {
  return value.replace(/\D/g, '');
}

export function availablePaymentMethods(context: RegistrationContext | null): PaymentMethod[] {
  if (!context) return [];
  return GUEST_PAYMENT_METHODS.filter((method) => Boolean(context.paymentNumbers[method]?.trim()));
}

/** The first entered player is always the captain. */
export function buildTeamPlayers(playerNames: string[]): TeamPlayer[] {
  return playerNames
    .map((name) => name.trim().replace(/\s+/g, ' '))
    .filter(Boolean)
    .map((name, index) => ({ name, isCaptain: index === 0 }));
}

/** Client-side parity with create_guest_registration; the RPC remains authoritative. */
export function validateGuestRegistration(values: GuestRegistrationValues, teamSize = 11): string | null {
  const players = buildTeamPlayers(values.playerNames);
  const firstBoxName = (values.playerNames[0] ?? '').trim().replace(/\s+/g, ' ');
  if (firstBoxName.length < 2) return 'Enter the captain name in the first player box.';
  if (players.some((player) => player.name.length < 2)) return 'Enter a full name in every player box you fill.';
  if (players.length > teamSize) return `A team can have at most ${teamSize} players.`;
  if (!/^[0-9]{8,15}$/.test(phoneDigits(values.phone))) return 'Enter a valid phone number (8–15 digits).';
  if (values.teamName.trim().length < 2) return 'Enter the team name.';
  if (values.playerDetails.trim().length < 3) return 'Add short squad details so the organiser can identify you.';
  if (!GUEST_PAYMENT_METHODS.includes(values.paymentMethod)) return 'Choose a supported payment method.';
  if (values.transactionId.trim().length < 4) return 'Enter the Transaction ID from your payment confirmation.';
  if (!values.screenshot) return 'Upload the payment screenshot.';
  return null;
}

export function validateStatusLookup(code: string, phone: string): string | null {
  if (code.trim().length < 6) return 'Enter your Registration ID.';
  if (!/^[0-9]{8,15}$/.test(phoneDigits(phone))) return 'Enter the phone number used at registration.';
  return null;
}
