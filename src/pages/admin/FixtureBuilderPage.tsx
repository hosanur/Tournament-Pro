import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarRange, CheckCircle2, Dices, ShieldCheck, Shuffle, Trophy, Workflow } from 'lucide-react';
import { PageHeader, SectionTitle } from '@/components/ui/common';
import { EmptyState, ErrorState, LoadingBlock } from '@/components/ui/Feedback';
import { PermissionGate } from '@/components/auth/RouteGuards';
import {
  useAllTournaments,
  useTournamentFixtures,
  useTournamentMatches,
  useTournamentTeams,
} from '@/hooks/useDomainData';
import { toFriendlyError } from '@/lib/errors';
import {
  buildFixturePlan,
  computeStandings,
  createAssignments,
  DEFAULT_FIXTURE_CONFIG,
  FIXTURE_FORMAT_LABELS,
  groupLabel,
  qualifyFromStandings,
  validateFixturePlan,
  type FixtureAssignments,
  type FixtureConfig,
  type FixtureFormat,
  type FixturePlan,
  type ValidationIssue,
} from '@/lib/fixture-engine';
import { formatDateTime } from '@/lib/format';
import { getFixtureConfig, publishFixturePlan } from '@/services/database-service';
import { useToast } from '@/store/ToastProvider';
import type { Team } from '@/types';

function localDateTimeNow(): string {
  const date = new Date();
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
}

