import { Link } from 'react-router-dom';
import { ArrowRight, CalendarDays, Megaphone, Radio, Trophy } from 'lucide-react';
import { GlassCard, PageHeader, SectionTitle } from '@/components/ui/common';
import { EmptyState, ErrorState, LoadingBlock } from '@/components/ui/Feedback';
import { MatchStatusBadge } from '@/components/domain/RoleBadge';
import { MatchLiveDetails } from '@/components/domain/MatchLiveDetails';
import { TeamLogo } from '@/components/domain/TeamLogo';
import { useAnnouncements, useMatches, usePlayers, usePublicTournaments, useTeams } from '@/hooks/useDomainData';
import { sortAnnouncements } from '@/lib/content';
import { formatDateTime } from '@/lib/format';
import { formatScore } from '@/lib/matches';
import type { Match } from '@/types';

function byRecentUpdate(a: Match, b: Match): number {
  return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
}

export function LiveMatchesPage() {
  const { data: matches, loading, error } = useMatches();
  const { data: tournaments } = usePublicTournaments();
  const { data: announcements } = useAnnouncements();
  const { data: players } = usePlayers();
  const { data: teams } = useTeams();

  const publicTournamentIds = new Set(tournaments.map((tournament) => tournament.id));
  const published = matches
    .filter((match) => publicTournamentIds.has(match.tournamentId) && match.status !== 'cancelled')
    .sort(byRecentUpdate);
  const live = published.filter((match) => match.status === 'live');
  const upcoming = published.filter((match) => match.status === 'scheduled');
  const finals = published.filter((match) => match.status === 'completed');

  const tournamentName = (id: string) => tournaments.find((tournament) => tournament.id === id)?.name ?? 'Tournament';
  const teamFor = (id?: string) => (id ? teams.find((team) => team.id === id) : undefined);
  const siteNotice = sortAnnouncements(announcements).find(
    (announcement) => announcement.published && !announcement.tournamentId,
  );

  const renderTable = (rows: Match[]) => (
    <GlassCard style={{ padding: 0 }}>
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr><th>Match</th><th>Tournament</th><th>Teams</th><th>Score</th><th>Updated</th><th aria-label="Open" /></tr>
          </thead>
          <tbody>
            {rows.map((match) => (
              <tr key={match.id}>
                <td><strong style={{ fontSize: '0.86rem' }}>{match.title || 'Match'}</strong></td>
                <td className="muted">{tournamentName(match.tournamentId)}</td>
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
                <td className="muted" style={{ fontSize: '0.8rem' }}>{formatDateTime(match.updatedAt)}</td>
                <td><Link to={`/tournaments/${match.tournamentId}`} className="link-button row" style={{ fontSize: '0.8rem' }}>Details <ArrowRight size={13} /></Link></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </GlassCard>
  );

  return (
    <div className="stack">
      <PageHeader
        eyebrow="Public scoreboard"
        title="Live matches"
        description="Follow every published match in realtime. No account, no sign-in, just the score."
        actions={
          <span className={`badge ${live.length ? 'badge-success' : 'badge-warning'}`}>
            <Radio size={13} /> {live.length ? `${live.length} live now` : 'Nothing live right now'}
          </span>
        }
      />

      {siteNotice && (
        <GlassCard style={{ padding: 20 }}>
          <SectionTitle
            title={siteNotice.title}
            subtitle={`${siteNotice.body}${siteNotice.pinned ? ' · Pinned' : ''}`}
            action={<span className="badge badge-brand"><Megaphone size={12} /> Notice</span>}
          />
        </GlassCard>
      )}

      {loading ? (
        <GlassCard><LoadingBlock rows={3} /></GlassCard>
      ) : error ? (
        <GlassCard><ErrorState message={error} /></GlassCard>
      ) : (
        <>
          <section className="stack">
            <h2 style={{ margin: 0 }}>Live now</h2>
            {live.length === 0 ? (
              <GlassCard>
                <EmptyState
                  icon={<Radio size={26} />}
                  title="No matches live right now"
                  description="This section updates automatically as soon as an organizer takes a match live."
                />
              </GlassCard>
            ) : (
              <div className="grid-2">
                {live.map((match) => (
                  <GlassCard key={match.id} style={{ padding: 24 }}>
                    <div className="row-between wrap" style={{ marginBottom: 20 }}>
                      <div className="stack" style={{ gap: 4 }}>
                        <span className="eyebrow">{match.title || 'Match'}</span>
                        <Link to={`/tournaments/${match.tournamentId}`} className="link-button" style={{ fontSize: '0.82rem' }}>
                          {tournamentName(match.tournamentId)}
                        </Link>
                      </div>
                      <MatchStatusBadge status={match.status} />
                    </div>
                    <div className="row-between" style={{ gap: 16, alignItems: 'center' }}>
                      <div className="row" style={{ flex: 1, gap: 10 }}>
                        <TeamLogo team={teamFor(match.teamAId)} name={match.teamA} size={46} />
                        <div style={{ minWidth: 0 }}>
                          <strong style={{ display: 'block', fontSize: '1.05rem' }}>{match.teamA || 'Team A'}</strong>
                          <span className="faint" style={{ fontSize: '0.72rem' }}>Team A</span>
                        </div>
                      </div>
                      <div style={{ fontSize: '2.4rem', fontWeight: 800, fontVariantNumeric: 'tabular-nums', minWidth: 120, textAlign: 'center' }}>
                        {formatScore(match)}
                      </div>
                      <div className="row" style={{ flex: 1, gap: 10, justifyContent: 'flex-end' }}>
                        <div style={{ minWidth: 0, textAlign: 'right' }}>
                          <strong style={{ display: 'block', fontSize: '1.05rem' }}>{match.teamB || 'Team B'}</strong>
                          <span className="faint" style={{ fontSize: '0.72rem' }}>Team B</span>
                        </div>
                        <TeamLogo team={teamFor(match.teamBId)} name={match.teamB} size={46} />
                      </div>
                    </div>
                    <div className="divider" style={{ margin: '18px 0 12px' }} />
                    <MatchLiveDetails match={match} players={players} teams={teams} compact />
                    <div className="divider" style={{ margin: '14px 0 10px' }} />
                    <div className="row-between wrap faint" style={{ fontSize: '0.76rem', gap: 10 }}>
                      <span>{match.startedAt ? `Live since ${formatDateTime(match.startedAt)}` : 'Live now'}</span>
                      <span>Updated {formatDateTime(match.updatedAt)}</span>
                    </div>
                  </GlassCard>
                ))}
              </div>
            )}
          </section>

          <section className="stack">
            <h2 className="row" style={{ margin: 0, gap: 10 }}><CalendarDays size={20} /> Upcoming</h2>
            {upcoming.length === 0 ? (
              <GlassCard><EmptyState icon={<CalendarDays size={24} />} title="No upcoming matches" description="Scheduled matches will appear here." /></GlassCard>
            ) : renderTable(upcoming)}
          </section>

          <section className="stack">
            <h2 className="row" style={{ margin: 0, gap: 10 }}><Trophy size={20} /> Recent results</h2>
            {finals.length === 0 ? (
              <GlassCard><EmptyState icon={<Trophy size={24} />} title="No results yet" description="Final scores will appear here once matches are completed." /></GlassCard>
            ) : renderTable(finals)}
          </section>
        </>
      )}
    </div>
  );
}
