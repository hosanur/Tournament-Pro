import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { User } from '@supabase/supabase-js';
import { getSupabase } from '@/config/supabase';
import type { Unsubscribe } from '@/services/database-service';
import { toFriendlyError } from '@/lib/errors';
import { hasPermission } from '@/lib/permissions';
import { ensureUserProfile, signOutUser } from '@/services/auth-service';
import { subscribeToUser } from '@/services/database-service';
import type { AppRole, AppUser, Permission } from '@/types';

interface AuthContextValue {
  supabaseUser: User | null;
  profile: AppUser | null;
  loading: boolean;
  error: string | null;
  isAuthenticated: boolean;
  role: AppRole | null;
  can: (permission: Permission) => boolean;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [supabaseUser, setSupabaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<AppUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const supabase = getSupabase();
    let active = true;
    let unsubscribeProfile: Unsubscribe | undefined;

    const handleSession = async (user: User | null) => {
      unsubscribeProfile?.();
      unsubscribeProfile = undefined;
      if (!active) return;

      setSupabaseUser(user);
      setError(null);

      if (!user) {
        setProfile(null);
        setLoading(false);
        return;
      }

      setLoading(true);
      try {
        setProfile(await ensureUserProfile(user));
      } catch (profileError) {
        if (active) setError(toFriendlyError(profileError));
        setLoading(false);
        return;
      }

      if (!active) return;
      unsubscribeProfile = subscribeToUser(
        user.id,
        (nextProfile) => {
          if (!active) return;
          setProfile(nextProfile);
          setLoading(false);
        },
        (profileError) => {
          if (!active) return;
          setError(toFriendlyError(profileError));
          setLoading(false);
        },
      );
    };

    // Defer database work so the auth callback lock is released first.
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      const user = session?.user ?? null;
      queueMicrotask(() => void handleSession(user));
    });

    return () => {
      active = false;
      subscription.unsubscribe();
      unsubscribeProfile?.();
    };
  }, []);

  const refreshProfile = useCallback(async () => {
    // Immediately after signup the auth-state callback may not have populated
    // `supabaseUser` yet, so ask Supabase for the current user instead of
    // silently skipping the refresh.
    const user = supabaseUser ?? (await getSupabase().auth.getUser()).data.user;
    if (!user) return;
    setProfile(await ensureUserProfile(user));
  }, [supabaseUser]);

  const value = useMemo<AuthContextValue>(
    () => ({
      supabaseUser,
      profile,
      loading,
      error,
      isAuthenticated: Boolean(supabaseUser),
      role: profile?.role ?? null,
      can: (permission) => hasPermission(profile, permission),
      signOut: signOutUser,
      refreshProfile,
    }),
    [supabaseUser, profile, loading, error, refreshProfile],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside <AuthProvider>');
  return context;
}
