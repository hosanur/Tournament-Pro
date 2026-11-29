import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Clock3,
  Flag,
  Pause,
  Play,
  Radio,
  RefreshCw,
  Trash2,
  Trophy,
  XCircle,
} from 'lucide-react';
import { MatchStatusBadge } from '@/components/domain/RoleBadge';
import { PageHeader, SectionTitle } from '@/components/ui/common';
import { ConfirmDialog, Modal } from '@/components/ui/Modal';
import { EmptyState, ErrorState, LoadingBlock } from '@/components/ui/Feedback';
import { useToast } from '@/store/ToastProvider';
import { useAuth } from '@/store/AuthProvider';
import {
  useMatch,
  useMatchEvents,
  useMatchStatistics,
  useTournamentPlayers,
  useTournamentTeams,
} from '@/hooks/useDomainData';
import { useMatchClock } from '@/hooks/useMatchClock';
import { toFriendlyError } from '@/lib/errors';
import { formatDateTime } from '@/lib/format';
import {
  CLOCK_ACTION_LABELS,
  EVENT_TYPE_LABELS,
  PERIOD_LABELS,
  canRunClockAction,
  formatClock,
  formatEventMinute,
  requiresRelatedPlayer,
  statisticsFromRows,
  type ClockAction,
} from '@/lib/match-control';
import { formatScore } from '@/lib/matches';
import {
  editMatchEvent,
  operateMatchClock,
  recordMatchEvent,
  recalculateMatch,
  removeMatchEvent,
} from '@/services/database-service';
import type { MatchEvent, MatchEventType } from '@/types';

const EVENT_TYPES = Object.keys(EVENT_TYPE_LABELS) as MatchEventType[];
const CLOCK_ACTIONS = Object.keys(CLOCK_ACTION_LABELS) as ClockAction[];

const clockIcons: Record<ClockAction, ReactNode> = {
  start: <Play size={15} />,
  pause: <Pause size={15} />,
  resume: <Play size={15} />,
  half_time: <Flag size={15} />,
  second_half: <Play size={15} />,
  full_time: <Trophy size={15} />,
  cancel: <XCircle size={15} />,
};

interface EventDraft {
  type: MatchEventType;
  teamId: string;
  playerId: string;
  relatedPlayerId: string;
  minute: string;
  note: string;
}

function emptyDraft(teamId = '', minute = 0): EventDraft {
  return { type: 'goal', teamId, playerId: '', relatedPlayerId: '', minute: String(minute), note: '' };
}

