import { useEffect, useState } from 'react';
import { clockSecondsNow } from '@/lib/match-control';
import type { Match } from '@/types';

/** Interpolates the server-authoritative clock so viewers see a live ticker. */
export function useMatchClock(match: Pick<Match, 'clockSeconds' | 'clockRunning' | 'clockStartedAt'> | null | undefined): number {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!match?.clockRunning) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [match?.clockRunning, match?.clockStartedAt, match?.clockSeconds]);

  if (!match) return 0;
  return clockSecondsNow(match, now);
}
