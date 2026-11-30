import { Link } from 'react-router-dom';
import { ArrowRight, CalendarDays, Megaphone, Radio, ShieldCheck, Sparkles, Trophy, UsersRound } from 'lucide-react';
import { EmptyState, LoadingBlock } from '@/components/ui/Feedback';
import { MatchStatusBadge, TournamentStatusBadge } from '@/components/domain/RoleBadge';
import { TournamentRegistrationInfo } from '@/components/domain/TournamentRegistrationInfo';
import { TeamLogo } from '@/components/domain/TeamLogo';
import {
  useAnnouncements,
  useFixtures,
  useMatches,
  usePublicTournaments,
  useSiteContent,
  useTeams,
} from '@/hooks/useDomainData';
import { contentValue, sortAnnouncements } from '@/lib/content';
import { formatDate, formatDateTime, toDate } from '@/lib/format';
import { formatScore } from '@/lib/matches';
import { isStaff } from '@/lib/permissions';
import { useAuth } from '@/store/AuthProvider';

const features = [
  {
    icon: ShieldCheck,
    title: 'Roles that make sense',
    text: 'Super admins, tournament admins, fixture managers and match operators each see exactly what they need.',
  },
  {
    icon: Radio,
    title: 'Live match control',
    text: 'Update scores and match status in realtime with Postgres-backed state and strict write permissions.',
  },
  {
    icon: Sparkles,
    title: 'Liquid glass UI',
    text: 'A responsive, tactile interface with layered translucency, soft light and smooth motion on every device.',
  },
];