export function MatchControlPage() {
  const { id } = useParams<{ id: string }>();
  const { match, loading, error } = useMatch(id);
  const { data: events, loading: eventsLoading } = useMatchEvents(id);
  const { data: statsRows, loading: statsLoading } = useMatchStatistics(id);
  const { data: teams } = useTournamentTeams(match?.tournamentId);
  const { data: players } = useTournamentPlayers(match?.tournamentId);
  const { profile } = useAuth();
  const { notify } = useToast();

  const clock = useMatchClock(match);
  const [busyAction, setBusyAction] = useState<ClockAction | 'recalculate' | null>(null);
  const [confirmAction, setConfirmAction] = useState<ClockAction | null>(null);
  const [draft, setDraft] = useState<EventDraft>(emptyDraft());
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());
  const [savingEvent, setSavingEvent] = useState(false);
  const [editing, setEditing] = useState<MatchEvent | null>(null);
  const [editDraft, setEditDraft] = useState<EventDraft>(emptyDraft());
  const [deleteTarget, setDeleteTarget] = useState<MatchEvent | null>(null);

  const sides = useMemo(
    () => [match?.teamAId, match?.teamBId].filter((value): value is string => Boolean(value)),
    [match?.teamAId, match?.teamBId],
  );
  const teamName = (teamId: string) =>
    teams.find((team) => team.id === teamId)?.name
      ?? (teamId === match?.teamAId ? match?.teamA : teamId === match?.teamBId ? match?.teamB : 'Team');
  const playerName = (playerId?: string) => players.find((player) => player.id === playerId)?.displayName ?? 'Unknown player';

  useEffect(() => {
    if (match && !draft.teamId) {
      setDraft((current) => ({ ...current, teamId: match.teamAId ?? '' }));
    }
  }, [match?.id, match?.teamAId, draft.teamId]);

  useEffect(() => {
    setDraft((current) => ({ ...current, playerId: '', relatedPlayerId: '' }));
  }, [draft.teamId, draft.type]);

  const canRecord = Boolean(match && match.status === 'live' && ['first_half', 'second_half'].includes(match.period));
  const stats = statisticsFromRows(statsRows);

  const runClock = async (action: ClockAction) => {
    if (!match || busyAction) return;
    setBusyAction(action);
    try {
      const result = await operateMatchClock(match.id, action, match.version);
      notify(`${CLOCK_ACTION_LABELS[action]} applied. Match version ${result.version}.`, 'success');
      setConfirmAction(null);
    } catch (clockError) {
      notify(toFriendlyError(clockError), 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const requestClock = (action: ClockAction) => {
    if (action === 'full_time' || action === 'cancel') setConfirmAction(action);
    else void runClock(action);
  };

  const toPayload = (form: EventDraft) => {
    const minute = Math.max(0, Math.round(Number(form.minute) || 0));
    return {
      type: form.type,
      teamId: form.teamId,
      playerId: form.playerId,
      ...(requiresRelatedPlayer(form.type) ? { relatedPlayerId: form.relatedPlayerId } : {}),
      matchSecond: minute * 60,
      note: form.note.trim(),
    };
  };

  const validateDraft = (form: EventDraft): string | null => {
    if (!form.teamId) return 'Choose the team responsible for this event.';
    if (!form.playerId) return 'Choose the player responsible for this event.';
    if (requiresRelatedPlayer(form.type) && !form.relatedPlayerId) return 'Choose both players for the substitution.';
    if (requiresRelatedPlayer(form.type) && form.playerId === form.relatedPlayerId) return 'A substitution needs two different players.';
    if (!Number.isFinite(Number(form.minute)) || Number(form.minute) < 0) return 'Enter a valid match minute.';
    return null;
  };

  const resetDraft = () => {
    setDraft(emptyDraft(match?.teamAId ?? '', Math.ceil(clock / 60)));
    setIdempotencyKey(crypto.randomUUID());
  };

  const saveEvent = async (event: FormEvent) => {
    event.preventDefault();
    if (!match) return;
    const validation = validateDraft(draft);
    if (validation) {
      notify(validation, 'error');
      return;
    }
    setSavingEvent(true);
    try {
      const result = await recordMatchEvent({
        matchId: match.id,
        ...toPayload(draft),
        idempotencyKey,
        expectedVersion: match.version,
      });
      notify(
        result.replayed
          ? 'This event was already recorded — no duplicate was created.'
          : `${EVENT_TYPE_LABELS[result.event.type]} recorded. Score recalculated.`,
        result.replayed ? 'info' : 'success',
      );
      resetDraft();
    } catch (recordError) {
      notify(toFriendlyError(recordError), 'error');
    } finally {
      setSavingEvent(false);
    }
  };

  const openEditor = (event: MatchEvent) => {
    setEditing(event);
    setEditDraft({
      type: event.type,
      teamId: event.teamId,
      playerId: event.playerId ?? '',
      relatedPlayerId: event.relatedPlayerId ?? '',
      minute: String(Math.ceil(event.matchSecond / 60)),
      note: event.note,
    });
  };

  const saveEdit = async (event: FormEvent) => {
    event.preventDefault();
    if (!match || !editing) return;
    const validation = validateDraft(editDraft);
    if (validation) {
      notify(validation, 'error');
      return;
    }
    setSavingEvent(true);
    try {
      const result = await editMatchEvent({
        eventId: editing.id,
        ...toPayload(editDraft),
        expectedEventVersion: editing.version,
        expectedMatchVersion: match.version,
      });
      notify(`${EVENT_TYPE_LABELS[result.event.type]} updated. Score and statistics recalculated.`, 'success');
      setEditing(null);
    } catch (editError) {
      notify(toFriendlyError(editError), 'error');
    } finally {
      setSavingEvent(false);
    }
  };

  const confirmDelete = async () => {
    if (!match || !deleteTarget || busyAction) return;
    setBusyAction('recalculate');
    try {
      await removeMatchEvent({
        eventId: deleteTarget.id,
        expectedEventVersion: deleteTarget.version,
        expectedMatchVersion: match.version,
        reason: 'Deleted from the live control desk',
      });
      notify('Event deleted. Score and statistics recalculated.', 'success');
      setDeleteTarget(null);
    } catch (deleteError) {
      notify(toFriendlyError(deleteError), 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const recalculate = async () => {
    if (!match || busyAction) return;
    setBusyAction('recalculate');
    try {
      await recalculateMatch(match.id, match.version);
      notify('Recalculated from the event ledger.', 'success');
    } catch (recalcError) {
      notify(toFriendlyError(recalcError), 'error');
    } finally {
      setBusyAction(null);
    }
  };

  if (loading) return <GlassLoading />;
  if (error || !match) {
    return (
      <div className="stack">
        <BackLink />
        <ErrorState message={error ?? 'Match not found.'} />
      </div>
    );
  }

  return (
    <div className="stack">
      <BackLink />
      <PageHeader
        eyebrow="Live match control"
        title={match.title || `${match.teamA} vs ${match.teamB}`}
        description="Clock, events and statistics are stored atomically in Supabase and stream to viewers in realtime."
        actions={
          <>
            <MatchStatusBadge status={match.status} />
            <span className="badge badge-brand"><Clock3 size={12} /> {PERIOD_LABELS[match.period]}</span>
            <span className="badge badge-warning">v{match.version}</span>
          </>
        }
      />

      <div className="glass glass-card" style={{ padding: 24 }}>
        <div className="row-between wrap" style={{ gap: 20 }}>
          <div className="row-between" style={{ gap: 20, flex: 1, minWidth: 320 }}>
            <div style={{ flex: 1 }}>
              <strong style={{ fontSize: '1.1rem' }}>{match.teamA || 'Team A'}</strong>
              <span className="faint" style={{ fontSize: '0.72rem' }}>Team A</span>
            </div>
            <div style={{ fontSize: '2.8rem', fontWeight: 800, fontVariantNumeric: 'tabular-nums', minWidth: 130, textAlign: 'center' }}>
              {formatScore(match)}
            </div>
            <div style={{ flex: 1, textAlign: 'right' }}>
              <strong style={{ fontSize: '1.1rem' }}>{match.teamB || 'Team B'}</strong>
              <span className="faint" style={{ fontSize: '0.72rem' }}>Team B</span>
            </div>
          </div>
          <div className="stack" style={{ gap: 6, alignItems: 'center', minWidth: 150 }}>
            <span className="eyebrow">Match clock</span>
            <strong style={{ fontSize: '2.2rem', fontVariantNumeric: 'tabular-nums', lineHeight: 1 }}>{formatClock(clock)}</strong>
            <span className="faint" style={{ fontSize: '0.72rem' }}>
              {match.clockRunning ? 'Running' : 'Paused'} · updated {formatDateTime(match.updatedAt)}
            </span>
          </div>
        </div>
        <div className="divider" style={{ margin: '20px 0' }} />
        <div className="row-between wrap" style={{ gap: 12 }}>
          <div className="row wrap" style={{ gap: 8 }}>
            {CLOCK_ACTIONS.map((action) => (
              <button
                key={action}
                type="button"
                className={`btn ${action === 'full_time' ? 'btn-primary' : action === 'cancel' ? 'btn-danger' : 'btn-glass'} btn-sm`}
                disabled={!canRunClockAction(match, action) || Boolean(busyAction)}
                onClick={() => requestClock(action)}
              >
                {busyAction === action ? <span className="spinner" /> : clockIcons[action]}
                {CLOCK_ACTION_LABELS[action]}
              </button>
            ))}
          </div>
          <button type="button" className="btn btn-glass btn-sm" onClick={() => void recalculate()} disabled={Boolean(busyAction)}>
            {busyAction === 'recalculate' ? <span className="spinner" /> : <RefreshCw size={14} />} Recalculate
          </button>
        </div>
        <p className="faint" style={{ fontSize: '0.74rem', margin: '12px 0 0' }}>
          Operator: {profile?.uid ?? 'Loading…'} · Every action is version-checked and written to the audit log.
        </p>
      </div>

      <div className="grid-2">
        <section className="glass glass-card" style={{ padding: 22 }}>
          <SectionTitle
            title="Record event"
            subtitle={canRecord ? `Current minute ${Math.ceil(clock / 60)}′ · expected version v${match.version}` : 'Events can only be recorded during a live half.'}
          />
          <form className="stack" onSubmit={saveEvent}>
            <div className="grid-2">
              <div className="field">
                <label htmlFor="event-type">Event type</label>
                <select
                  id="event-type"
                  className="select"
                  value={draft.type}
                  onChange={(event) => setDraft({ ...draft, type: event.target.value as MatchEventType })}
                  disabled={!canRecord}
                >
                  {EVENT_TYPES.map((type) => <option key={type} value={type}>{EVENT_TYPE_LABELS[type]}</option>)}
                </select>
              </div>
              <div className="field">
                <label htmlFor="event-team">Team</label>
                <select
                  id="event-team"
                  className="select"
                  value={draft.teamId}
                  onChange={(event) => setDraft({ ...draft, teamId: event.target.value })}
                  disabled={!canRecord}
                >
                  <option value="">Choose a team</option>
                  {sides.map((teamId) => <option key={teamId} value={teamId}>{teamName(teamId)}</option>)}
                </select>
              </div>
            </div>
            <div className="grid-2">
              <div className="field">
                <label htmlFor="event-player">{requiresRelatedPlayer(draft.type) ? 'Player out' : 'Player'}</label>
                <select
                  id="event-player"
                  className="select"
                  value={draft.playerId}
                  onChange={(event) => setDraft({ ...draft, playerId: event.target.value })}
                  disabled={!canRecord || !draft.teamId}
                >
                  <option value="">Choose a player</option>
                  {players.filter((player) => player.teamId === draft.teamId).map((player) => (
                    <option key={player.id} value={player.id}>
                      {player.displayName}{player.jerseyNumber !== null ? ` #${player.jerseyNumber}` : ''}
                    </option>
                  ))}
                </select>
              </div>
              {requiresRelatedPlayer(draft.type) && (
                <div className="field">
                  <label htmlFor="event-related-player">Player in</label>
                  <select
                    id="event-related-player"
                    className="select"
                    value={draft.relatedPlayerId}
                    onChange={(event) => setDraft({ ...draft, relatedPlayerId: event.target.value })}
                    disabled={!canRecord || !draft.teamId}
                  >
                    <option value="">Choose a player</option>
                    {players.filter((player) => player.teamId === draft.teamId).map((player) => (
                      <option key={player.id} value={player.id}>
                        {player.displayName}{player.jerseyNumber !== null ? ` #${player.jerseyNumber}` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
            <div className="grid-2">
              <div className="field">
                <label htmlFor="event-minute">Minute</label>
                <input
                  id="event-minute"
                  className="input"
                  type="number"
                  min={0}
                  max={200}
                  value={draft.minute}
                  onChange={(event) => setDraft({ ...draft, minute: event.target.value })}
                  disabled={!canRecord}
                />
              </div>
              <div className="field">
                <label htmlFor="event-note">Note (optional)</label>
                <input
                  id="event-note"
                  className="input"
                  placeholder="Assist, foul, substitution reason…"
                  value={draft.note}
                  onChange={(event) => setDraft({ ...draft, note: event.target.value })}
                  disabled={!canRecord}
                />
              </div>
            </div>
            <button type="submit" className="btn btn-primary" disabled={!canRecord || savingEvent || sides.length === 0}>
              {savingEvent && <span className="spinner" />} Record {EVENT_TYPE_LABELS[draft.type].toLowerCase()}
            </button>
          </form>
        </section>

        <section className="glass glass-card" style={{ padding: 22 }}>
          <SectionTitle title="Statistics" subtitle="Derived from the event ledger after every edit and deletion." />
          {statsLoading ? (
            <LoadingBlock rows={2} />
          ) : sides.length === 0 ? (
            <EmptyState icon={<Radio size={24} />} title="Link both teams" description="Statistics appear once this match has two linked teams." />
          ) : (
            <div className="stack" style={{ gap: 10 }}>
              {sides.map((teamId) => (
                <div key={teamId} className="glass-subtle" style={{ padding: 14, borderRadius: 16 }}>
                  <strong style={{ fontSize: '0.88rem' }}>{teamName(teamId)}</strong>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8, marginTop: 10 }}>
                    {([
                      ['Goals for', stats[teamId]?.goalsFor ?? 0],
                      ['Goals against', stats[teamId]?.goalsAgainst ?? 0],
                      ['Penalties', stats[teamId]?.penaltyGoals ?? 0],
                      ['Own goals', stats[teamId]?.ownGoals ?? 0],
                      ['Yellow cards', stats[teamId]?.yellowCards ?? 0],
                      ['Red cards', stats[teamId]?.redCards ?? 0],
                      ['Substitutions', stats[teamId]?.substitutions ?? 0],
                    ] as Array<[string, number]>).map(([label, value]) => (
                      <div key={label} className="row-between" style={{ fontSize: '0.78rem' }}>
                        <span className="muted">{label}</span>
                        <strong style={{ fontVariantNumeric: 'tabular-nums' }}>{value}</strong>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <section className="glass glass-card" style={{ padding: 22 }}>
        <SectionTitle title="Event ledger" subtitle="Edit or delete any event — scores and statistics recalculate in the same database transaction." />
        {eventsLoading ? (
          <LoadingBlock rows={3} />
        ) : events.length === 0 ? (
          <EmptyState icon={<Radio size={24} />} title="No events yet" description="Goals, cards and substitutions will appear here as soon as they are recorded." />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Minute</th><th>Event</th><th>Team</th><th>Player</th><th>Note</th><th>Operator ID</th><th>Version</th><th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {events.map((event) => (
                  <tr key={event.id}>
                    <td style={{ fontVariantNumeric: 'tabular-nums' }}>{formatEventMinute(event.matchSecond)}</td>
                    <td><strong style={{ fontSize: '0.82rem' }}>{EVENT_TYPE_LABELS[event.type]}</strong></td>
                    <td className="muted">{teamName(event.teamId)}</td>
                    <td className="muted">
                      {playerName(event.playerId)}
                      {event.relatedPlayerId && ` → ${playerName(event.relatedPlayerId)}`}
                    </td>
                    <td className="muted">{event.note || '—'}</td>
                    <td className="faint" title={event.operatorId ?? ''} style={{ fontSize: '0.74rem', fontFamily: 'monospace' }}>
                      {event.operatorId ? event.operatorId.slice(0, 8) : '—'}
                    </td>
                    <td className="faint" style={{ fontVariantNumeric: 'tabular-nums' }}>v{event.version}</td>
                    <td>
                      <div className="row" style={{ gap: 6 }}>
                        <button type="button" className="btn btn-glass btn-sm" onClick={() => openEditor(event)} disabled={Boolean(busyAction)}>Edit</button>
                        <button type="button" className="btn btn-danger btn-sm" onClick={() => setDeleteTarget(event)} disabled={Boolean(busyAction)} aria-label={`Delete ${EVENT_TYPE_LABELS[event.type]}`}>
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title="Edit event"
        description="The update, score recalculation and audit entry happen atomically."
        wide
        footer={
          <>
            <button type="button" className="btn btn-glass" onClick={() => setEditing(null)} disabled={savingEvent}>Cancel</button>
            <button type="submit" form="edit-event-form" className="btn btn-primary" disabled={savingEvent}>
              {savingEvent && <span className="spinner" />} Save changes
            </button>
          </>
        }
      >
        {editing && (
          <form id="edit-event-form" className="stack" onSubmit={saveEdit}>
            <div className="grid-2">
              <div className="field">
                <label htmlFor="edit-event-type">Event type</label>
                <select
                  id="edit-event-type"
                  className="select"
                  value={editDraft.type}
                  onChange={(event) => setEditDraft({ ...editDraft, type: event.target.value as MatchEventType })}
                >
                  {EVENT_TYPES.map((type) => <option key={type} value={type}>{EVENT_TYPE_LABELS[type]}</option>)}
                </select>
              </div>
              <div className="field">
                <label htmlFor="edit-event-team">Team</label>
                <select
                  id="edit-event-team"
                  className="select"
                  value={editDraft.teamId}
                  onChange={(event) => setEditDraft({ ...editDraft, teamId: event.target.value })}
                >
                  {sides.map((teamId) => <option key={teamId} value={teamId}>{teamName(teamId)}</option>)}
                </select>
              </div>
            </div>
            <div className="grid-2">
              <div className="field">
                <label htmlFor="edit-event-player">{requiresRelatedPlayer(editDraft.type) ? 'Player out' : 'Player'}</label>
                <select
                  id="edit-event-player"
                  className="select"
                  value={editDraft.playerId}
                  onChange={(event) => setEditDraft({ ...editDraft, playerId: event.target.value })}
                >
                  <option value="">Choose a player</option>
                  {players.filter((player) => player.teamId === editDraft.teamId).map((player) => (
                    <option key={player.id} value={player.id}>{player.displayName}</option>
                  ))}
                </select>
              </div>
              {requiresRelatedPlayer(editDraft.type) && (
                <div className="field">
                  <label htmlFor="edit-event-related-player">Player in</label>
                  <select
                    id="edit-event-related-player"
                    className="select"
                    value={editDraft.relatedPlayerId}
                    onChange={(event) => setEditDraft({ ...editDraft, relatedPlayerId: event.target.value })}
                  >
                    <option value="">Choose a player</option>
                    {players.filter((player) => player.teamId === editDraft.teamId).map((player) => (
                      <option key={player.id} value={player.id}>{player.displayName}</option>
                    ))}
                  </select>
                </div>
              )}
            </div>
            <div className="grid-2">
              <div className="field">
                <label htmlFor="edit-event-minute">Minute</label>
                <input
                  id="edit-event-minute"
                  className="input"
                  type="number"
                  min={0}
                  max={200}
                  value={editDraft.minute}
                  onChange={(event) => setEditDraft({ ...editDraft, minute: event.target.value })}
                />
              </div>
              <div className="field">
                <label htmlFor="edit-event-note">Note</label>
                <input
                  id="edit-event-note"
                  className="input"
                  value={editDraft.note}
                  onChange={(event) => setEditDraft({ ...editDraft, note: event.target.value })}
                />
              </div>
            </div>
            <p className="faint" style={{ fontSize: '0.74rem', margin: 0 }}>
              Expected event version v{editing.version} · expected match version v{match.version}. A stale version is rejected.
            </p>
          </form>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(confirmAction)}
        title={confirmAction === 'full_time' ? 'End this match?' : 'Cancel this match?'}
        message={confirmAction === 'full_time'
          ? `Full-time will stop the clock and publish the final score ${formatScore(match)}. You can still correct events afterwards.`
          : 'The match will be closed and hidden from the live board. This cannot be undone.'}
        confirmLabel={confirmAction === 'full_time' ? 'Full-time' : 'Cancel match'}
        danger={confirmAction === 'cancel'}
        busy={Boolean(busyAction)}
        onCancel={() => setConfirmAction(null)}
        onConfirm={() => confirmAction && void runClock(confirmAction)}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete this event?"
        message="The event is removed and the score and all team statistics are recalculated atomically."
        confirmLabel="Delete event"
        danger
        busy={Boolean(busyAction)}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void confirmDelete()}
      />
    </div>
  );
}

function BackLink() {
  return (
    <Link to="/admin/matches" className="link-button row" style={{ width: 'fit-content' }}>
      <ArrowLeft size={16} /> All matches
    </Link>
  );
}

function GlassLoading() {
  return (
    <div className="glass glass-card"><LoadingBlock rows={3} /></div>
  );
}
