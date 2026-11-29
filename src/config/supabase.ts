import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const REQUIRED_CONFIG_KEYS = ['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY'] as const;

export const isSupabaseConfigured = REQUIRED_CONFIG_KEYS.every(
  (key) => Boolean(import.meta.env[key]) && import.meta.env[key]?.trim() !== '',
);

let client: SupabaseClient | undefined;

if (isSupabaseConfigured) {
  client = createClient(url, anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });
}

/** Returns the live Supabase client. Throws if the app has not been configured. */
export function getSupabase(): SupabaseClient {
  if (!client) {
    throw new Error(
      'Supabase is not configured. Copy .env.example to .env and add your project URL and anon key.',
    );
  }
  return client;
}

export const publicAppUrl =
  import.meta.env.VITE_PUBLIC_APP_URL?.replace(/\/$/, '') ||
  (typeof window === 'undefined' ? '' : window.location.origin);

/** Google sign-in stays hidden until OAuth credentials are configured in Supabase. */
export const isGoogleSignInEnabled = import.meta.env.VITE_ENABLE_GOOGLE_SIGNIN === 'true';