export function HomePage() {
  const { data: tournaments, loading } = usePublicTournaments();
  const { data: matches } = useMatches();
  const { data: fixtures } = useFixtures();
  const { data: teams } = useTeams();
  const { data: announcements } = useAnnouncements();
  const { data: content } = useSiteContent();
  const { profile } = useAuth();
  const staffMember = isStaff(profile);

  const publicTournamentIds = new Set(tournaments.map((tournament) => tournament.id));
  const fixtureById = new Map(fixtures.map((fixture) => [fixture.id, fixture]));
  const teamById = new Map(teams.map((team) => [team.id, team]));
  const publicMatches = matches.filter(
    (match) => publicTournamentIds.has(match.tournamentId) && match.status !== 'cancelled',
  );
  const liveMatches = publicMatches.filter((match) => match.status === 'live');
  const nextMatch = publicMatches
    .filter((match) => match.status === 'scheduled')
    .sort((a, b) => {
      const aFixture = a.fixtureId ? fixtureById.get(a.fixtureId) : undefined;
      const bFixture = b.fixtureId ? fixtureById.get(b.fixtureId) : undefined;
      const aTime = toDate(aFixture?.scheduledAt ?? a.updatedAt)?.getTime() ?? 0;
      const bTime = toDate(bFixture?.scheduledAt ?? b.updatedAt)?.getTime() ?? 0;
      return aTime - bTime;
    })[0];
  const hasLiveMatch = liveMatches.length > 0;
  const featuredMatches = hasLiveMatch ? liveMatches.slice(0, 3) : nextMatch ? [nextMatch] : [];
  const visibleAnnouncements = sortAnnouncements(
    announcements.filter(
      (announcement) =>
        announcement.published &&
        (!announcement.tournamentId || publicTournamentIds.has(announcement.tournamentId)),
    ),
  ).slice(0, 3);

  const heroTitle = contentValue(content, 'hero_title', 'Run every match with total clarity.');
  const heroSubtitle = contentValue(
    content,
    'hero_subtitle',
    'Tournament Pro gives your team one calm, secure place to plan fixtures, operate live matches and share results with the world.',
  );
  const welcomeBanner = contentValue(content, 'welcome_banner', '');

  return (
    <div className="stack" style={{ gap: 'clamp(56px, 9vw, 110px)' }}>
      {welcomeBanner && (
        <div className="notice animate-in">
          <Megaphone size={18} />
          <span>{welcomeBanner}</span>
        </div>
      )}

      <section className="grid-2" style={{ alignItems: 'center', gap: 'clamp(36px, 6vw, 80px)' }}>
        <div className="stack animate-in">
          <span className="eyebrow"><Sparkles size={14} /> Tournament operations, reimagined</span>
          <h1 style={{ margin: 0 }}><span className="text-gradient">{heroTitle}</span></h1>
          <p style={{ fontSize: '1.08rem', maxWidth: 560, margin: 0 }}>{heroSubtitle}</p>
          <div className="row wrap">
            <Link to={staffMember ? '/admin' : '/live'} className="btn btn-primary btn-lg">
              {staffMember ? 'Open console' : 'Watch live matches'} <ArrowRight size={18} />
            </Link>
            <Link to="/register" className="btn btn-success btn-lg">Register now <ArrowRight size={18} /></Link>
            <Link to="/tournaments" className="btn btn-glass btn-lg">Browse tournaments</Link>
          </div>
          <div className="row wrap" style={{ gap: 24 }}>
            <span className="muted" style={{ fontSize: '0.82rem' }}><ShieldCheck size={15} /> Supabase Auth + Postgres RLS</span>
            <span className="muted" style={{ fontSize: '0.82rem' }}><UsersRound size={15} /> Five built-in roles</span>
          </div>
        </div>

        <div className="glass glass-card float-slow animate-in animate-delay-1" style={{ position: 'relative', overflow: 'hidden' }}>
          <div style={{
            position: 'absolute', inset: '-60% -40% auto auto', width: 320, height: 320, borderRadius: '50%',
            background: 'radial-gradient(circle, var(--orb-2), transparent 70%)', filter: 'blur(10px)', pointerEvents: 'none',
          }} />
          <div className="row-between" style={{ position: 'relative' }}>
            <div>
              <span className="eyebrow">{hasLiveMatch ? 'Live now' : 'Match center'}</span>
              <h3 style={{ margin: '8px 0 0', fontSize: '1.5rem' }}>
                {hasLiveMatch ? 'Teams on the pitch' : nextMatch ? 'Next match' : 'No match scheduled'}
              </h3>
            </div>
            <span className={`badge ${hasLiveMatch ? 'badge-success' : 'badge-warning'}`}>
              <Radio size={12} /> {hasLiveMatch ? `${liveMatches.length} live` : nextMatch ? 'Upcoming' : 'Stand by'}
            </span>
          </div>
          <div className="divider" />
          <div className="stack" style={{ gap: 12, position: 'relative' }}>
            {featuredMatches.length === 0 ? (
              <p style={{ margin: 0, fontSize: '0.86rem' }}>
                No live match right now. The next scheduled match will appear here automatically.
              </p>
            ) : featuredMatches.map((match) => {
              const fixture = match.fixtureId ? fixtureById.get(match.fixtureId) : undefined;
              const teamA = match.teamAId ? teamById.get(match.teamAId) : undefined;
              const teamB = match.teamBId ? teamById.get(match.teamBId) : undefined;
              return (
                <div key={match.id} className="glass-subtle row-between" style={{ padding: '14px 16px', borderRadius: 16, gap: 12 }}>
                  <div className="stack" style={{ gap: 3 }}>
                    <span className="row" style={{ gap: 7, fontSize: '0.88rem', fontWeight: 600, flexWrap: 'wrap' }}>
                      <TeamLogo team={teamA} name={match.teamA} size={24} />
                      {match.teamA || 'Team A'}
                      <span className="faint" style={{ fontWeight: 500 }}>vs</span>
                      <TeamLogo team={teamB} name={match.teamB} size={24} />
                      {match.teamB || 'Team B'}
                    </span>
                    <span className="faint" style={{ fontSize: '0.72rem' }}>
                      {match.title || 'Match'}
                      {fixture ? ` · ${formatDateTime(fixture.scheduledAt)}` : hasLiveMatch ? '' : ' · Kick-off to be announced'}
                      {fixture?.venue ? ` · ${fixture.venue}` : ''}
                    </span>
                  </div>
                  <span className="row" style={{ gap: 10, flex: 'none' }}>
                    {hasLiveMatch && <strong style={{ fontVariantNumeric: 'tabular-nums' }}>{formatScore(match)}</strong>}
                    <MatchStatusBadge status={match.status} />
                  </span>
                </div>
              );
            })}
          </div>
          <p className="faint" style={{ margin: '14px 0 0', fontSize: '0.76rem', position: 'relative' }}>
            {hasLiveMatch
              ? 'Scores update in realtime.'
              : nextMatch
                ? 'No live match right now — showing the next upcoming match.'
                : 'Live and upcoming matches will appear here as soon as the organizing team publishes them.'}
          </p>
          <Link to="/live" className="link-button row" style={{ fontSize: '0.78rem', marginTop: 18, position: 'relative', width: 'fit-content' }}>
            {hasLiveMatch ? 'Open the live scoreboard' : 'See the full schedule'} <ArrowRight size={14} />
          </Link>
        </div>
      </section>

      {visibleAnnouncements.length > 0 && (
        <section className="stack">
          <div className="row-between wrap">
            <div>
              <span className="eyebrow"><Megaphone size={14} /> Latest news</span>
              <h2 style={{ margin: '10px 0 4px' }}>Announcements</h2>
            </div>
          </div>
          <div className="grid-3">
            {visibleAnnouncements.map((announcement) => (
              <div key={announcement.id} className="glass glass-card animate-in">
                <div className="row-between wrap" style={{ marginBottom: 10 }}>
                  <strong>{announcement.title}</strong>
                  {announcement.pinned && <span className="badge badge-brand">Pinned</span>}
                </div>
                <p style={{ fontSize: '0.86rem', marginBottom: 12 }}>{announcement.body}</p>
                <div className="row-between wrap faint" style={{ fontSize: '0.72rem', gap: 8 }}>
                  <span>{formatDateTime(announcement.createdAt)}</span>
                  {announcement.tournamentId && (
                    <Link to={`/tournaments/${announcement.tournamentId}`} className="link-button row" style={{ fontSize: '0.74rem' }}>
                      View tournament <ArrowRight size={12} />
                    </Link>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <section>
        <div className="center" style={{ maxWidth: 720, margin: '0 auto 40px' }}>
          <span className="eyebrow">Built for the whole team</span>
          <h2 style={{ margin: '12px 0' }}>One platform, every responsibility</h2>
          <p>From the first fixture draft to the final whistle, each role has the right tools and the right boundaries.</p>
        </div>
        <div className="grid-3">
          {features.map((feature, index) => {
            const Icon = feature.icon;
            return (
              <div key={feature.title} className={`glass glass-card animate-in animate-delay-${index + 1}`}>
                <span className="stat-icon" style={{ marginBottom: 18 }}><Icon size={21} /></span>
                <h3>{feature.title}</h3>
                <p style={{ margin: 0, fontSize: '0.92rem' }}>{feature.text}</p>
              </div>
            );
          })}
        </div>
      </section>

      <section>
        <div className="row-between wrap" style={{ marginBottom: 24 }}>
          <div>
            <span className="eyebrow"><CalendarDays size={14} /> From Postgres</span>
            <h2 style={{ margin: '10px 0 4px' }}>Published tournaments</h2>
            <p style={{ margin: 0 }}>Real, live data from your Supabase project.</p>
          </div>
          <Link to="/tournaments" className="btn btn-glass">View all <ArrowRight size={16} /></Link>
        </div>
        <div className="glass glass-card card-flat">
          {loading ? (
            <LoadingBlock rows={2} />
          ) : tournaments.length === 0 ? (
            <EmptyState
              icon={<Trophy size={26} />}
              title="No published tournaments yet"
              description="Once a tournament admin publishes an event, it will appear here automatically."
            />
          ) : (
            <div className="grid-3">
              {tournaments.slice(0, 3).map((tournament) => (
                <div key={tournament.id} className="glass-subtle home-tournament-card" style={{ padding: 20, borderRadius: 20 }}>
                  <div className="row-between" style={{ marginBottom: 12 }}>
                    <TournamentStatusBadge status={tournament.status} />
                    <span className="faint" style={{ fontSize: '0.76rem' }}>{formatDate(tournament.startDate)}</span>
                  </div>
                  <Link to={`/tournaments/${tournament.id}`}><h3 style={{ marginBottom: 6 }}>{tournament.name}</h3></Link>
                  <p style={{ margin: 0, fontSize: '0.86rem' }}>{tournament.location || 'Location to be announced'}</p>
                  <TournamentRegistrationInfo tournament={tournament} compact />
                  <Link to={`/tournaments/${tournament.id}`} className="link-button row" style={{ fontSize: '0.78rem', marginTop: 12 }}>
                    View details <ArrowRight size={13} />
                  </Link>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      <section className="glass glass-card" style={{ textAlign: 'center', padding: 'clamp(36px, 6vw, 64px)' }}>
        <Trophy size={30} style={{ color: 'var(--brand-500)', marginBottom: 16 }} />
        <h2 style={{ marginBottom: 12 }}>Register, pay and follow the action.</h2>
        <p style={{ maxWidth: 560, margin: '0 auto 24px' }}>
          Anyone can browse tournaments, fixtures and results. Create a free player account to register, submit manual payment proof and track confirmation. Staff access still requires an invitation and approval.
        </p>
        <div className="row wrap" style={{ justifyContent: 'center' }}>
          <Link to="/register" className="btn btn-success btn-lg">Register now <ArrowRight size={18} /></Link>
          <Link to="/live" className="btn btn-primary btn-lg">Watch live matches <ArrowRight size={18} /></Link>
          <Link to="/join" className="btn btn-glass btn-lg">Player sign up</Link>
        </div>
      </section>
    </div>
  );
}
