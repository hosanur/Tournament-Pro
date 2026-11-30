import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowUpRight,
  CalendarRange,
  CheckCircle2,
  Clock3,
  FileText,
  History,
  LayoutDashboard,
  Megaphone,
  Radio,
  ShieldCheck,
  Trophy,
  UserCheck,
  UserCog,
  UsersRound,
} from 'lucide-react';
import { GlassCard, PageHeader, SectionTitle } from '@/components/ui/common';
import { LoadingBlock } from '@/components/ui/Feedback';
import { PermissionGate } from '@/components/auth/RouteGuards';
import { MatchStatusBadge, RoleBadge } from '@/components/domain/RoleBadge';
import { TeamLogo } from '@/components/domain/TeamLogo';
import { PERMISSION_LABELS, ROLE_DESCRIPTIONS, ROLE_LABELS, hasPermission } from '@/lib/permissions';
import { toFriendlyError } from '@/lib/errors';
import { formatScore } from '@/lib/matches';
import {
  useAllTournaments,
  useAnnouncements,
  useMatches,
  usePlayers,
  useSiteContent,
  useTeams,
} from '@/hooks/useDomainData';
import { functionsApi, type PlatformStats } from '@/services/functions-api';
import { useAuth } from '@/store/AuthProvider';
import type { Permission } from '@/types';

const quickLinks: { to: string; label: string; icon: typeof LayoutDashboard; permission: Permission }[] = [
  { to: '/admin/tournaments', label: 'Tournament settings', icon: Trophy, permission: 'tournaments.view' },
  { to: '/admin/teams', label: 'Teams', icon: UsersRound, permission: 'teams.view' },
  { to: '/admin/players', label: 'Players & captains', icon: UserCheck, permission: 'players.view' },
  { to: '/admin/fixtures', label: 'Fixtures', icon: CalendarRange, permission: 'fixtures.view' },
  { to: '/admin/matches', label: 'Live matches & scores', icon: Radio, permission: 'matches.view' },
  { to: '/admin/announcements', label: 'Announcements', icon: Megaphone, permission: 'announcements.view' },
  { to: '/admin/content', label: 'Website content', icon: FileText, permission: 'content.view' },
  { to: '/admin/users', label: 'Admin accounts & roles', icon: UsersRound, permission: 'users.view' },
  { to: '/admin/invitations', label: 'Invitations', icon: UserCog, permission: 'invitations.view' },
  { to: '/admin/audit', label: 'Audit log', icon: History, permission: 'audit.view' },
];

