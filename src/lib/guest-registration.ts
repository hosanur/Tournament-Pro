import type { PaymentMethod, RegistrationContext } from '@/types';

/** Manual-transfer methods supported by the guest registration RPC. */
export const GUEST_PAYMENT_METHODS: readonly PaymentMethod[] = ['bKash', 'Nagad', 'Rocket', 'Bank Transfer'];

export interface GuestRegistrationValues {
  playerName: string;
  phone: string;
  teamName: string;
  gameId: string;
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

/** Client-side parity with create_guest_registration; the RPC remains authoritative. */
export function validateGuestRegistration(values: GuestRegistrationValues): string | null {
  if (values.playerName.trim().length < 2) return 'Enter the player name.';
  if (!/^[0-9]{8,15}$/.test(phoneDigits(values.phone))) return 'Enter a valid phone number (8–15 digits).';
  if (values.teamName.trim().length < 2) return 'Enter the team name.';
  if (values.gameId.trim().length < 2) return 'Enter a valid Game ID.';
  if (values.playerDetails.trim().length < 3) return 'Add short player details so the organiser can identify you.';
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
