import { useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Pencil, Plus, Radio, Trash2 } from 'lucide-react';
import { PageHeader } from '@/components/ui/common';
import { EmptyState, ErrorState, LoadingBlock } from '@/components/ui/Feedback';
import { ConfirmDialog, Modal } from '@/components/ui/Modal';
import { PermissionGate } from '@/components/auth/RouteGuards';
import { MatchStatusBadge } from '@/components/domain/RoleBadge';
import { TeamLogo } from '@/components/domain/TeamLogo';
import { useAllTournaments, useFixtures, useMatches, useTeams } from '@/hooks/useDomainData';
import { useMatchClock } from '@/hooks/useMatchClock';
import { toFriendlyError } from '@/lib/errors';
import { formatDateTime } from '@/lib/format';
import { PERIOD_LABELS, formatClock } from '@/lib/match-control';
import { formatScore } from '@/lib/matches';
import { createMatch, deleteMatch, updateMatch, type MatchInput } from '@/services/database-service';
import { useToast } from '@/store/ToastProvider';
import type { Match } from '@/types';

const emptyMatch: MatchInput = { tournamentId: '', title: '', teamA: '', teamB: '' };

export function MatchesPage() {
  const { data: matches, loading, error } = useMatches();
  const { data: tournaments } = useAllTournaments();
  const { data: fixtures } = useFixtures();
  const { data: teams } = useTeams();
  const { notify } = useToast();

  const [filterTournamentId, setFilterTournamentId] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<MatchInput>(emptyMatch);
  const [deleteTarget, setDeleteTarget] = useState<Match | null>(null);
  const [deleting, setDeleting] = useState(false);

  const visibleMatches = useMemo(
    () => (filterTournamentId ? matches.filter((match) => match.tournamentId === filterTournamentId) : matches),
    [matches, filterTournamentId],
  );
  const tournamentFixtures = fixtures.filter((fixture) => fixture.tournamentId === form.tournamentId);
  const tournamentTeams = teams.filter((team) => team.tournamentId === form.tournamentId);
  const teamFor = (id?: string) => (id ? teams.find((team) => team.id === id) : undefined);

  const openCreate = () => {
    setEditingId(null);
    setForm({ ...emptyMatch, tournamentId: tournaments[0]?.id ?? '' });
    setFormOpen(true);
  };

  const openEdit = (match: Match) => {
    setEditingId(match.id);
    setForm({
      tournamentId: match.tournamentId,
      fixtureId: match.fixtureId,
      title: match.title,
      teamA: match.teamA,
      teamB: match.teamB,
      teamAId: match.teamAId,
      teamBId: match.teamBId,
    });
    setFormOpen(true);
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!form.tournamentId) {
      notify('Create a tournament before adding matches.', 'error');
      return;
    }
    setSaving(true);
    try {
      if (editingId) {
        await updateMatch({ id: editingId, ...form });
        notify('Match updated.', 'success');
      } else {
        await createMatch(form);
        notify('Match scheduled. Open its control desk when you are ready.', 'success');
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
      await deleteMatch(deleteTarget.id);
      notify('Match and its event history deleted.', 'success');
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
        title="Live matches"
        description="Create, edit and delete matches, then open one to control the clock, record events and publish scores in realtime."
        actions={
          <>
            <select
              className="select"
              aria-label="Filter by tournament"
              value={filterTournamentId}
              onChange={(event) => setFilterTournamentId(event.target.value)}
              style={{ maxWidth: 220 }}
            >
              <option value="">All tournaments</option>
              {tournaments.map((tournament) => <option key={tournament.id} value={tournament.id}>{tournament.name}</option>)}
            </select>
            <PermissionGate permission="fixtures.manage">
              <button type="button" className="btn btn-primary" onClick={openCreate} disabled={tournaments.length === 0}>
                <Plus size={17} /> New match
              </button>
            </PermissionGate>
          </>
        }
      />

      <div className="glass glass-card card-flat">
        {loading ? (
          <LoadingBlock rows={3} />
        ) : error ? (
          <ErrorState message={error} />
        ) : visibleMatches.length === 0 ? (
          <EmptyState
            icon={<Radio size={26} />}
            title="No matches yet"
            description="Create a match from a tournament, then open its control desk to take it live."
          />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr><th>Match</th><th>Tournament</th><th>Teams</th><th>Score</th><th>Period</th><th>Status</th><th>Updated</th><th aria-label="Actions" /></tr>
              </thead>
              <tbody>
                {visibleMatches.map((match) => (
                  <tr key={match.id}>
                    <td><strong style={{ fontSize: '0.88rem' }}>{match.title || 'Untitled match'}</strong></td>
                    <td className="muted">{tournaments.find((item) => item.id === match.tournamentId)?.name ?? '—'}</td>
                    <td className="muted">
                      <span className="row" style={{ gap: 6 }}>
                        <TeamLogo team={teamFor(match.teamAId)} name={match.teamA} size={20} />
                        {match.teamA || 'Team A'}
                        <span className="faint">vs</span>
                        <TeamLogo team={teamFor(match.teamBId)} name={match.teamB} size={20} />
                        {match.teamB || 'Team B'}
                      </span>
                    </td>
                    <td style={{ fontVariantNumeric: 'tabular-nums' }}>{formatScore(match)}</td>
                    <td className="muted"><MatchClockChip match={match} /></td>
                    <td><MatchStatusBadge status={match.status} /></td>
                    <td className="muted" style={{ fontSize: '0.8rem' }}>{formatDateTime(match.updatedAt)}</td>
                    <td>
                      <div className="row" style={{ gap: 6 }}>
                        <PermissionGate permission="matches.operate">
                          <Link to={`/admin/matches/${match.id}/control`} className="btn btn-glass btn-sm">
                            Control <ArrowRight size={13} />
                          </Link>
                        </PermissionGate>
                        <PermissionGate permission="fixtures.manage">
                          <button type="button" className="btn btn-glass btn-sm" onClick={() => openEdit(match)}>
                            <Pencil size={14} /> Edit
                          </button>
                          <button
                            type="button"
                            className="btn btn-danger btn-sm btn-icon"
                            aria-label={`Delete ${match.title || 'match'}`}
                            onClick={() => setDeleteTarget(match)}
                          >
                            <Trash2 size={15} />
                          </button>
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

      <div className="glass glass-subtle" style={{ padding: 20, borderRadius: 20 }}>
        <h3 style={{ marginBottom: 8 }}>How live control works</h3>
        <p style={{ margin: 0, fontSize: '0.86rem' }}>
          Every clock action and event goes through an audited Supabase RPC. Scores and team statistics are rebuilt from the
          event ledger inside the same transaction, and version checks reject changes made from a stale screen.
        </p>
      </div>

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingId ? 'Edit match' : 'New match'}
        description={editingId
          ? 'Scores and clock state stay locked to the live event ledger.'
          : 'Create a match now; open its control desk when you are ready to go live.'}
        footer={
          <>
            <button type="button" className="btn btn-glass" onClick={() => setFormOpen(false)} disabled={saving}>Cancel</button>
            <button type="submit" form="match-form" className="btn btn-primary" disabled={saving}>
              {saving && <span className="spinner" />} {editingId ? 'Save changes' : 'Create match'}
            </button>
          </>
        }
      >
        <form id="match-form" className="stack" onSubmit={save}>
          <div className="field">
            <label htmlFor="m-tournament">Tournament</label>
            <select
              id="m-tournament"
              className="select"
              value={form.tournamentId}
              onChange={(event) => setForm({
                ...form,
                tournamentId: event.target.value,
                fixtureId: undefined,
                teamA: '',
                teamB: '',
                teamAId: undefined,
                teamBId: undefined,
              })}
              required
            >
              <option value="">Choose a tournament</option>
              {tournaments.map((tournament) => <option key={tournament.id} value={tournament.id}>{tournament.name}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="m-fixture">Fixture (optional)</label>
            <select
              id="m-fixture"
              className="select"
              value={form.fixtureId ?? ''}
              onChange={(event) => {
                const fixture = fixtures.find((item) => item.id === event.target.value);
                setForm({ ...form, fixtureId: fixture?.id, title: fixture?.title ?? form.title });
              }}
            >
              <option value="">No linked fixture</option>
              {tournamentFixtures.map((fixture) => <option key={fixture.id} value={fixture.id}>{fixture.title}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="m-title">Match title</label>
            <input id="m-title" className="input" placeholder="Semi-final 1" value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} required />
          </div>
          <div className="grid-2">
            <div className="field">
              <label htmlFor="m-team-a-select">Team A</label>
              <select
                id="m-team-a-select"
                className="select"
                value={form.teamAId ?? ''}
                onChange={(event) => {
                  const team = tournamentTeams.find((item) => item.id === event.target.value);
                  setForm({ ...form, teamAId: team?.id, teamA: team?.name ?? form.teamA });
                }}
              >
                <option value="">Custom name</option>
                {tournamentTeams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}
              </select>
              <input id="m-team-a" className="input" style={{ marginTop: 8 }} placeholder="Team A" value={form.teamA} onChange={(event) => setForm({ ...form, teamA: event.target.value, teamAId: undefined })} required />
            </div>
            <div className="field">
              <label htmlFor="m-team-b-select">Team B</label>
              <select
                id="m-team-b-select"
                className="select"
                value={form.teamBId ?? ''}
                onChange={(event) => {
                  const team = tournamentTeams.find((item) => item.id === event.target.value);
                  setForm({ ...form, teamBId: team?.id, teamB: team?.name ?? form.teamB });
                }}
              >
                <option value="">Custom name</option>
                {tournamentTeams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}
              </select>
              <input id="m-team-b" className="input" style={{ marginTop: 8 }} placeholder="Team B" value={form.teamB} onChange={(event) => setForm({ ...form, teamB: event.target.value, teamBId: undefined })} required />
            </div>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete this match?"
        message={`“${deleteTarget?.title || 'Untitled match'}” and all of its recorded events, scores and statistics will be permanently removed. The linked fixture is kept.`}
        confirmLabel="Delete match"
        danger
        busy={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void remove()}
      />
    </div>
  );
}

function MatchClockChip({ match }: { match: Match }) {
  const clock = useMatchClock(match);
  return (
    <span className="row" style={{ gap: 6, fontVariantNumeric: 'tabular-nums' }}>
      {PERIOD_LABELS[match.period]} <span className="faint">{formatClock(clock)}</span>
    </span>
  );
}
