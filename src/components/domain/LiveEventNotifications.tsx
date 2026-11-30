import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeftRight, CircleDot, Square, X } from 'lucide-react';
import { TeamLogo } from '@/components/domain/TeamLogo';
import { EVENT_TYPE_LABELS, formatEventMinute } from '@/lib/match-control';
import { formatScore } from '@/lib/matches';
import { isStaff } from '@/lib/permissions';
import {
  getMatchSnapshot,
  getPlayerNameMap,
  getTeamSnapshot,
  subscribeToNewMatchEvents,
} from '@/services/database-service';
import { useAuth } from '@/store/AuthProvider';
import styles from '@/styles/live-alerts.module.css';
import type { MatchEvent, Team } from '@/types';

interface LiveAlert {
  id: string;
  createdAt: number;
  kind: 'goal' | 'yellow' | 'red' | 'sub';
  title: string;
  minute: string;
  team: Team | null;
  teamName: string;
  detail: string;
  score: string | null;
  href: string;
}

/** Realtime goal, card and substitution alerts for everyone watching the site. */
export function LiveEventNotifications() {
  const { profile } = useAuth();
  const [alerts, setAlerts] = useState<LiveAlert[]>([]);
  const seen = useRef(new Set<string>());
  const profileRef = useRef(profile);

  useEffect(() => {
    profileRef.current = profile;
  }, [profile]);

  useEffect(() => {
    return subscribeToNewMatchEvents((event: MatchEvent) => {
      if (seen.current.has(event.id)) return;
      seen.current.add(event.id);
      if (seen.current.size > 300) {
        const oldest = seen.current.values().next().value;
        if (oldest) seen.current.delete(oldest);
      }
      // The operator already sees their own action in the control desk.
      if (profileRef.current?.uid && event.operatorId === profileRef.current.uid) return;

      void (async () => {
        try {
          const match = await getMatchSnapshot(event.matchId);
          if (!match) return;

          const playerIds = [event.playerId, event.relatedPlayerId].filter((id): id is string => Boolean(id));
          const [team, names] = await Promise.all([
            getTeamSnapshot(event.teamId),
            getPlayerNameMap(playerIds),
          ]);

          const isGoal = event.type === 'goal' || event.type === 'penalty_goal' || event.type === 'own_goal';
          const kind: LiveAlert['kind'] = isGoal
            ? 'goal'
            : event.type === 'yellow_card'
              ? 'yellow'
              : event.type === 'red_card'
                ? 'red'
                : 'sub';
          const teamName =
            team?.name
            ?? (event.teamId === match.teamAId ? match.teamA : event.teamId === match.teamBId ? match.teamB : 'Team');
          const detail =
            event.type === 'substitution'
              ? `${names[event.playerId ?? ''] ?? 'Player'} ↔ ${names[event.relatedPlayerId ?? ''] ?? 'Player'}`
              : names[event.playerId ?? ''] ?? '';
          const hasScore = match.scoreA !== null && match.scoreB !== null;

          setAlerts((current) => [
            {
              id: event.id,
              createdAt: Date.now(),
              kind,
              title: isGoal ? 'GOAL!' : EVENT_TYPE_LABELS[event.type].toUpperCase(),
              minute: formatEventMinute(event.matchSecond),
              team,
              teamName,
              detail,
              score: hasScore ? formatScore(match) : null,
              href: isStaff(profileRef.current) ? `/admin/matches/${match.id}/control` : '/live',
            },
            ...current,
          ].slice(0, 3));
        } catch {
          // A missing or private record simply skips the alert.
        }
      })();
    });
  }, []);

  useEffect(() => {
    if (alerts.length === 0) return;
    const timer = window.setInterval(() => {
      setAlerts((current) => current.filter((alert) => Date.now() - alert.createdAt < 9000));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [alerts.length]);

  if (alerts.length === 0) return null;

  return (
    <div className={styles.stack} aria-live="polite" aria-label="Live match alerts">
      {alerts.map((alert) => (
        <div key={alert.id} className={`${styles.alert} ${styles[alert.kind]}`} role="status">
          <span className={styles.icon}>
            {alert.kind === 'goal' ? (
              <CircleDot size={20} />
            ) : alert.kind === 'sub' ? (
              <ArrowLeftRight size={18} />
            ) : (
              <Square size={18} fill="currentColor" />
            )}
          </span>
          <div className={styles.content}>
            <div className={styles.head}>
              <strong>{alert.title}</strong>
              <span className={styles.minute}>{alert.minute}</span>
            </div>
            <span className={styles.teams}>
              <TeamLogo team={alert.team} name={alert.teamName} size={22} />
              <span>{alert.teamName}</span>
              {alert.score && <strong className={styles.score}>{alert.score}</strong>}
            </span>
            {alert.detail && <span className={styles.detail}>{alert.detail}</span>}
            <Link to={alert.href} className={styles.link}>
              {alert.href.startsWith('/admin') ? 'Open control desk' : 'Open live scoreboard'} →
            </Link>
          </div>
          <button
            type="button"
            className={styles.close}
            aria-label="Dismiss live alert"
            onClick={() => setAlerts((current) => current.filter((item) => item.id !== alert.id))}
          >
            <X size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}
