import { ArrowLeftRight, Clock3, Flag, Radio } from 'lucide-react';
import { LoadingBlock } from '@/components/ui/Feedback';
import { TeamLogo } from '@/components/domain/TeamLogo';
import { useMatchClock } from '@/hooks/useMatchClock';
import { useMatchEvents, useMatchStatistics } from '@/hooks/useDomainData';
import {
  EVENT_TYPE_LABELS,
  PERIOD_LABELS,
  formatClock,
  formatEventMinute,
  statisticsFromRows,
} from '@/lib/match-control';
import type { Match, Player, Team } from '@/types';

interface MatchLiveDetailsProps {
  match: Match;
  players?: readonly Player[];
  teams?: readonly Team[];
  showOperator?: boolean;
  compact?: boolean;
}

const statLabels: Array<[keyof ReturnType<typeof statisticsFromRows>[string], string]> = [
  ['goalsFor', 'Goals for'],
  ['goalsAgainst', 'Goals against'],
  ['penaltyGoals', 'Penalties'],
  ['ownGoals', 'Own goals'],
  ['yellowCards', 'Yellow cards'],
  ['redCards', 'Red cards'],
  ['substitutions', 'Substitutions'],
];

export function MatchLiveDetails({
  match,
  players = [],
  teams = [],
  showOperator = false,
  compact = false,
}: MatchLiveDetailsProps) {
  const { data: events, loading: eventsLoading } = useMatchEvents(match.id);
  const { data: statsRows, loading: statsLoading } = useMatchStatistics(match.id);
  const clock = useMatchClock(match);
  const stats = statisticsFromRows(statsRows);

  const playerName = (id?: string) => players.find((player) => player.id === id)?.displayName ?? 'Unknown player';
  const teamName = (id: string) =>
    teams.find((team) => team.id === id)?.name
      ?? (id === match.teamAId ? match.teamA : id === match.teamBId ? match.teamB : 'Team');
  const teamFor = (id?: string) => (id ? teams.find((team) => team.id === id) : undefined);

  const renderStats = () => {
    if (statsLoading) return <LoadingBlock rows={2} />;
    const sides = [match.teamAId, match.teamBId].filter((id): id is string => Boolean(id));
    if (sides.length === 0) return <span className="faint" style={{ fontSize: '0.8rem' }}>Link both teams to see statistics.</span>;
    return (
      <div className="grid-2">
        {sides.map((teamId) => (
          <div key={teamId} className="glass-subtle" style={{ padding: 14, borderRadius: 16 }}>
            <div className="row" style={{ gap: 8, marginBottom: 10 }}>
              <TeamLogo team={teamFor(teamId)} name={teamName(teamId)} size={26} />
              <strong style={{ fontSize: '0.88rem' }}>{teamName(teamId)}</strong>
            </div>
            <div className="stack" style={{ gap: 6 }}>
              {statLabels.map(([key, label]) => (
                <div key={key} className="row-between" style={{ fontSize: '0.78rem' }}>
                  <span className="muted">{label}</span>
                  <strong style={{ fontVariantNumeric: 'tabular-nums' }}>{stats[teamId]?.[key] ?? 0}</strong>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    );
  };

  const renderEvents = () => {
    if (eventsLoading) return <LoadingBlock rows={2} />;
    if (events.length === 0) {
      return <span className="faint" style={{ fontSize: '0.8rem' }}>No events recorded yet.</span>;
    }
    return (
      <div className="stack" style={{ gap: 8 }}>
        {events.map((event) => (
          <div key={event.id} className="glass-subtle row-between wrap" style={{ padding: '10px 12px', borderRadius: 14, gap: 8 }}>
            <span className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
              <span className="badge badge-brand" style={{ fontVariantNumeric: 'tabular-nums' }}>{formatEventMinute(event.matchSecond)}</span>
              <strong style={{ fontSize: '0.82rem' }}>{EVENT_TYPE_LABELS[event.type]}</strong>
              <span className="muted" style={{ fontSize: '0.8rem' }}>{playerName(event.playerId)}</span>
              {event.type === 'substitution' && (
                <span className="row muted" style={{ gap: 4, fontSize: '0.78rem' }}>
                  <ArrowLeftRight size={12} /> {playerName(event.relatedPlayerId)}
                </span>
              )}
              <span className="row faint" style={{ gap: 5, fontSize: '0.74rem' }}>
                <TeamLogo team={teamFor(event.teamId)} name={teamName(event.teamId)} size={18} />
                {teamName(event.teamId)}
              </span>
              {event.note && <span className="faint" style={{ fontSize: '0.74rem' }}>· {event.note}</span>}
            </span>
            <span className="faint" style={{ fontSize: '0.7rem', fontVariantNumeric: 'tabular-nums' }}>
              {showOperator ? `Operator ${event.operatorId ? event.operatorId.slice(0, 8) : '—'}` : ''}
            </span>
          </div>
        ))}
      </div>
    );
  };

  return (
    <div className="stack" style={{ gap: compact ? 12 : 18 }}>
      <div className="row-between wrap" style={{ gap: 10 }}>
        <span className="badge badge-brand row" style={{ gap: 6 }}>
          {match.status === 'live' ? <Radio size={12} /> : <Flag size={12} />}
          {PERIOD_LABELS[match.period]}
        </span>
        <span className="row muted" style={{ gap: 6, fontVariantNumeric: 'tabular-nums', fontSize: '0.84rem' }}>
          <Clock3 size={14} /> {formatClock(clock)}
        </span>
      </div>
      {renderStats()}
      <div className="stack" style={{ gap: 8 }}>
        <strong style={{ fontSize: '0.86rem' }}>Match events</strong>
        {renderEvents()}
      </div>
    </div>
  );
}