function toLocalInput(value: string | Date | undefined): string {
  if (!value) return '';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

export function FixtureBuilderPage() {
  const { data: tournaments } = useAllTournaments();
  const [tournamentId, setTournamentId] = useState('');
  const { data: teams, loading: teamsLoading, error: teamsError } = useTournamentTeams(tournamentId);
  const { data: fixtures } = useTournamentFixtures(tournamentId);
  const { data: matches } = useTournamentMatches(tournamentId);
  const { notify } = useToast();

  const [config, setConfig] = useState<FixtureConfig>({ ...DEFAULT_FIXTURE_CONFIG, startTime: localDateTimeNow() });
  const [assignments, setAssignments] = useState<FixtureAssignments>({});
  const [plan, setPlan] = useState<FixturePlan | null>(null);
  const [planKey, setPlanKey] = useState('');
  const [issues, setIssues] = useState<ValidationIssue[]>([]);
  const [qualifiers, setQualifiers] = useState<Team[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!tournamentId && tournaments.length > 0) setTournamentId(tournaments[0].id);
  }, [tournaments, tournamentId]);

  useEffect(() => {
    if (!tournamentId) return;
    let active = true;
    setPlan(null);
    setIssues([]);
    setQualifiers([]);
    void getFixtureConfig(tournamentId)
      .then((record) => {
        if (!active) return;
        if (record) {
          setConfig(record.config);
          setAssignments(record.assignments);
        } else {
          setConfig((previous) => ({ ...previous, startTime: previous.startTime || localDateTimeNow() }));
          setAssignments({});
        }
      })
      .catch((error: unknown) => notify(toFriendlyError(error), 'error'));
    return () => {
      active = false;
    };
  }, [tournamentId, notify]);

  useEffect(() => {
    if (teams.length < 2) return;
    setAssignments((previous: FixtureAssignments) => {
      const missing = teams.some((team) => !previous[team.id]);
      const stale = Object.keys(previous).some((id) => !teams.some((team) => team.id === id));
      return missing || stale ? createAssignments(teams, config) : previous;
    });
  }, [teams, config]);

  const standings = useMemo(() => computeStandings(teams, fixtures, matches), [teams, fixtures, matches]);
  const suggestedQualifiers = useMemo(
    () => qualifyFromStandings(standings, config.qualifiersPerGroup),
    [standings, config.qualifiersPerGroup],
  );
  const groupOptions = Array.from({ length: Math.max(1, Math.ceil(teams.length / config.groupSize)) }, (_, index) =>
    groupLabel(index),
  );
  const publishable = plan?.fixtures.filter((fixture) => fixture.publishable) ?? [];
  const errorCount = issues.filter((issue) => issue.severity === 'error').length;
  const warningCount = issues.length - errorCount;

  const updateConfig = <K extends keyof FixtureConfig>(key: K, value: FixtureConfig[K]) => {
    setConfig((previous) => ({ ...previous, [key]: value }));
    setPlan(null);
    setIssues([]);
  };

  const randomDraw = () => {
    const seed = Math.random().toString(36).slice(2);
    setConfig((previous) => ({ ...previous, drawSeed: seed }));
    setAssignments(createAssignments(teams, { ...config, drawSeed: seed }));
    setPlan(null);
    setIssues([]);
  };

  const generate = () => {
    if (teams.length < 2) {
      notify('Add at least two teams to this tournament first.', 'error');
      return;
    }
    if (!config.startTime) {
      notify('Choose a start date and time before generating fixtures.', 'error');
      return;
    }
    const generated = buildFixturePlan(teams, config, assignments, qualifiers);
    if (generated.fixtures.length === 0) {
      notify('No fixtures could be generated with these settings.', 'error');
      return;
    }
    setPlan(generated);
    setPlanKey(crypto.randomUUID());
    setIssues(validateFixturePlan(generated.fixtures.filter((fixture) => fixture.publishable), fixtures, config));
  };

  const publish = async () => {
    if (!plan || !tournamentId) return;
    if (errorCount > 0) {
      notify('Fix the schedule errors before publishing.', 'error');
      return;
    }
    setBusy(true);
    try {
      const result = await publishFixturePlan({
        tournamentId,
        planKey,
        config,
        assignments,
        fixtures: publishable,
      });
      notify(`Published ${result.fixtures} fixtures and ${result.matches} matches.`, 'success');
      setPlan(null);
      setIssues([]);
      setQualifiers([]);
    } catch (error) {
      notify(toFriendlyError(error), 'error');
    } finally {
      setBusy(false);
    }
  };

  const loadKnockoutQualifiers = () => {
    if (suggestedQualifiers.length < 2) {
      notify('Complete group matches before building the knockout round.', 'error');
      return;
    }
    setQualifiers(suggestedQualifiers);
    const latest = fixtures.reduce((max, fixture) => {
      const value = new Date(fixture.scheduledAt).getTime();
      return Number.isFinite(value) && value > max ? value : max;
    }, 0);
    const next = latest ? new Date(latest + 86_400_000) : new Date(config.startTime || Date.now());
    setConfig((previous) => ({ ...previous, startTime: toLocalInput(next) }));
    setPlan(null);
    setIssues([]);
    notify(`${suggestedQualifiers.length} teams qualified. Generate the knockout preview now.`, 'success');
  };

  const usesGroups = config.format === 'groups' || config.format === 'groups_knockout';
  const usesKnockout = config.format === 'knockout' || config.format === 'groups_knockout';
  const usesLeague = config.format === 'league' || usesGroups;

  return (
    <div className="stack">
      <PageHeader
        eyebrow="Competition"
        title="Fixture builder"
        description="Configure a format, draw teams, preview every calculation and publish only when the schedule is valid."
        actions={
          <Link to="/admin/fixtures" className="btn btn-glass">
            <CalendarRange size={16} /> View fixtures
          </Link>
        }
      />

      {tournaments.length === 0 ? (
        <div className="glass glass-card card-flat">
          <EmptyState
            icon={<Trophy size={26} />}
            title="No tournament yet"
            description="Create a tournament in Competition → Tournaments, then build its fixtures here."
          />
        </div>
      ) : (
        <>
          <div className="glass glass-card card-flat">
            <div className="field" style={{ maxWidth: 480 }}>
              <label htmlFor="builder-tournament">Tournament</label>
              <select
                id="builder-tournament"
                className="select"
                value={tournamentId}
                onChange={(event) => setTournamentId(event.target.value)}
              >
                {tournaments.map((tournament) => (
                  <option key={tournament.id} value={tournament.id}>{tournament.name}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="glass glass-card card-flat">
            <SectionTitle title="Format" subtitle="Choose how the competition is structured." />
            <div className="grid-2">
              <div className="field">
                <label htmlFor="builder-format">Competition format</label>
                <select
                  id="builder-format"
                  className="select"
                  value={config.format}
                  onChange={(event) => {
                    updateConfig('format', event.target.value as FixtureFormat);
                    setQualifiers([]);
                  }}
                >
                  {(Object.keys(FIXTURE_FORMAT_LABELS) as FixtureFormat[]).map((format) => (
                    <option key={format} value={format}>{FIXTURE_FORMAT_LABELS[format]}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="builder-start">First match</label>
                <input
                  id="builder-start"
                  className="input"
                  type="datetime-local"
                  value={config.startTime}
                  onChange={(event) => updateConfig('startTime', event.target.value)}
                />
              </div>
              {usesGroups && (
                <div className="field">
                  <label htmlFor="builder-group-size">Maximum teams per group</label>
                  <input
                    id="builder-group-size"
                    className="input"
                    type="number"
                    min={2}
                    max={16}
                    value={config.groupSize}
                    onChange={(event) => updateConfig('groupSize', Number(event.target.value))}
                  />
                </div>
              )}
              {usesLeague && (
                <div className="field">
                  <label htmlFor="builder-legs">Round robin legs</label>
                  <select
                    id="builder-legs"
                    className="select"
                    value={config.legs}
                    onChange={(event) => updateConfig('legs', Number(event.target.value) === 2 ? 2 : 1)}
                  >
                    <option value={1}>Single round robin</option>
                    <option value={2}>Double round robin (home & away)</option>
                  </select>
                </div>
              )}
              {config.format === 'groups_knockout' && (
                <div className="field">
                  <label htmlFor="builder-qualifiers">Qualifiers per group</label>
                  <input
                    id="builder-qualifiers"
                    className="input"
                    type="number"
                    min={1}
                    max={16}
                    value={config.qualifiersPerGroup}
                    onChange={(event) => updateConfig('qualifiersPerGroup', Number(event.target.value))}
                  />
                </div>
              )}
              <div className="field">
                <label htmlFor="builder-minutes">Minutes per match</label>
                <input
                  id="builder-minutes"
                  className="input"
                  type="number"
                  min={30}
                  max={180}
                  value={config.matchMinutes}
                  onChange={(event) => updateConfig('matchMinutes', Number(event.target.value))}
                />
              </div>
              <div className="field">
                <label htmlFor="builder-slots">Matches per day</label>
                <input
                  id="builder-slots"
                  className="input"
                  type="number"
                  min={1}
                  max={12}
                  value={config.slotsPerDay}
                  onChange={(event) => updateConfig('slotsPerDay', Number(event.target.value))}
                />
              </div>
              <div className="field">
                <label htmlFor="builder-venue">Default venue</label>
                <input
                  id="builder-venue"
                  className="input"
                  placeholder="Main Court"
                  value={config.venue}
                  onChange={(event) => updateConfig('venue', event.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="builder-seed">Draw seed</label>
                <div className="row" style={{ gap: 8 }}>
                  <input
                    id="builder-seed"
                    className="input"
                    value={config.drawSeed}
                    onChange={(event) => updateConfig('drawSeed', event.target.value)}
                  />
                  <PermissionGate permission="fixtures.manage">
                    <button type="button" className="btn btn-glass" onClick={randomDraw} disabled={teams.length < 2}>
                      <Shuffle size={15} /> Draw
                    </button>
                  </PermissionGate>
                </div>
                <span className="faint" style={{ fontSize: '0.74rem' }}>Same seed always gives the same draw.</span>
              </div>
            </div>
          </div>

          <div className="glass glass-card card-flat">
            <SectionTitle
              title="Draw & assignment"
              subtitle={usesKnockout ? 'Set the seeding order. Lower numbers are stronger seeds.' : 'Place each team into a group.'}
            />
            {teamsLoading ? (
              <LoadingBlock rows={3} />
            ) : teamsError ? (
              <ErrorState message={teamsError} />
            ) : teams.length === 0 ? (
              <EmptyState
                icon={<Dices size={26} />}
                title="No teams to draw"
                description="Add teams to this tournament first. 32 or more teams are supported."
              />
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Team</th>
                      <th>{usesKnockout ? 'Seed' : 'Group'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {teams.map((team) => (
                      <tr key={team.id}>
                        <td><strong style={{ fontSize: '0.86rem' }}>{team.name}</strong></td>
                        <td>
                          <PermissionGate permission="fixtures.manage">
                            <select
                              className="select"
                              aria-label={`${team.name} assignment`}
                              value={assignments[team.id] ?? ''}
                              onChange={(event) => {
                                setAssignments((previous: FixtureAssignments) => ({ ...previous, [team.id]: event.target.value }));
                                setPlan(null);
                                setIssues([]);
                              }}
                            >
                              {usesKnockout
                                ? teams.map((_, index) => (
                                    <option key={index + 1} value={String(index + 1)}>{String(index + 1)}</option>
                                  ))
                                : groupOptions.map((label) => (
                                    <option key={label} value={label}>Group {label}</option>
                                  ))}
                            </select>
                          </PermissionGate>
                          {!usesKnockout && !usesLeague && <span className="muted">—</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {config.format === 'groups_knockout' && standings.length > 0 && (
            <div className="glass glass-card card-flat">
              <SectionTitle title="Group standings" subtitle="Points, goal difference then goals scored decide qualification." />
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr><th>Group</th><th>Team</th><th>P</th><th>W</th><th>D</th><th>L</th><th>GD</th><th>Pts</th></tr>
                  </thead>
                  <tbody>
                    {standings.map((row) => (
                      <tr key={row.teamId}>
                        <td className="muted">{row.groupLabel}</td>
                        <td><strong style={{ fontSize: '0.84rem' }}>{row.teamName}</strong></td>
                        <td className="muted">{row.played}</td>
                        <td className="muted">{row.wins}</td>
                        <td className="muted">{row.draws}</td>
                        <td className="muted">{row.losses}</td>
                        <td className="muted">{row.goalDifference > 0 ? `+${row.goalDifference}` : row.goalDifference}</td>
                        <td><strong>{row.points}</strong></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="row-between wrap" style={{ marginTop: 16, gap: 12 }}>
                <span className="muted" style={{ fontSize: '0.84rem' }}>
                  Qualified: {qualifiers.map((team) => team.name).join(', ') || 'None loaded yet'}
                </span>
                <PermissionGate permission="fixtures.manage">
                  <button type="button" className="btn btn-glass" onClick={loadKnockoutQualifiers}>
                    <Trophy size={15} /> Load top {config.qualifiersPerGroup} per group
                  </button>
                </PermissionGate>
              </div>
            </div>
          )}

          <div className="glass glass-card card-flat">
            <SectionTitle title="Fixture preview" subtitle="Nothing is saved until you publish." />
            <div className="row-between wrap" style={{ gap: 12, marginBottom: 16 }}>
              <div className="row wrap" style={{ gap: 8 }}>
                <span className="badge badge-brand">{teams.length} teams</span>
                {plan && (
                  <>
                    <span className="badge badge-brand">{plan.fixtures.length} planned</span>
                    <span className="badge badge-brand">{publishable.length} publishable</span>
                    {plan.groups > 0 && <span className="badge badge-brand">{plan.groups} groups</span>}
                    {usesKnockout && <span className="badge badge-brand">{plan.bracketSize} bracket</span>}
                    {plan.byes > 0 && <span className="badge badge-warning">{plan.byes} byes</span>}
                  </>
                )}
              </div>
              <PermissionGate permission="fixtures.manage">
                <div className="row" style={{ gap: 8 }}>
                  <button type="button" className="btn btn-glass" onClick={generate} disabled={busy}>
                    <Workflow size={16} /> Generate preview
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => void publish()}
                    disabled={busy || !plan || publishable.length === 0 || errorCount > 0}
                  >
                    {busy && <span className="spinner" />}
                    <ShieldCheck size={16} /> Publish {publishable.length || ''} fixtures
                  </button>
                </div>
              </PermissionGate>
            </div>

            {errorCount === 0 && plan && (
              <div className="glass-subtle row" style={{ padding: 14, borderRadius: 14, gap: 10 }}>
                <CheckCircle2 size={17} /> <span style={{ fontSize: '0.85rem' }}>Schedule checks passed. No duplicates or time clashes found.</span>
              </div>
            )}
            {issues.length > 0 && (
              <div className="stack" style={{ gap: 8 }}>
                {issues.slice(0, 40).map((issue, index) => (
                  <div
                    key={`${issue.code}-${index}`}
                    className="glass-subtle"
                    style={{ padding: 12, borderRadius: 12, borderLeft: `3px solid ${issue.severity === 'error' ? 'var(--danger)' : 'var(--warning)'}`, fontSize: '0.82rem' }}
                  >
                    <strong>{issue.severity === 'error' ? 'Error' : 'Warning'}: </strong>{issue.message}
                  </div>
                ))}
                {issues.length > 40 && <span className="faint">And {issues.length - 40} more issues.</span>}
              </div>
            )}

            {!plan ? (
              <EmptyState
                icon={<Workflow size={26} />}
                title="No preview yet"
                description="Choose a format, review the draw, then generate a preview to see every calculated fixture."
              />
            ) : (
              <div className="stack" style={{ gap: 10 }}>
                <span className="faint" style={{ fontSize: '0.76rem' }}>
                  Showing {Math.min(plan.fixtures.length, 100)} of {plan.fixtures.length} calculated fixtures.
                  {warningCount > 0 && ` ${warningCount} warning${warningCount === 1 ? '' : 's'}.`}
                </span>
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr><th>Fixture</th><th>Stage</th><th>Matchup</th><th>Scheduled</th><th>Venue</th><th>Status</th></tr>
                    </thead>
                    <tbody>
                      {plan.fixtures.slice(0, 100).map((fixture) => (
                        <tr key={fixture.key}>
                          <td><strong style={{ fontSize: '0.82rem' }}>{fixture.title}</strong></td>
                          <td className="muted">{fixture.groupLabel ? `Group ${fixture.groupLabel}` : fixture.stage}</td>
                          <td className="muted">{fixture.teamA} vs {fixture.teamB}</td>
                          <td className="muted">{formatDateTime(fixture.scheduledAt)}</td>
                          <td className="muted">{fixture.venue || 'TBA'}</td>
                          <td>
                            <span className={`badge ${fixture.publishable ? 'badge-brand' : 'badge-warning'}`}>
                              {fixture.publishable ? 'Ready' : 'Awaiting winner'}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {plan.fixtures.length > 100 && (
                  <span className="faint" style={{ fontSize: '0.76rem' }}>
                    Publication includes all {publishable.length} ready fixtures, not just the rows shown above.
                  </span>
                )}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
