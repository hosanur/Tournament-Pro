import { useEffect, useMemo, useState } from 'react';
import { initials } from '@/lib/format';
import { resolvePlayerPhotoUrl } from '@/lib/player-photo';
import type { Player } from '@/types';

interface PlayerPhotoProps {
  player?: Player | null;
  name?: string;
  size?: number;
  className?: string;
}

/** Player photo with Facebook-link support and an initials fallback for broken images. */
export function PlayerPhoto({ player, name, size = 30, className = '' }: PlayerPhotoProps) {
  const source = useMemo(() => resolvePlayerPhotoUrl(player?.photoUrl), [player?.photoUrl]);
  const [failed, setFailed] = useState(false);

  useEffect(() => setFailed(false), [source.url]);

  return (
    <span
      className={`avatar${className ? ` ${className}` : ''}`}
      style={{ width: size, height: size, fontSize: Math.max(9, size * 0.34) }}
      aria-hidden="true"
    >
      {source.url && !failed ? (
        <img src={source.url} alt="" loading="lazy" onError={() => setFailed(true)} />
      ) : (
        initials(player?.displayName || name || 'Player')
      )}
    </span>
  );
}
