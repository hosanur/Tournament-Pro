const AUTH_MESSAGES: Record<string, string> = {
  'invalid-login-credentials': 'That email or password is incorrect.',
  'email-not-confirmed': 'Please confirm your email address before signing in.',
  'user-not-found': 'We could not find an account with that email.',
  'weak-password': 'Use a password with at least 6 characters.',
  'email-address-invalid': 'Enter a valid email address.',
  'email-exists': 'An account already exists with that email.',
  'user-already-registered': 'An account already exists with that email.',
  'too-many-requests': 'Too many attempts. Please wait a moment and try again.',
  'over-request-quota': 'Too many attempts. Please wait a moment and try again.',
  'network-error': 'Network error. Check your connection and try again.',
};

const MESSAGE_FRAGMENTS: Record<string, string> = {
  'invalid login credentials': 'That email or password is incorrect.',
  'email not confirmed': 'Please confirm your email address before signing in.',
  'user already registered': 'An account already exists with that email.',
  'password should be at least': 'Use a password with at least 6 characters.',
  'unable to validate email': 'Enter a valid email address.',
  'too many requests': 'Too many attempts. Please wait a moment and try again.',
  'failed to fetch': 'Network error. Check your connection and try again.',
  'signup is disabled': 'New registrations are currently disabled.',
  'provider is not enabled': 'This sign-in method is not enabled in Supabase Authentication.',
  'match changed while you were editing': 'The match changed in another session. Refresh and try again.',
  'event changed while you were editing': 'That event changed in another session. Refresh and try again.',
  'identical event already exists': 'That exact event is already recorded for this match.',
  'event time cannot be ahead': 'Event time cannot be ahead of the match clock.',
  'scores are derived from recorded events': 'Scores are derived from recorded events. Use the live control desk.',
};

interface ErrorLike {
  code?: unknown;
  message?: unknown;
}

export function toFriendlyError(error: unknown): string {
  const candidate = (error ?? {}) as ErrorLike;
  const code = typeof candidate.code === 'string' ? candidate.code.toLowerCase() : '';
  const message = typeof candidate.message === 'string' ? candidate.message : '';

  if (code && AUTH_MESSAGES[code]) return AUTH_MESSAGES[code];

  const lower = message.toLowerCase();
  for (const [fragment, friendly] of Object.entries(MESSAGE_FRAGMENTS)) {
    if (lower.includes(fragment)) return friendly;
  }

  return message || 'Something went wrong. Please try again.';
}
