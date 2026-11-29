import { useState, type FormEvent } from 'react';
import { CalendarDays, MapPin, Plus, Trash2 } from 'lucide-react';
import { PageHeader } from '@/components/ui/common';
import { EmptyState, ErrorState, LoadingBlock } from '@/components/ui/Feedback';
import { ConfirmDialog, Modal } from '@/components/ui/Modal';
import { PermissionGate } from '@/components/auth/RouteGuards';
import { TournamentStatusBadge } from '@/components/domain/RoleBadge';
import { toFriendlyError } from '@/lib/errors';
import { formatDate, toDate } from '@/lib/format';
import {
  createTournament,
  deleteTournament,
  updateTournament,
  type TournamentInput,
} from '@/services/database-service';
import { useAllTournaments } from '@/hooks/useDomainData';
import { useAuth } from '@/store/AuthProvider';
import { useToast } from '@/store/ToastProvider';
import type { Tournament, TournamentStatus, Visibility } from '@/types';

const emptyInput: TournamentInput = {
  name: '',
  description: '',
  location: '',
  format: 'Knockout',
  startDate: '',
  endDate: '',
  status: 'draft',
  visibility: 'public',
};

function toInput(tournament: Tournament): TournamentInput {
  return {
    name: tournament.name,
    description: tournament.description,
    location: tournament.location,
    format: tournament.format,
    startDate: toDate(tournament.startDate)?.toISOString().slice(0, 10) ?? '',
    endDate: toDate(tournament.endDate)?.toISOString().slice(0, 10) ?? '',
    status: tournament.status,
    visibility: tournament.visibility,
  };
}

export function TournamentsAdminPage() {
  const { data: tournaments, loading, error } = useAllTournaments();
  const { profile } = useAuth();
  const { notify } = useToast();

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [input, setInput] = useState<TournamentInput>(emptyInput);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Tournament | null>(null);
  const [deleting, setDeleting] = useState(false);

  const openCreate = () => {
    setEditingId(null);
    setInput(emptyInput);
    setFormOpen(true);
  };

  const openEdit = (tournament: Tournament) => {
    setEditingId(tournament.id);
    setInput(toInput(tournament));
    setFormOpen(true);
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try {
      const payload: TournamentInput = {
        ...input,
        startDate: input.startDate || new Date().toISOString().slice(0, 10),
        endDate: input.endDate || input.startDate || new Date().toISOString().slice(0, 10),
      };
      if (editingId) {
        await updateTournament(editingId, payload);
        notify('Tournament updated.', 'success');
      } else {
        await createTournament(payload, profile?.uid ?? 'unknown');
        notify('Tournament created.', 'success');
      }
      setFormOpen(false);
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
      await deleteTournament(deleteTarget.id);
      notify('Tournament deleted.', 'success');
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
        title="Tournaments"
        description="Create events, set visibility and publish them to the public site."
        actions={
          <PermissionGate permission="tournaments.create">
            <button type="button" className="btn btn-primary" onClick={openCreate}><Plus size={17} /> New tournament</button>
          </PermissionGate>
        }
      />

      <div className="glass glass-card card-flat">
        {loading ? (
          <LoadingBlock rows={4} />
        ) : error ? (
          <ErrorState message={error} />
        ) : tournaments.length === 0 ? (
          <EmptyState icon={<CalendarDays size={26} />} title="No tournaments yet" description="Create the first event and it will appear across the platform." />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr><th>Tournament</th><th>Status</th><th>Dates</th><th>Visibility</th><th aria-label="Actions" /></tr>
              </thead>
              <tbody>
                {tournaments.map((tournament) => (
                  <tr key={tournament.id}>
                    <td>
                      <strong style={{ fontSize: '0.9rem' }}>{tournament.name}</strong>
                      <span className="row faint" style={{ fontSize: '0.76rem', marginTop: 4 }}><MapPin size={12} /> {tournament.location || 'Venue TBA'}</span>
                    </td>
                    <td><TournamentStatusBadge status={tournament.status} /></td>
                    <td className="muted" style={{ fontSize: '0.82rem' }}>{formatDate(tournament.startDate)}</td>
                    <td><span className={`badge ${tournament.visibility === 'public' ? 'badge-success' : ''}`}>{tournament.visibility}</span></td>
                    <td>
                      <div className="row" style={{ gap: 6, justifyContent: 'flex-end' }}>
                        <PermissionGate permission="tournaments.update">
                          <button type="button" className="btn btn-glass btn-sm" onClick={() => openEdit(tournament)}>Edit</button>
                        </PermissionGate>
                        <PermissionGate permission="tournaments.delete">
                          <button type="button" className="btn btn-danger btn-sm btn-icon" aria-label={`Delete ${tournament.name}`} onClick={() => setDeleteTarget(tournament)}><Trash2 size={15} /></button>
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
        title={editingId ? 'Edit tournament' : 'New tournament'}
        description="Saved directly to Postgres with server-side permission checks."
        footer={
          <>
            <button type="button" className="btn btn-glass" onClick={() => setFormOpen(false)} disabled={saving}>Cancel</button>
            <button type="submit" form="tournament-form" className="btn btn-primary" disabled={saving}>
              {saving && <span className="spinner" />} {editingId ? 'Save changes' : 'Create tournament'}
            </button>
          </>
        }
      >
        <form id="tournament-form" className="stack" onSubmit={save}>
          <div className="field">
            <label htmlFor="t-name">Name</label>
            <input id="t-name" className="input" value={input.name} onChange={(event) => setInput({ ...input, name: event.target.value })} required />
          </div>
          <div className="field">
            <label htmlFor="t-description">Description</label>
            <textarea id="t-description" className="textarea" value={input.description} onChange={(event) => setInput({ ...input, description: event.target.value })} />
          </div>
          <div className="grid-2">
            <div className="field">
              <label htmlFor="t-location">Venue</label>
              <input id="t-location" className="input" value={input.location} onChange={(event) => setInput({ ...input, location: event.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="t-format">Format</label>
              <input id="t-format" className="input" value={input.format} onChange={(event) => setInput({ ...input, format: event.target.value })} />
            </div>
          </div>
          <div className="grid-2">
            <div className="field">
              <label htmlFor="t-start">Start date</label>
              <input id="t-start" className="input" type="date" value={input.startDate} onChange={(event) => setInput({ ...input, startDate: event.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="t-end">End date</label>
              <input id="t-end" className="input" type="date" value={input.endDate} onChange={(event) => setInput({ ...input, endDate: event.target.value })} />
            </div>
          </div>
          <div className="grid-2">
            <div className="field">
              <label htmlFor="t-status">Status</label>
              <select id="t-status" className="select" value={input.status} onChange={(event) => setInput({ ...input, status: event.target.value as TournamentStatus })}>
                <option value="draft">Draft</option>
                <option value="registration">Registration</option>
                <option value="ongoing">Ongoing</option>
                <option value="completed">Completed</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="t-visibility">Visibility</label>
              <select id="t-visibility" className="select" value={input.visibility} onChange={(event) => setInput({ ...input, visibility: event.target.value as Visibility })}>
                <option value="public">Public</option>
                <option value="private">Private</option>
              </select>
            </div>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete tournament?"
        message={`“${deleteTarget?.name ?? ''}” will be permanently removed. This cannot be undone.`}
        confirmLabel="Delete tournament"
        danger
        busy={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={remove}
      />
    </div>
  );
}
