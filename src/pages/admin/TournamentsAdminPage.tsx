import { useMemo, useState, type FormEvent } from 'react';
import {
  Building2,
  CalendarClock,
  CalendarDays,
  Coins,
  MapPin,
  Plus,
  Trash2,
  UserRound,
  UsersRound,
} from 'lucide-react';
import { PageHeader } from '@/components/ui/common';
import { EmptyState, ErrorState, LoadingBlock } from '@/components/ui/Feedback';
import { ConfirmDialog, Modal } from '@/components/ui/Modal';
import { PermissionGate } from '@/components/auth/RouteGuards';
import { TournamentStatusBadge } from '@/components/domain/RoleBadge';
import { toFriendlyError } from '@/lib/errors';
import { formatDate, formatMoney, toDate } from '@/lib/format';
import {
  assignTournamentOrganizer,
  createTournament,
  deleteTournament,
  updateTournament,
  type TournamentInput,
} from '@/services/database-service';
import { useAllTournaments, useAreas, useOrganizers } from '@/hooks/useDomainData';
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
  entryFee: 0,
  maxParticipants: 0,
  teamSize: 11,
  registrationOpen: false,
  registrationDeadline: '',
  areaId: '',
  organizerId: '',
};

function toDateTimeInput(value: Tournament['registrationDeadline']): string {
  const date = toDate(value);
  if (!date) return '';
  const pad = (part: number) => String(part).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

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
    entryFee: tournament.entryFee,
    maxParticipants: tournament.maxParticipants,
    teamSize: tournament.teamSize,
    registrationOpen: tournament.registrationOpen,
    registrationDeadline: toDateTimeInput(tournament.registrationDeadline),
    areaId: tournament.areaId ?? '',
    organizerId: tournament.organizerId ?? '',
  };
}

