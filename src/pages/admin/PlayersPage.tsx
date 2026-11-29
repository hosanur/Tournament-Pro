import { useState, type FormEvent } from 'react';
import { Crown, Plus, Trash2, UserCheck } from 'lucide-react';
import { PageHeader } from '@/components/ui/common';
import { EmptyState, ErrorState, LoadingBlock } from '@/components/ui/Feedback';
import { ConfirmDialog, Modal } from '@/components/ui/Modal';
import { PermissionGate } from '@/components/auth/RouteGuards';
import { useAllTournaments, usePlayers, useTeams } from '@/hooks/useDomainData';
import { toFriendlyError } from '@/lib/errors';
import { createPlayer, deletePlayer, setTeamCaptain, updatePlayer, type PlayerInput } from '@/services/database-service';
import { useAuth } from '@/store/AuthProvider';
import { useToast } from '@/store/ToastProvider';
import type { Player } from '@/types';

const emptyInput: PlayerInput = {
  tournamentId: '',
  teamId: '',
  displayName: '',
  jerseyNumber: null,
  position: '',
  photoUrl: '',
  status: 'active',
};

export function PlayersPage() {
  const { data: players, loading, error } = usePlayers();
  const { data: teams } = useTeams();
  const { data: tournaments } = useAllTournaments();
  const { profile } = useAuth();
  const { notify } = useToast();

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [input, setInput] = useState<PlayerInput>(emptyInput);
  const [saving, setSaving] = useState(false);
  const [captainBusy, setCaptainBusy] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Player | null>(null);
  const [deleting, setDeleting] = useState(false);

  const formTeams = teams.filter((team) => team.tournamentId === input.tournamentId);
  const teamName = (id: string) => teams.find((team) => team.id === id)?.name ?? '—';
  const tournamentName = (id: string) => tournaments.find((tournament) => tournament.id === id)?.name ?? '—';

  const openCreate = () => {
    const tournamentId = tournaments[0]?.id ?? '';
    const firstTeam = teams.find((team) => team.tournamentId === tournamentId);
    setEditingId(null);
    setInput({ ...emptyInput, tournamentId, teamId: firstTeam?.id ?? '' });
    setFormOpen(true);
  };

  const openEdit = (player: Player) => {
    setEditingId(player.id);
    setInput({
      tournamentId: player.tournamentId,
      teamId: player.teamId,
      displayName: player.displayName,
      jerseyNumber: player.jerseyNumber,
      position: player.position,
      photoUrl: player.photoUrl ?? '',
      status: player.status,
    });
    setFormOpen(true);
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!input.tournamentId || !input.teamId) {
      notify('Create a tournament and team before adding players.', 'error');
      return;
    }
    setSaving(true);
    try {
      if (editingId) {
        await updatePlayer(editingId, input);
        notify('Player updated.', 'success');
      } else {
        await createPlayer(input, profile?.uid ?? 'unknown');
        notify('Player added to the roster.', 'success');
      }
      setFormOpen(false);
    } catch (saveError) {
      notify(toFriendlyError(saveError), 'error');
    } finally {
      setSaving(false);
    }
  };

  const makeCaptain = async (player: Player) => {
    setCaptainBusy(player.id);
    try {
      await setTeamCaptain(player.id);
      notify(`${player.displayName} is now captain of ${teamName(player.teamId)}.`, 'success');
    } catch (captainError) {
      notify(toFriendlyError(captainError), 'error');
    } finally {
      setCaptainBusy(null);
    }
  };

  const remove = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deletePlayer(deleteTarget.id);
      notify('Player removed.', 'success');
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
        title="Players & captains"
        description="Manage rosters and assign one captain per team with an atomic, audited database operation."
        actions={
          <PermissionGate permission="players.manage">
            <button type="button" className="btn btn-primary" onClick={openCreate} disabled={tournaments.length === 0 || teams.length === 0}>
              <Plus size={17} /> Add player
            </button>
          </PermissionGate>
        }
      />

      {(tournaments.length === 0 || teams.length === 0) && (
        <div className="glass glass-subtle" style={{ padding: 14, borderRadius: 16, fontSize: '0.86rem' }}>
          Create a tournament and at least one team before adding players.
        </div>
      )}

      <div className="glass glass-card card-flat">
        {loading ? (
          <LoadingBlock rows={3} />
        ) : error ? (
          <ErrorState message={error} />
        ) : players.length === 0 ? (
          <EmptyState icon={<UserCheck size={26} />} title="No players yet" description="Add players to a team, then assign a captain. Public tournament pages show the roster immediately." />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr><th>Player</th><th>Team</th><th>Tournament</th><th>Jersey</th><th>Position</th><th>Status</th><th aria-label="Actions" /></tr>
              </thead>
              <tbody>
                {players.map((player) => (
                  <tr key={player.id}>
                    <td>
                      <div className="row" style={{ gap: 10 }}>
                        {player.photoUrl ? <img src={player.photoUrl} alt="" style={{ width: 30, height: 30, borderRadius: '50%', objectFit: 'cover' }} /> : <span className="avatar avatar-sm">{player.displayName.slice(0, 2).toUpperCase()}</span>}
                        <div>
                          <span className="row" style={{ gap: 6 }}>
                            <strong style={{ fontSize: '0.88rem' }}>{player.displayName}</strong>
                            {player.isCaptain && <span className="badge badge-warning"><Crown size={11} /> Captain</span>}
                          </span>
                        </div>
                      </div>
                    </td>
                    <td className="muted">{teamName(player.teamId)}</td>
                    <td className="muted">{tournamentName(player.tournamentId)}</td>
                    <td className="muted">{player.jerseyNumber ?? '—'}</td>
                    <td className="muted">{player.position || '—'}</td>
                    <td><span className={`badge ${player.status === 'active' ? 'badge-success' : ''}`}>{player.status}</span></td>
                    <td>
                      <div className="row" style={{ gap: 6, justifyContent: 'flex-end' }}>
                        <PermissionGate permission="players.manage">
                          <button type="button" className="btn btn-glass btn-sm" onClick={() => makeCaptain(player)} disabled={player.isCaptain || captainBusy === player.id}>
                            <Crown size={13} /> {player.isCaptain ? 'Captain' : 'Make captain'}
                          </button>
                          <button type="button" className="btn btn-glass btn-sm" onClick={() => openEdit(player)}>Edit</button>
                          <button type="button" className="btn btn-danger btn-sm btn-icon" aria-label={`Delete ${player.displayName}`} onClick={() => setDeleteTarget(player)}><Trash2 size={15} /></button>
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
        onClose={() => setFormOpen(false)}
        title={editingId ? 'Edit player' : 'Add player'}
        description="Roster changes appear on the public tournament page in realtime."
        footer={
          <>
            <button type="button" className="btn btn-glass" onClick={() => setFormOpen(false)} disabled={saving}>Cancel</button>
            <button type="submit" form="player-form" className="btn btn-primary" disabled={saving}>
              {saving && <span className="spinner" />} {editingId ? 'Save changes' : 'Add player'}
            </button>
          </>
        }
      >
        <form id="player-form" className="stack" onSubmit={save}>
          <div className="grid-2">
            <div className="field">
              <label htmlFor="player-tournament">Tournament</label>
              <select
                id="player-tournament"
                className="select"
                value={input.tournamentId}
                onChange={(event) => {
                  const tournamentId = event.target.value;
                  setInput({ ...input, tournamentId, teamId: teams.find((team) => team.tournamentId === tournamentId)?.id ?? '' });
                }}
                required
              >
                <option value="">Choose a tournament</option>
                {tournaments.map((tournament) => <option key={tournament.id} value={tournament.id}>{tournament.name}</option>)}
              </select>
            </div>
            <div className="field">
              <label htmlFor="player-team">Team</label>
              <select id="player-team" className="select" value={input.teamId} onChange={(event) => setInput({ ...input, teamId: event.target.value })} required>
                <option value="">Choose a team</option>
                {formTeams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}
              </select>
            </div>
          </div>
          <div className="field">
            <label htmlFor="player-name">Display name</label>
            <input id="player-name" className="input" placeholder="Alex Morgan" value={input.displayName} onChange={(event) => setInput({ ...input, displayName: event.target.value })} required />
          </div>
          <div className="grid-2">
            <div className="field">
              <label htmlFor="player-jersey">Jersey number</label>
              <input id="player-jersey" className="input" type="number" min={0} value={input.jerseyNumber ?? ''} onChange={(event) => setInput({ ...input, jerseyNumber: event.target.value === '' ? null : Number(event.target.value) })} />
            </div>
            <div className="field">
              <label htmlFor="player-position">Position</label>
              <input id="player-position" className="input" placeholder="Forward" value={input.position} onChange={(event) => setInput({ ...input, position: event.target.value })} />
            </div>
          </div>
          <div className="grid-2">
            <div className="field">
              <label htmlFor="player-status">Status</label>
              <select id="player-status" className="select" value={input.status} onChange={(event) => setInput({ ...input, status: event.target.value as Player['status'] })}>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="player-photo">Photo URL (optional)</label>
              <input id="player-photo" className="input" placeholder="https://…" value={input.photoUrl} onChange={(event) => setInput({ ...input, photoUrl: event.target.value })} />
            </div>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete this player?"
        message={`“${deleteTarget?.displayName ?? ''}” will be permanently removed from the roster.`}
        confirmLabel="Delete player"
        danger
        busy={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={remove}
      />
    </div>
  );
}
