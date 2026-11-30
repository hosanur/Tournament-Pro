import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, CalendarDays, Clock3, Crown, MapPin, Megaphone, Radio, Trophy, UsersRound } from 'lucide-react';
import { GlassCard, SectionTitle } from '@/components/ui/common';
import { EmptyState, ErrorState, LoadingBlock } from '@/components/ui/Feedback';
import { FixtureStatusBadge, MatchStatusBadge, TournamentStatusBadge } from '@/components/domain/RoleBadge';
import { TournamentRegistrationInfo } from '@/components/domain/TournamentRegistrationInfo';
import { MatchLiveDetails } from '@/components/domain/MatchLiveDetails';
import { PlayerPhoto } from '@/components/domain/PlayerPhoto';
import { TeamLogo } from '@/components/domain/TeamLogo';
import {
  useAnnouncements,
  useTournament,
  useTournamentFixtures,
  useTournamentMatches,
  useTournamentPlayers,
  useTournamentTeams,
} from '@/hooks/useDomainData';
import { sortAnnouncements } from '@/lib/content';
import { formatDate, formatDateTime } from '@/lib/format';
import { formatScore } from '@/lib/matches';
import type { Match } from '@/types';

const statusRank: Record<Match['status'], number> = { live: 0, scheduled: 1, completed: 2, cancelled: 3 };

