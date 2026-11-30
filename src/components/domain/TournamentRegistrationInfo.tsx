import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarClock, Coins, Gamepad2, UsersRound } from 'lucide-react';
import { formatDate, formatMoney } from '@/lib/format';
import { getRegistrationSlotInfo } from '@/services/database-service';
import type { SlotInfo, Tournament } from '@/types';

/**
 * Public registration summary backed by the same server-side slot RPC used by
 * the registration form, so fees and availability never come from stale UI data.
 */
export function TournamentRegistrationInfo({
  tournament,
  showButton = true,
  compact = false,
}: {
  tournament: Tournament;
  showButton?: boolean;
  compact?: boolean;
}) {
  const [slot, setSlot] = useState<SlotInfo | null>(null);
  const [slotError, setSlotError] = useState(false);

  useEffect(() => {
    let active = true;
    setSlot(null);
    setSlotError(false);
    getRegistrationSlotInfo(tournament.id)
      .then((info) => { if (active) setSlot(info); })
      .catch(() => { if (active) setSlotError(true); });
    return () => { active = false; };
  }, [tournament.id]);

  const fee = slot?.entryFee ?? tournament.entryFee ?? 0;
  const max = slot?.maxParticipants ?? tournament.maxParticipants ?? 0;
  const available = slot?.availableSlots ?? null;
  const deadline = slot?.registrationDeadline ?? tournament.registrationDeadline;
  const isOpen = slot
    ? slot.isOpen
    : tournament.visibility === 'public' &&
      tournament.status === 'registration' &&
      tournament.registrationOpen;

  const slotLabel = slotError
    ? 'Slots unavailable'
    : max > 0 && slot
      ? `${available ?? 0} / ${max} slots left`
      : max > 0
        ? 'Checking slots…'
        : 'Open slots';

  return (
    <div className={`reg-info${compact ? ' compact' : ''}`}>
      <div className="row wrap reg-badges">
        <span className="badge badge-brand"><Coins size={13} /> {fee > 0 ? formatMoney(fee) : 'Free entry'}</span>
        <span className={`badge ${isOpen ? 'badge-success' : ''}`}><UsersRound size={13} /> {slotLabel}</span>
        {deadline && (
          <span className="badge badge-warning"><CalendarClock size={13} /> Closes {formatDate(deadline)}</span>
        )}
        <span className={`badge ${isOpen ? 'badge-info' : ''}`}>
          {isOpen ? 'Registration open' : 'Registration closed'}
        </span>
      </div>
      {showButton && (
        <Link
          to={`/register/${tournament.id}`}
          className={`btn btn-sm ${isOpen ? 'btn-success' : 'btn-glass'}`}
        >
          <Gamepad2 size={15} /> {isOpen ? 'Register now' : 'View registration'}
        </Link>
      )}
    </div>
  );
}