export function AdminDashboardPage() {
  const { profile } = useAuth();
  const [stats, setStats] = useState<PlatformStats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { data: tournaments, loading: tournamentsLoading } = useAllTournaments();
  const { data: teams, loading: teamsLoading } = useTeams();
  const { data: players, loading: playersLoading } = usePlayers();
  const { data: announcements, loading: announcementsLoading } = useAnnouncements();
  const { data: matches, loading: matchesLoading } = useMatches();
  const { data: content, loading: contentLoading } = useSiteContent();

  useEffect(() => {
    functionsApi
      .getPlatformStats()
      .then(setStats)
      .catch((loadError) => setError(toFriendlyError(loadError)));
  }, []);

  const permissions = profile
    ? (Object.keys(PERMISSION_LABELS) as Permission[]).filter((permission) => hasPermission(profile, permission))
    : [];

  const liveMatches = matches.filter((match) => match.status === 'live');
  const teamFor = (id?: string) => (id ? teams.find((team) => team.id === id) : undefined);

  const liveCards = [
    { label: 'Tournaments', value: tournaments.length, loading: tournamentsLoading, icon: Trophy },
    { label: 'Teams', value: teams.length, loading: teamsLoading, icon: UsersRound },
    { label: 'Players', value: players.length, loading: playersLoading, icon: UserCheck },
    { label: 'Matches', value: matches.length, loading: matchesLoading, icon: Radio },
    { label: 'Announcements', value: announcements.length, loading: announcementsLoading, icon: Megaphone },
    { label: 'Content blocks', value: content.length, loading: contentLoading, icon: FileText },
  ];

  return (
    <div className="stack">
      <PageHeader
        eyebrow="Single control center"
        title={`Good to see you, ${profile?.displayName?.split(' ')[0] ?? 'there'}.`}
        description="Every part of the tournament and public website is managed here and saved to Supabase in realtime."
        actions={<RoleBadge role={profile?.role ?? 'public_viewer'} />}
      />

      {error && <div className="notice"><ShieldCheck size={18} /><span>{error}</span></div>}

      <div className="grid-4">
        {[
          { label: 'Tournaments', value: stats?.tournaments, icon: Trophy },
          { label: 'Team members', value: stats?.staffUsers, icon: UsersRound },
          { label: 'Pending invites', value: stats?.pendingInvitations, icon: UserCog },
          { label: 'Pending approvals', value: stats?.pendingUsers, icon: Clock3 },
          { label: 'Total users', value: stats?.totalUsers, icon: ShieldCheck },
        ].map((stat) => {
          const Icon = stat.icon;
          return (
            <GlassCard key={stat.label} className="stat-card card-flat">
              <span className="stat-icon"><Icon size={21} /></span>
              {stats ? <span className="stat-value">{stat.value ?? 0}</span> : <div className="skeleton" style={{ height: 34, width: 70 }} />}
              <span className="stat-label">{stat.label}</span>
            </GlassCard>
          );
        })}
      </div>

      <GlassCard className="card-flat">
        <SectionTitle title="Live workspace" subtitle="Counts stream directly from Postgres." />
        <div className="grid-3" style={{ marginTop: 18 }}>
          {liveCards.map((card) => {
            const Icon = card.icon;
            return (
              <div key={card.label} className="glass-subtle row" style={{ padding: 16, borderRadius: 18, gap: 14 }}>
                <span className="stat-icon"><Icon size={19} /></span>
                <div>
                  {card.loading ? <div className="skeleton" style={{ height: 24, width: 38 }} /> : <strong style={{ fontSize: '1.4rem' }}>{card.value}</strong>}
                  <span className="stat-label" style={{ display: 'block' }}>{card.label}</span>
                </div>
              </div>
            );
          })}
        </div>
      </GlassCard>

      <GlassCard>
        <SectionTitle
          title="Live now"
          subtitle={liveMatches.length === 0 ? 'No match is live right now.' : `${liveMatches.length} match${liveMatches.length === 1 ? '' : 'es'} on the pitch.`}
          action={<Link to="/admin/matches" className="link-button row" style={{ gap: 6, fontSize: '0.82rem' }}>All matches <ArrowUpRight size={14} /></Link>}
        />
        {liveMatches.length === 0 ? (
          <p className="muted" style={{ margin: 0, fontSize: '0.86rem' }}>
            Open a match from <Link to="/admin/matches" className="link-button">Live matches &amp; scores</Link> and start its clock to see it here with live scores.
          </p>
        ) : (
          <div className="grid-2">
            {liveMatches.slice(0, 4).map((match) => (
              <Link
                key={match.id}
                to={`/admin/matches/${match.id}/control`}
                className="glass-subtle"
                style={{ display: 'block', padding: 14, borderRadius: 16 }}
              >
                <div className="row-between" style={{ gap: 8, marginBottom: 10 }}>
                  <span className="eyebrow">{match.title || 'Live match'}</span>
                  <MatchStatusBadge status={match.status} />
                </div>
                <div className="row-between" style={{ gap: 10 }}>
                  <div className="row" style={{ gap: 8, flex: 1, minWidth: 0 }}>
                    <TeamLogo team={teamFor(match.teamAId)} name={match.teamA} size={32} />
                    <strong style={{ fontSize: '0.88rem' }}>{match.teamA || 'Team A'}</strong>
                  </div>
                  <strong style={{ fontSize: '1.35rem', fontVariantNumeric: 'tabular-nums' }}>{formatScore(match)}</strong>
                  <div className="row" style={{ gap: 8, flex: 1, minWidth: 0, justifyContent: 'flex-end' }}>
                    <strong style={{ fontSize: '0.88rem', textAlign: 'right' }}>{match.teamB || 'Team B'}</strong>
                    <TeamLogo team={teamFor(match.teamBId)} name={match.teamB} size={32} />
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </GlassCard>

      <div className="grid-2">
        <GlassCard>
          <SectionTitle title="Your access" subtitle={profile ? ROLE_DESCRIPTIONS[profile.role] : undefined} />
          <div className="row wrap" style={{ gap: 8, marginTop: 14 }}>
            {permissions.map((permission) => (
              <span key={permission} className="badge badge-brand">{PERMISSION_LABELS[permission]}</span>
            ))}
          </div>
          {profile && Object.keys(profile.permissionOverrides).length > 0 && (
            <div className="notice" style={{ marginTop: 18 }}>
              <CheckCircle2 size={17} />
              <span>This account has {Object.keys(profile.permissionOverrides).length} custom permission override(s).</span>
            </div>
          )}
          <Link to="/my-access" className="link-button row" style={{ marginTop: 18, gap: 6 }}>View detailed access <ArrowUpRight size={15} /></Link>
        </GlassCard>

        <GlassCard>
          <SectionTitle title="Control center" subtitle="Manage one area without leaving the console." />
          <div className="stack" style={{ gap: 8, marginTop: 14 }}>
            {quickLinks.map((link) => (
              <PermissionGate key={link.to} permission={link.permission}>
                <Link to={link.to} className="sidebar-link">
                  <link.icon size={18} /> {link.label}
                </Link>
              </PermissionGate>
            ))}
          </div>
        </GlassCard>
      </div>

      <GlassCard className="card-flat">
        <SectionTitle title="Production-ready foundation" subtitle="Real identity, real data and server-enforced boundaries." />
        <div className="grid-3" style={{ marginTop: 18 }}>
          {[
            'Supabase Authentication with invite-only staff access',
            'Postgres RLS, RPCs, audit logs and realtime subscriptions',
            'Public pages that update without a sign-in',
          ].map((item) => (
            <div key={item} className="row" style={{ gap: 10, fontSize: '0.88rem' }}>
              <CheckCircle2 size={17} style={{ color: 'var(--success)', flex: 'none' }} /> {item}
            </div>
          ))}
        </div>
        <div style={{ marginTop: 20 }}>{!stats && <LoadingBlock rows={1} />}</div>
      </GlassCard>

      {profile && <p className="faint center" style={{ fontSize: '0.78rem' }}>Signed in as {ROLE_LABELS[profile.role]}</p>}
    </div>
  );
}