export function TournamentDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { tournament, loading, error } = useTournament(id);
  const { data: matches, loading: matchesLoading } = useTournamentMatches(id);
  const { data: fixtures, loading: fixturesLoading } = useTournamentFixtures(id);
  const { data: teams, loading: teamsLoading } = useTournamentTeams(id);
  const { data: players, loading: playersLoading } = useTournamentPlayers(id);
  const { data: announcements, loading: announcementsLoading } = useAnnouncements();

  if (loading) return <GlassCard><LoadingBlock rows={2} /></GlassCard>;
  if (error || !tournament) {
    return (
      <GlassCard>
        <ErrorState message={error ?? 'This tournament does not exist or is not public.'} />
        <div className="center"><Link to="/tournaments" className="btn btn-glass">Back to tournaments</Link></div>
      </GlassCard>
    );
  }

  const orderedMatches = [...matches].sort((a, b) => statusRank[a.status] - statusRank[b.status]);
  const teamFor = (teamId?: string) => (teamId ? teams.find((team) => team.id === teamId) : undefined);
  const visibleAnnouncements = sortAnnouncements(
    announcements.filter(
      (announcement) => announcement.published && (!announcement.tournamentId || announcement.tournamentId === id),
    ),
  );

  const renderAnnouncements = () => {
    if (announcementsLoading) return <GlassCard><LoadingBlock rows={2} /></GlassCard>;
    if (visibleAnnouncements.length === 0) {
      return (
        <GlassCard>
          <EmptyState
            icon={<Megaphone size={26} />}
            title="No announcements yet"
            description="Tournament news will appear here as soon as it is published."
          />
        </GlassCard>
      );
    }
    return (
      <div className="grid-2">
        {visibleAnnouncements.map((announcement) => (
          <GlassCard key={announcement.id} style={{ padding: 20 }}>
            <div className="row-between wrap" style={{ marginBottom: 8 }}>
              <strong>{announcement.title}</strong>
              {announcement.pinned && <span className="badge badge-brand">Pinned</span>}
            </div>
            <p style={{ fontSize: '0.88rem', marginBottom: 12 }}>{announcement.body}</p>
            <span className="faint" style={{ fontSize: '0.72rem' }}>{formatDateTime(announcement.createdAt)}</span>
          </GlassCard>
        ))}
      </div>
    );
  };

  const renderTeams = () => {
    if (teamsLoading || playersLoading) return <GlassCard><LoadingBlock rows={2} /></GlassCard>;
    if (teams.length === 0) {
      return (
        <GlassCard>
          <EmptyState
            icon={<UsersRound size={26} />}
            title="Teams will be announced"
            description="The organizing team has not published any team rosters for this tournament yet."
          />
        </GlassCard>
      );
    }
    return (
      <div className="grid-2">
        {teams.map((team) => {
          const roster = players.filter((player) => player.teamId === team.id);
          const captain = roster.find((player) => player.isCaptain);
          return (
            <GlassCard key={team.id} style={{ padding: 20 }}>
              <div className="row-between wrap" style={{ marginBottom: 12 }}>
                <div className="row" style={{ gap: 10 }}>
                  <TeamLogo team={team} size={34} />
                  <div>
                    <strong>{team.name}</strong>
                    {captain && <span className="row faint" style={{ fontSize: '0.74rem', gap: 4 }}><Crown size={12} /> Captain: {captain.displayName}</span>}
                  </div>
                </div>
                <span className="badge badge-brand">{roster.length} player{roster.length === 1 ? '' : 's'}</span>
              </div>
              {team.description && <p style={{ fontSize: '0.84rem', marginBottom: 12 }}>{team.description}</p>}
              {roster.length === 0 ? (
                <span className="faint" style={{ fontSize: '0.8rem' }}>Roster to be announced.</span>
              ) : (
                <div className="stack" style={{ gap: 8 }}>
                  {roster.map((player) => (
                    <div key={player.id} className="glass-subtle row-between" style={{ padding: '10px 12px', borderRadius: 14 }}>
                      <span className="row" style={{ gap: 8 }}>
                        <PlayerPhoto player={player} size={28} />
                        <strong style={{ fontSize: '0.84rem' }}>{player.displayName}</strong>
                        {player.isCaptain && <span className="badge badge-warning"><Crown size={11} /> Captain</span>}
                      </span>
                      <span className="faint" style={{ fontSize: '0.76rem' }}>
                        {player.jerseyNumber !== null ? `#${player.jerseyNumber}` : ''} {player.position}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </GlassCard>
          );
        })}
      </div>
    );
  };

  return (
    <div className="stack">
      <Link to="/tournaments" className="link-button row" style={{ width: 'fit-content' }}><ArrowLeft size={16} /> All tournaments</Link>

      <GlassCard>
        <div className="row-between wrap" style={{ marginBottom: 18 }}>
          <span className="eyebrow"><Trophy size={14} /> {tournament.format || 'Tournament'}</span>
          <TournamentStatusBadge status={tournament.status} />
        </div>
        <h1 style={{ fontSize: 'clamp(2rem, 4vw, 3.4rem)', marginBottom: 14 }}>{tournament.name}</h1>
        <p style={{ fontSize: '1.05rem', maxWidth: 720 }}>{tournament.description || 'Details will be announced by the organizing team.'}</p>
        <div className="grid-2" style={{ marginTop: 28 }}>
          <div className="glass-subtle" style={{ padding: 18, borderRadius: 18 }}>
            <span className="row muted" style={{ fontSize: '0.84rem', gap: 8 }}><CalendarDays size={16} /> Dates</span>
            <strong style={{ display: 'block', marginTop: 8 }}>
              {formatDate(tournament.startDate)} — {formatDate(tournament.endDate)}
            </strong>
          </div>
          <div className="glass-subtle" style={{ padding: 18, borderRadius: 18 }}>
            <span className="row muted" style={{ fontSize: '0.84rem', gap: 8 }}><MapPin size={16} /> Venue</span>
            <strong style={{ display: 'block', marginTop: 8 }}>{tournament.location || 'To be announced'}</strong>
          </div>
        </div>
      </GlassCard>

      <GlassCard className="tournament-register-strip">
        <div>
          <span className="eyebrow">Join this event</span>
          <h2 style={{ margin: '8px 0 4px', fontSize: '1.5rem' }}>Entry fee & available slots</h2>
          <p style={{ fontSize: '0.86rem', margin: 0 }}>
            Send the fee to an official payment number, upload your transaction screenshot, then wait for admin verification.
          </p>
        </div>
        <TournamentRegistrationInfo tournament={tournament} />
      </GlassCard>

      <section className="stack">
        <SectionTitle title="Announcements" subtitle="Published by the organizing team." />
        {renderAnnouncements()}
      </section>

      <section className="stack">
        <SectionTitle title="Teams & rosters" subtitle="Captains are marked for you." />
        {renderTeams()}
      </section>

      <section className="stack">
        <SectionTitle title="Live match board" subtitle="Scores update automatically — no account needed." />
        {matchesLoading ? (
          <GlassCard><LoadingBlock rows={2} /></GlassCard>
        ) : orderedMatches.length === 0 ? (
          <GlassCard>
            <EmptyState
              icon={<Radio size={26} />}
              title="No matches published yet"
              description="Matches will appear here as soon as the organizing team creates them."
            />
          </GlassCard>
        ) : (
          <div className="grid-2">
            {orderedMatches.map((match) => (
              <GlassCard key={match.id} style={{ padding: 22 }}>
                <div className="row-between wrap" style={{ marginBottom: 18 }}>
                  <span className="eyebrow">{match.title || 'Match'}</span>
                  <MatchStatusBadge status={match.status} />
                </div>
                <div className="row-between" style={{ gap: 16, alignItems: 'center' }}>
                  <div className="row" style={{ flex: 1, gap: 10 }}>
                    <TeamLogo team={teamFor(match.teamAId)} name={match.teamA} size={42} />
                    <div style={{ minWidth: 0 }}>
                      <strong style={{ display: 'block' }}>{match.teamA || 'Team A'}</strong>
                      <span className="faint" style={{ fontSize: '0.72rem' }}>Team A</span>
                    </div>
                  </div>
                  <div style={{ fontSize: '2.1rem', fontWeight: 800, fontVariantNumeric: 'tabular-nums', minWidth: 112, textAlign: 'center' }}>
                    {formatScore(match)}
                  </div>
                  <div className="row" style={{ flex: 1, gap: 10, justifyContent: 'flex-end' }}>
                    <div style={{ minWidth: 0, textAlign: 'right' }}>
                      <strong style={{ display: 'block' }}>{match.teamB || 'Team B'}</strong>
                      <span className="faint" style={{ fontSize: '0.72rem' }}>Team B</span>
                    </div>
                    <TeamLogo team={teamFor(match.teamBId)} name={match.teamB} size={42} />
                  </div>
                </div>
                <div className="divider" style={{ margin: '16px 0 12px' }} />
                {match.status === 'live' && <MatchLiveDetails match={match} players={players} teams={teams} compact />}
                <div className="divider" style={{ margin: '14px 0 10px' }} />
                <div className="row-between wrap faint" style={{ fontSize: '0.76rem', gap: 10 }}>
                  <span>
                    {match.status === 'live' && match.startedAt
                      ? `Live since ${formatDateTime(match.startedAt)}`
                      : match.status === 'completed' && match.completedAt
                        ? `Final at ${formatDateTime(match.completedAt)}`
                        : match.status === 'scheduled'
                          ? 'Waiting to start'
                          : 'Match closed'}
                  </span>
                  <span>Updated {formatDateTime(match.updatedAt)}</span>
                </div>
              </GlassCard>
            ))}
          </div>
        )}
      </section>

      <section className="stack">
        <SectionTitle title="Fixture schedule" subtitle="Published by the organizing team." />
        {fixturesLoading ? (
          <GlassCard><LoadingBlock rows={2} /></GlassCard>
        ) : fixtures.length === 0 ? (
          <GlassCard>
            <EmptyState
              icon={<Clock3 size={26} />}
              title="No fixtures published yet"
              description="The schedule will appear here once fixtures are added."
            />
          </GlassCard>
        ) : (
          <GlassCard style={{ padding: 0 }}>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr><th>Fixture</th><th>Matchup</th><th>Stage</th><th>Scheduled</th><th>Venue</th><th>Status</th></tr>
                </thead>
                <tbody>
                  {fixtures.map((fixture) => (
                    <tr key={fixture.id}>
                      <td><strong style={{ fontSize: '0.86rem' }}>{fixture.title}</strong></td>
                      <td className="muted">
                        {fixture.teamAId && fixture.teamBId ? (
                          <span className="row" style={{ gap: 6 }}>
                            <TeamLogo team={teamFor(fixture.teamAId)} size={20} />
                            {teamFor(fixture.teamAId)?.name ?? 'TBD'}
                            <span className="faint">vs</span>
                            <TeamLogo team={teamFor(fixture.teamBId)} size={20} />
                            {teamFor(fixture.teamBId)?.name ?? 'TBD'}
                          </span>
                        ) : '—'}
                      </td>
                      <td className="muted">
                        {fixture.groupLabel ? `Group ${fixture.groupLabel}` : fixture.stage || '—'}
                        {fixture.roundNumber ? <span style={{ display: 'block', fontSize: '0.72rem' }}>Round {fixture.roundNumber}</span> : null}
                      </td>
                      <td className="muted">{formatDateTime(fixture.scheduledAt)}</td>
                      <td className="muted">{fixture.venue || 'TBA'}</td>
                      <td><FixtureStatusBadge status={fixture.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </GlassCard>
        )}
      </section>
    </div>
  );
}