export function TournamentsAdminPage() {
  const { data: tournaments, loading, error } = useAllTournaments();
  const { data: areas } = useAreas();
  const { data: organizers } = useOrganizers();
  const { profile, can } = useAuth();
  const { notify } = useToast();

  const canAssign = can('organizers.manage');
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [input, setInput] = useState<TournamentInput>(emptyInput);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Tournament | null>(null);
  const [deleting, setDeleting] = useState(false);

  const areaNames = useMemo(() => new Map(areas.map((area) => [area.id, area.name])), [areas]);
  const organizerNames = useMemo(() => new Map(organizers.map((organizer) => [organizer.id, organizer.name])), [organizers]);
  const areaOrganizers = useMemo(
    () => organizers.filter((organizer) => organizer.areaId === input.areaId || organizer.id === input.organizerId),
    [organizers, input.areaId, input.organizerId],
  );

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
      const normalizedStatus = input.registrationOpen ? 'registration' : input.status;
      const { areaId, organizerId, ...base } = { ...input, status: normalizedStatus };
      const dates = {
        startDate: input.startDate || new Date().toISOString().slice(0, 10),
        endDate: input.endDate || input.startDate || new Date().toISOString().slice(0, 10),
      };
      const payload: TournamentInput = canAssign
        ? { ...base, ...dates, areaId, organizerId }
        : { ...base, ...dates };

      if (editingId) {
        const original = tournaments.find((item) => item.id === editingId);
        await updateTournament(editingId, payload);
        if (canAssign && areaId && organizerId && (original?.areaId !== areaId || original?.organizerId !== organizerId)) {
          await assignTournamentOrganizer(editingId, areaId, organizerId);
        }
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
        description="Create events, assign an area and organiser, set fees, and publish them to the public site."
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
                <tr>
                  <th>Tournament</th>
                  <th>Area / organiser</th>
                  <th>Status</th>
                  <th>Entry / slots</th>
                  <th>Dates</th>
                  <th>Visibility</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {tournaments.map((tournament) => (
                  <tr key={tournament.id}>
                    <td>
                      <strong style={{ fontSize: '0.9rem' }}>{tournament.name}</strong>
                      <span className="row faint" style={{ fontSize: '0.76rem', marginTop: 4 }}>
                        <MapPin size={12} /> {tournament.location || 'Venue TBA'}
                      </span>
                    </td>
                    <td>
                      <strong style={{ fontSize: '0.84rem' }}>{tournament.areaId ? areaNames.get(tournament.areaId) ?? 'Area' : '—'}</strong>
                      <span className="faint" style={{ display: 'block', fontSize: '0.74rem', marginTop: 3 }}>
                        {tournament.organizerId ? organizerNames.get(tournament.organizerId) ?? 'Organizer' : 'Organizer not assigned'}
                      </span>
                    </td>
                    <td><TournamentStatusBadge status={tournament.status} /></td>
                    <td>
                      <strong>{formatMoney(tournament.entryFee)}</strong>
                      <span className="faint" style={{ display: 'block', fontSize: '0.74rem', marginTop: 3 }}>
                        {tournament.maxParticipants > 0 ? `${tournament.maxParticipants} slots` : 'Unlimited'} · {tournament.teamSize > 0 ? `${tournament.teamSize} players/team` : 'Up to 30 players/team'} · {tournament.registrationOpen && tournament.status === 'registration' ? 'open' : 'closed'}
                      </span>
                    </td>
                    <td className="muted" style={{ fontSize: '0.82rem' }}>
                      {formatDate(tournament.startDate)}
                      {tournament.registrationDeadline && (
                        <span className="faint" style={{ display: 'block', fontSize: '0.72rem' }}>
                          Deadline {formatDate(tournament.registrationDeadline)}
                        </span>
                      )}
                    </td>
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

          <PermissionGate permission="organizers.manage">
            <div className="divider" />
            <div className="grid-2">
              <div className="field">
                <label htmlFor="t-area"><Building2 size={14} /> Area</label>
                <select
                  id="t-area"
                  className="select"
                  value={input.areaId ?? ''}
                  onChange={(event) => setInput({ ...input, areaId: event.target.value, organizerId: '' })}
                  required
                >
                  <option value="">Select an area…</option>
                  {areas.filter((area) => area.isActive || area.id === input.areaId).map((area) => (
                    <option key={area.id} value={area.id}>{area.name}{area.city ? ` · ${area.city}` : ''}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="t-organizer"><UserRound size={14} /> Organizer</label>
                <select
                  id="t-organizer"
                  className="select"
                  value={input.organizerId ?? ''}
                  onChange={(event) => setInput({ ...input, organizerId: event.target.value })}
                  required
                >
                  <option value="">Select an organizer…</option>
                  {areaOrganizers.map((organizer) => (
                    <option key={organizer.id} value={organizer.id}>{organizer.name}{organizer.phone ? ` · ${organizer.phone}` : ''}</option>
                  ))}
                </select>
                <span className="field-hint">The organiser’s payment numbers are shown to guests for this tournament only.</span>
              </div>
            </div>
          </PermissionGate>

          <div className="divider" />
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
              <select
                id="t-status"
                className="select"
                value={input.status}
                onChange={(event) => {
                  const status = event.target.value as TournamentStatus;
                  setInput({ ...input, status, registrationOpen: status === 'registration' });
                }}
              >
                <option value="draft">Draft</option>
                <option value="registration">Registration</option>
                <option value="ongoing">Ongoing</option>
                <option value="completed">Completed</option>
              </select>
              <span className="field-hint">Choosing Registration opens guest registration; other statuses close it.</span>
            </div>
            <div className="field">
              <label htmlFor="t-visibility">Visibility</label>
              <select id="t-visibility" className="select" value={input.visibility} onChange={(event) => setInput({ ...input, visibility: event.target.value as Visibility })}>
                <option value="public">Public</option>
                <option value="private">Private</option>
              </select>
            </div>
          </div>
          <div className="divider" />
          <div className="grid-2">
            <div className="field">
              <label htmlFor="t-entry-fee"><Coins size={14} /> Entry fee (BDT)</label>
              <input
                id="t-entry-fee"
                className="input"
                type="number"
                min="0"
                step="0.01"
                value={input.entryFee}
                onChange={(event) => setInput({ ...input, entryFee: Number(event.target.value) })}
                required
              />
              <span className="field-hint">Set 0 only for free registration. Payment proof is required when the fee is greater than 0.</span>
            </div>
            <div className="field">
              <label htmlFor="t-max-participants"><UsersRound size={14} /> Maximum participants</label>
              <input
                id="t-max-participants"
                className="input"
                type="number"
                min="0"
                step="1"
                value={input.maxParticipants}
                onChange={(event) => setInput({ ...input, maxParticipants: Number(event.target.value) })}
              />
              <span className="field-hint">0 means unlimited slots.</span>
            </div>
            <div className="field">
              <label htmlFor="t-team-size"><UsersRound size={14} /> Players per team</label>
              <input
                id="t-team-size"
                className="input"
                type="number"
                min="0"
                max="30"
                step="1"
                value={input.teamSize}
                onChange={(event) => setInput({ ...input, teamSize: Number(event.target.value) })}
                required
              />
              <span className="field-hint">0 means no fixed limit (up to 30 players); the guest form starts with no player boxes. The first added player becomes captain.</span>
            </div>
          </div>
          <div className="grid-2">
            <div className="field">
              <label htmlFor="t-deadline"><CalendarClock size={14} /> Registration deadline</label>
              <input
                id="t-deadline"
                className="input"
                type="datetime-local"
                value={input.registrationDeadline}
                onChange={(event) => setInput({ ...input, registrationDeadline: event.target.value })}
              />
              <span className="field-hint">Leave blank for no deadline.</span>
            </div>
            <div className="field">
              <label htmlFor="t-registration-open">Registration status</label>
              <label className="toggle-row" htmlFor="t-registration-open">
                <input
                  id="t-registration-open"
                  type="checkbox"
                  checked={input.registrationOpen}
                  onChange={(event) => {
                    const registrationOpen = event.target.checked;
                    setInput({
                      ...input,
                      registrationOpen,
                      status: registrationOpen ? 'registration' : input.status,
                    });
                  }}
                />
                <span>Accept new registrations</span>
              </label>
              <span className="field-hint">Turning this on also sets the status to Registration. Players can submit only when the event is public, the deadline has not passed, and slots are available.</span>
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
