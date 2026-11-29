import { useEffect, useState, type FormEvent } from 'react';
import { Monitor, Moon, Palette, Sun } from 'lucide-react';
import { Avatar, GlassCard, PageHeader, SectionTitle } from '@/components/ui/common';
import { toFriendlyError } from '@/lib/errors';
import { updateOwnProfile } from '@/services/auth-service';
import { useAuth } from '@/store/AuthProvider';
import { useTheme, type ThemePreference } from '@/store/ThemeProvider';
import { useToast } from '@/store/ToastProvider';

const themes: { value: ThemePreference; label: string; icon: typeof Sun }[] = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'system', label: 'System', icon: Monitor },
];

export function SettingsPage() {
  const { profile, supabaseUser, refreshProfile } = useAuth();
  const { preference, setPreference } = useTheme();
  const { notify } = useToast();

  const [name, setName] = useState(profile?.displayName ?? '');
  const [photoURL, setPhotoURL] = useState(profile?.photoURL ?? '');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setName(profile?.displayName ?? '');
    setPhotoURL(profile?.photoURL ?? '');
  }, [profile?.displayName, profile?.photoURL]);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!supabaseUser) return;
    setSaving(true);
    try {
      await updateOwnProfile(supabaseUser.id, { displayName: name.trim(), photoURL: photoURL.trim() || null });
      await refreshProfile();
      notify('Profile saved.', 'success');
    } catch (saveError) {
      notify(toFriendlyError(saveError), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="stack">
      <PageHeader eyebrow="Preferences" title="Settings" description="Manage your profile and how Tournament Pro looks on this device." />

      <div className="grid-2">
        <GlassCard>
          <SectionTitle title="Your profile" subtitle="Visible to other members of your workspace." />
          <form className="stack" onSubmit={save}>
            <div className="row" style={{ marginBottom: 8 }}>
              <Avatar name={name} email={supabaseUser?.email ?? undefined} src={photoURL || null} size="lg" />
              <div>
                <strong>{profile?.displayName}</strong>
                <span className="faint" style={{ display: 'block', fontSize: '0.82rem' }}>{supabaseUser?.email}</span>
              </div>
            </div>
            <div className="field">
              <label htmlFor="settings-name">Display name</label>
              <input id="settings-name" className="input" value={name} onChange={(event) => setName(event.target.value)} required />
            </div>
            <div className="field">
              <label htmlFor="settings-photo">Avatar URL</label>
              <input id="settings-photo" className="input" type="url" placeholder="https://…" value={photoURL} onChange={(event) => setPhotoURL(event.target.value)} />
            </div>
            <button type="submit" className="btn btn-primary" disabled={saving} style={{ justifySelf: 'start' }}>
              {saving && <span className="spinner" />} Save profile
            </button>
          </form>
        </GlassCard>

        <GlassCard>
          <SectionTitle title="Appearance" subtitle="Liquid glass adapts to your surroundings." />
          <div className="stack" style={{ gap: 10 }}>
            {themes.map((theme) => {
              const Icon = theme.icon;
              return (
                <button
                  key={theme.value}
                  type="button"
                  className="glass-subtle row"
                  style={{
                    padding: '14px 16px',
                    borderRadius: 16,
                    borderColor: preference === theme.value ? 'var(--brand-500)' : undefined,
                    boxShadow: preference === theme.value ? '0 0 0 2px var(--brand-50)' : undefined,
                  }}
                  onClick={() => setPreference(theme.value)}
                >
                  <Icon size={18} style={{ color: 'var(--brand-500)' }} />
                  <strong style={{ fontSize: '0.88rem' }}>{theme.label}</strong>
                  {preference === theme.value && <span className="badge badge-brand" style={{ marginLeft: 'auto' }}>Active</span>}
                </button>
              );
            })}
          </div>
          <div className="notice" style={{ marginTop: 20 }}>
            <Palette size={17} /> <span>Your choice is stored locally and applied instantly across all pages.</span>
          </div>
        </GlassCard>
      </div>
    </div>
  );
}
