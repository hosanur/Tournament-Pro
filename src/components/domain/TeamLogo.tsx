import { initials } from '@/lib/format';
import type { Team } from '@/types';

interface TeamLogoProps {
  team?: Team | null;
  name?: string;
  size?: number;
  className?: string;
}

/** Team crest with an initials fallback when no logo is set. */
export function TeamLogo({ team, name, size = 40, className = '' }: TeamLogoProps) {
  const label = team?.name?.trim() || name?.trim() || 'Team';
  const src = team?.logoUrl;

  return (
    <span
      className={`avatar team-logo${className ? ` ${className}` : ''}`}
      style={{ width: size, height: size, fontSize: Math.max(10, size * 0.34) }}
      aria-hidden="true"
    >
      {src ? <img src={src} alt="" loading="lazy" /> : initials(label)}
    </span>
  );
}
