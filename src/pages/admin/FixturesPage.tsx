import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { CalendarRange, Clock3, MapPin, Pencil, Plus, Shuffle, Trash2 } from 'lucide-react';
import { PageHeader } from '@/components/ui/common';
import { EmptyState, ErrorState, LoadingBlock } from '@/components/ui/Feedback';
import { ConfirmDialog, Modal } from '@/components/ui/Modal';
import { PermissionGate } from '@/components/auth/RouteGuards';
import { FixtureStatusBadge } from '@/components/domain/RoleBadge';
import { useAllTournaments, useFixtures, useTeams } from '@/hooks/useDomainData';
import { toFriendlyError } from '@/lib/errors';
import { formatDateTime } from '@/lib/format';
import { createFixture, deleteFixture, updateFixture } from '@/services/database-service';
import { useToast } from '@/store/ToastProvider';
import type { Fixture } from '@/types';

interface FixtureForm {
  tournamentId: string;
  title: string;
  stage: string;
  scheduledAt: string;
  venue: string;
}

function localDateTimeNow(): string {
  const date = new Date();
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
}

function toLocalInput(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return localDateTimeNow();
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

export function FixturesPage() {
  const { data: fixtures, loading, error } = useFixtures();
  const { data: tournaments } = useAllTournaments();
  const { data: teams } = useTeams();
  const { notify } = useToast();
  const [formOpen, setFormOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState<Fixture | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Fixture | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [form, setForm] = useState<FixtureForm>({
    tournamentId: '',
    title: '',
    stage: '',
    scheduledAt: localDateTimeNow(),
    venue: '',
  });

  const openCreate = () => {
    setForm({ tournamentId: tournaments[0]?.id ?? '', title: '', stage: '', scheduledAt: localDateTimeNow(), venue: '' });
    setFormOpen(true);
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!form.tournamentId) {
      notify('Create a tournament before scheduling fixtures.', 'error');
      return;
    }
    setSaving(true);
    try {
      await createFixture(form);
      notify('Fixture scheduled.', 'success');
      setFormOpen(false);
    } catch (saveError) {
      notify(toFriendlyError(saveError), 'error');
    } finally {
      setSaving(false);
    }
  };

  const openEditor = (fixture: Fixture) => {
    setEditing(fixture);
    setForm({
      tournamentId: fixture.tournamentId,
      title: fixture.title,
      stage: fixture.stage,
      scheduledAt: toLocalInput(String(fixture.scheduledAt)),
      venue: fixture.venue,
    });
  };

  const saveEdit = async (event: FormEvent) => {
    event.preventDefault();
    if (!editing) return;
    setSaving(true);
    try {
      await updateFixture({
        id: editing.id,
        title: form.title,
        stage: form.stage,
        scheduledAt: form.scheduledAt,
        venue: form.venue,
      });
      notify('Fixture updated and validated.', 'success');
      setEditing(null);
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
      await deleteFixture(deleteTarget.id);
      notify('Fixture deleted.', 'success');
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
        title="Fixtures"
        description="Create, edit and delete fixtures with server-side conflict checks; publish them to the tournament page in realtime."
        actions={
          <div className="row" style={{ gap: 8 }}>
            <Link to="/admin/fixture-builder" className="btn btn-glass"><Shuffle size={16} /> Fixture builder</Link>
            <PermissionGate permission="fixtures.manage">
              <button type="button" className="btn btn-primary" onClick={openCreate} disabled={tournaments.length === 0}>
                <Plus size={17} /> New fixture
              </button>
            </PermissionGate>
          </div>
        }
      />

      {tournaments.length === 0 && (
        <div className="glass glass-subtle" style={{ padding: 14, borderRadius: 16, fontSize: '0.86rem' }}>
          Create a tournament in <strong>Competition → Tournaments</strong> first, then schedule its fixtures here.
        </div>
      )}

      <div className="glass glass-card card-flat">
        {loading ? (
          <LoadingBlock rows={3} />
        ) : error ? (
          <ErrorState message={error} />
        ) : fixtures.length === 0 ? (
          <EmptyState
            icon={<CalendarRange size={26} />}
            title="No fixtures scheduled"
            description="Use the fixture builder for a full draw, or create a single fixture manually."
          />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Fixture</th><th>Tournament</th><th>Stage / matchup</th><th>Scheduled</th><th>Venue</th><th>Status</th><th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {fixtures.map((fixture) => (
                  <tr key={fixture.id}>
                    <td><strong style={{ fontSize: '0.88rem' }}>{fixture.title}</strong></td>
                    <td className="muted">{tournaments.find((item) => item.id === fixture.tournamentId)?.name ?? '—'}</td>
                    <td className="muted">
                      {fixture.groupLabel ? `Group ${fixture.groupLabel}` : fixture.stage || '—'}
                      {fixture.teamAId && fixture.teamBId && (
                        <span style={{ display: 'block', fontSize: '0.76rem' }}>
                          {teams.find((team) => team.id === fixture.teamAId)?.name ?? 'TBD'} vs{' '}
                          {teams.find((team) => team.id === fixture.teamBId)?.name ?? 'TBD'}
                        </span>
                      )}
                    </td>
                    <td className="muted"><span className="row"><Clock3 size={13} /> {formatDateTime(fixture.scheduledAt)}</span></td>
                    <td className="muted"><span className="row"><MapPin size={13} /> {fixture.venue || 'TBA'}</span></td>
                    <td><FixtureStatusBadge status={fixture.status} /></td>
                    <td>
                      <PermissionGate permission="fixtures.manage">
                        <div className="row" style={{ gap: 6 }}>
                          <button type="button" className="btn btn-glass btn-sm" onClick={() => openEditor(fixture)}>
                            <Pencil size={14} /> Edit
                          </button>
                          <button
                            type="button"
                            className="btn btn-danger btn-sm btn-icon"
                            aria-label={`Delete ${fixture.title}`}
                            onClick={() => setDeleteTarget(fixture)}
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </PermissionGate>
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
        title="New fixture"
        description="Saved directly to Postgres with server-side permission checks."
        footer={
          <>
            <button type="button" className="btn btn-glass" onClick={() => setFormOpen(false)} disabled={saving}>Cancel</button>
            <button type="submit" form="fixture-form" className="btn btn-primary" disabled={saving}>
              {saving && <span className="spinner" />} Schedule fixture
            </button>
          </>
        }
      >
        <form id="fixture-form" className="stack" onSubmit={save}>
          <div className="field">
            <label htmlFor="f-tournament">Tournament</label>
            <select id="f-tournament" className="select" value={form.tournamentId} onChange={(event) => setForm({ ...form, tournamentId: event.target.value })} required>
              <option value="">Choose a tournament</option>
              {tournaments.map((tournament) => <option key={tournament.id} value={tournament.id}>{tournament.name}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="f-title">Fixture title</label>
            <input id="f-title" className="input" placeholder="Semi-final 1" value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} required />
          </div>
          <div className="grid-2">
            <div className="field">
              <label htmlFor="f-stage">Stage</label>
              <input id="f-stage" className="input" placeholder="Semi-final" value={form.stage} onChange={(event) => setForm({ ...form, stage: event.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="f-venue">Venue</label>
              <input id="f-venue" className="input" placeholder="Court A" value={form.venue} onChange={(event) => setForm({ ...form, venue: event.target.value })} />
            </div>
          </div>
          <div className="field">
            <label htmlFor="f-time">Scheduled at</label>
            <input id="f-time" className="input" type="datetime-local" value={form.scheduledAt} onChange={(event) => setForm({ ...form, scheduledAt: event.target.value })} required />
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title="Edit fixture"
        description="The database rejects any time that overlaps another fixture for the same team."
        footer={
          <>
            <button type="button" className="btn btn-glass" onClick={() => setEditing(null)} disabled={saving}>Cancel</button>
            <button type="submit" form="edit-fixture-form" className="btn btn-primary" disabled={saving}>
              {saving && <span className="spinner" />} Validate & save
            </button>
          </>
        }
      >
        <form id="edit-fixture-form" className="stack" onSubmit={saveEdit}>
          <div className="field">
            <label htmlFor="e-title">Fixture title</label>
            <input id="e-title" className="input" value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} required />
          </div>
          <div className="field">
            <label htmlFor="e-stage">Stage</label>
            <input id="e-stage" className="input" value={form.stage} onChange={(event) => setForm({ ...form, stage: event.target.value })} />
          </div>
          <div className="field">
            <label htmlFor="e-time">Date and time</label>
            <input
              id="e-time"
              className="input"
              type="datetime-local"
              value={form.scheduledAt}
              onChange={(event) => setForm({ ...form, scheduledAt: event.target.value })}
              required
            />
          </div>
          <div className="field">
            <label htmlFor="e-venue">Venue</label>
            <input id="e-venue" className="input" value={form.venue} onChange={(event) => setForm({ ...form, venue: event.target.value })} />
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete this fixture?"
        message={`“${deleteTarget?.title ?? ''}” will be removed. Linked matches keep their history and scores; only the fixture link is cleared.`}
        confirmLabel="Delete fixture"
        danger
        busy={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void remove()}
      />
    </div>
  );
}
