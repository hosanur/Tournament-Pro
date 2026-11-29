import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { ImagePlus, Plus, Trash2, UsersRound } from 'lucide-react';
import { PageHeader } from '@/components/ui/common';
import { EmptyState, ErrorState, LoadingBlock } from '@/components/ui/Feedback';
import { ConfirmDialog, Modal } from '@/components/ui/Modal';
import { PermissionGate } from '@/components/auth/RouteGuards';
import { useAllTournaments, usePlayers, useTeams } from '@/hooks/useDomainData';
import { toFriendlyError } from '@/lib/errors';
import {
  createTeam,
  deleteTeam,
  MAX_TEAM_LOGO_BYTES,
  removeTeamLogo,
  TEAM_LOGO_TYPES,
  updateTeam,
  uploadTeamLogo,
  type TeamInput,
} from '@/services/database-service';
import { useAuth } from '@/store/AuthProvider';
import { useToast } from '@/store/ToastProvider';
import type { Team } from '@/types';

const emptyInput: TeamInput = { tournamentId: '', name: '', description: '', logoUrl: '' };

export function TeamsPage() {
  const { data: teams, loading, error } = useTeams();
  const { data: tournaments } = useAllTournaments();
  const { data: players } = usePlayers();
  const { profile } = useAuth();
  const { notify } = useToast();

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [input, setInput] = useState<TeamInput>(emptyInput);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Team | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [selectedLogo, setSelectedLogo] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [originalLogoUrl, setOriginalLogoUrl] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (logoPreview?.startsWith('blob:')) URL.revokeObjectURL(logoPreview);
    };
  }, [logoPreview]);

  const closeForm = () => {
    setFormOpen(false);
    setSelectedLogo(null);
    setLogoPreview(null);
  };

  const openCreate = () => {
    setEditingId(null);
    setInput({ ...emptyInput, tournamentId: tournaments[0]?.id ?? '' });
    setSelectedLogo(null);
    setLogoPreview(null);
    setOriginalLogoUrl(null);
    setFormOpen(true);
  };

  const openEdit = (team: Team) => {
    setEditingId(team.id);
    setInput({
      tournamentId: team.tournamentId,
      name: team.name,
      description: team.description,
      logoUrl: team.logoUrl ?? '',
    });
    setSelectedLogo(null);
    setLogoPreview(null);
    setOriginalLogoUrl(team.logoUrl ?? null);
    setFormOpen(true);
  };

  const handleLogoFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;
    if (!file) return;
    if (!TEAM_LOGO_TYPES.has(file.type)) {
      notify('Choose a PNG, JPG, WEBP or GIF image.', 'error');
      event.target.value = '';
      return;
    }
    if (file.size > MAX_TEAM_LOGO_BYTES) {
      notify('The logo must be 5 MB or smaller.', 'error');
      event.target.value = '';
      return;
    }
    setSelectedLogo(file);
    setLogoPreview(URL.createObjectURL(file));
  };

  const clearLogo = () => {
    setSelectedLogo(null);
    setLogoPreview(null);
    setInput({ ...input, logoUrl: '' });
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!input.tournamentId) {
      notify('Create a tournament before adding teams.', 'error');
      return;
    }
    setSaving(true);
    try {
      const logoUrl = selectedLogo ? await uploadTeamLogo(selectedLogo) : input.logoUrl.trim();
      const payload = { ...input, logoUrl };
      if (editingId) {
        await updateTeam(editingId, payload);
        notify('Team updated and published.', 'success');
      } else {
        await createTeam(payload, profile?.uid ?? 'unknown');
        notify('Team created and published.', 'success');
      }
      if (originalLogoUrl && originalLogoUrl !== logoUrl) {
        void removeTeamLogo(originalLogoUrl).catch(() => undefined);
      }
      closeForm();
    } catch (saveError) {
      notify(toFriendlyError(saveError), 'error');
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteTeam(deleteTarget.id);
      if (deleteTarget.logoUrl) {
        void removeTeamLogo(deleteTarget.logoUrl).catch(() => undefined);
      }
      notify('Team removed.', 'success');
      setDeleteTarget(null);
    } catch (deleteError) {
      notify(toFriendlyError(deleteError), 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="stack">
      <PageHeader
        eyebrow="Competition"
        title="Teams"
        description="Add teams with uploaded logos. Names and logos sync to fixtures, matches and public tournament pages in realtime."
        actions={
          <PermissionGate permission="teams.manage">
            <button type="button" className="btn btn-primary" onClick={openCreate} disabled={tournaments.length === 0}>
              <Plus size={17} /> New team
            </button>
          </PermissionGate>
        }
      />

      {tournaments.length === 0 && (
        <div className="glass glass-subtle" style={{ padding: 14, borderRadius: 16, fontSize: '0.86rem' }}>
          Create a tournament in <strong>Competition → Tournaments</strong> first, then add its teams here.
        </div>
      )}

      <div className="glass glass-card card-flat">
        {loading ? (
          <LoadingBlock rows={3} />
        ) : error ? (
          <ErrorState message={error} />
        ) : teams.length === 0 ? (
          <EmptyState icon={<UsersRound size={26} />} title="No teams yet" description="Add a team with a logo and it will appear on players, matches and public tournament pages." />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr><th>Team</th><th>Tournament</th><th>Players</th><th aria-label="Actions" /></tr>
              </thead>
              <tbody>
                {teams.map((team) => (
                  <tr key={team.id}>
                    <td>
                      <div className="row" style={{ gap: 10 }}>
                        {team.logoUrl ? (
                          <img src={team.logoUrl} alt={`${team.name} logo`} style={{ width: 30, height: 30, borderRadius: '50%', objectFit: 'cover' }} />
                        ) : (
                          <span className="avatar avatar-sm">{team.name.slice(0, 2).toUpperCase()}</span>
                        )}
                        <div>
                          <strong style={{ fontSize: '0.9rem' }}>{team.name}</strong>
                          {team.description && <span className="muted" style={{ display: 'block', fontSize: '0.78rem' }}>{team.description}</span>}
                        </div>
                      </div>
                    </td>
                    <td className="muted">{tournaments.find((item) => item.id === team.tournamentId)?.name ?? '—'}</td>
                    <td className="muted">{players.filter((player) => player.teamId === team.id).length}</td>
                    <td>
                      <div className="row" style={{ gap: 6, justifyContent: 'flex-end' }}>
                        <PermissionGate permission="teams.manage">
                          <button type="button" className="btn btn-glass btn-sm" onClick={() => openEdit(team)}>Edit</button>
                          <button type="button" className="btn btn-danger btn-sm btn-icon" aria-label={`Delete ${team.name}`} onClick={() => setDeleteTarget(team)}><Trash2 size={15} /></button>
                        </PermissionGate>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal
        open={formOpen}
        onClose={closeForm}
        title={editingId ? 'Edit team' : 'New team'}
        description="Saved directly to Supabase with server-side permission checks."
        footer={
          <>
            <button type="button" className="btn btn-glass" onClick={closeForm} disabled={saving}>Cancel</button>
            <button type="submit" form="team-form" className="btn btn-primary" disabled={saving}>
              {saving && <span className="spinner" />}
              {saving ? (selectedLogo ? 'Uploading…' : 'Saving…') : editingId ? 'Save changes' : 'Create team'}
            </button>
          </>
        }
      >
        <form id="team-form" className="stack" onSubmit={save}>
          <div className="field">
            <label htmlFor="team-tournament">Tournament</label>
            <select id="team-tournament" className="select" value={input.tournamentId} onChange={(event) => setInput({ ...input, tournamentId: event.target.value })} required>
              <option value="">Choose a tournament</option>
              {tournaments.map((tournament) => <option key={tournament.id} value={tournament.id}>{tournament.name}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="team-name">Team name</label>
            <input id="team-name" className="input" placeholder="Northside United" value={input.name} onChange={(event) => setInput({ ...input, name: event.target.value })} required />
          </div>
          <div className="field">
            <label htmlFor="team-description">Description</label>
            <textarea id="team-description" className="textarea" value={input.description} onChange={(event) => setInput({ ...input, description: event.target.value })} />
          </div>

          <div className="field">
            <label htmlFor="team-logo-file">Team logo</label>
            <input
              id="team-logo-file"
              className="input"
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              onChange={handleLogoFile}
              disabled={saving}
            />
            <span className="faint" style={{ fontSize: '0.74rem' }}>PNG, JPG, WEBP or GIF · up to 5 MB</span>
          </div>

          {(logoPreview || input.logoUrl) && (
            <div className="glass-subtle row-between" style={{ padding: 12, borderRadius: 16, gap: 12 }}>
              <div className="row" style={{ gap: 12, minWidth: 0 }}>
                <img
                  src={logoPreview ?? input.logoUrl}
                  alt="Team logo preview"
                  style={{ width: 48, height: 48, borderRadius: '50%', objectFit: 'cover', flex: 'none' }}
                />
                <div style={{ minWidth: 0 }}>
                  <strong style={{ fontSize: '0.84rem' }}>{selectedLogo?.name ?? 'Current logo'}</strong>
                  <span className="faint" style={{ display: 'block', fontSize: '0.74rem', overflowWrap: 'anywhere' }}>
                    {selectedLogo ? 'Ready to upload' : 'Using this image'}
                  </span>
                </div>
              </div>
              <button type="button" className="btn btn-glass btn-sm" onClick={clearLogo} disabled={saving}>
                <ImagePlus size={14} /> Remove
              </button>
            </div>
          )}

          <div className="field">
            <label htmlFor="team-logo">Or paste a logo URL</label>
            <input
              id="team-logo"
              className="input"
              placeholder="https://…"
              value={input.logoUrl}
              onChange={(event) => {
                setSelectedLogo(null);
                setLogoPreview(null);
                setInput({ ...input, logoUrl: event.target.value });
              }}
            />
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete this team?"
        message={`“${deleteTarget?.name ?? ''}”, its players and match links will be removed. Its uploaded logo will also be deleted.`}
        confirmLabel="Delete team"
        danger
        busy={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={remove}
      />
    </div>
  );
}
