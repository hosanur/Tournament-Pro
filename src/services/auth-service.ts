import type { User } from '@supabase/supabase-js';
import { getSupabase, publicAppUrl } from '@/config/supabase';
import { toFriendlyError } from '@/lib/errors';
import type { AppUser } from '@/types';
import { mapUser } from './mappers';

/**
 * Ensures a profile for the signed-in user. Public signups become active
 * `player` accounts; invited staff stay pending until the approver acts.
 */
export async function ensureUserProfile(user: User): Promise<AppUser> {
  const supabase = getSupabase();
  const { data, error } = await supabase.rpc('ensure_user_profile');
  if (error) throw new Error(toFriendlyError(error));
  if (data) return mapUser(data as Record<string, unknown>);

  // Fallback for a profile that is still being created by a database trigger.
  const { data: profile, error: profileError } = await supabase
    .from('users')
    .select('*')
    .eq('uid', user.id)
    .maybeSingle();
  if (profileError) throw new Error(toFriendlyError(profileError));
  if (!profile) throw new Error('Your account profile could not be created. Sign out and try again.');
  return mapUser(profile as Record<string, unknown>);
}

export async function signIn(email: string, password: string): Promise<void> {
  const supabase = getSupabase();
  const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
  if (error) throw new Error(toFriendlyError(error));
}

export async function signInWithGoogle(): Promise<void> {
  const supabase = getSupabase();
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: publicAppUrl || window.location.origin, queryParams: { prompt: 'select_account' } },
  });
  if (error) throw new Error(toFriendlyError(error));
}

export async function signUp(
  name: string,
  email: string,
  password: string,
): Promise<{ user: User | null; hasSession: boolean }> {
  const supabase = getSupabase();
  const { data, error } = await supabase.auth.signUp({
    email: email.trim(),
    password,
    options: { data: { display_name: name.trim() } },
  });
  if (error) throw new Error(toFriendlyError(error));
  return { user: data.user, hasSession: Boolean(data.session) };
}

export async function requestPasswordReset(email: string): Promise<void> {
  const supabase = getSupabase();
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
    redirectTo: publicAppUrl || window.location.origin,
  });
  if (error) throw new Error(toFriendlyError(error));
}

export async function signOutUser(): Promise<void> {
  const supabase = getSupabase();
  const { error } = await supabase.auth.signOut();
  if (error) throw new Error(toFriendlyError(error));
}

export async function updateOwnProfile(
  _uid: string,
  patch: { displayName?: string; photoURL?: string | null },
): Promise<void> {
  const supabase = getSupabase();
  const { error } = await supabase.rpc('update_own_profile', {
    p_display_name: patch.displayName ?? null,
    p_photo_url: patch.photoURL ?? null,
  });
  if (error) throw new Error(toFriendlyError(error));
}
