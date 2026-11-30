import { Link } from 'react-router-dom';
import { ArrowRight, CalendarDays, MapPin, Trophy } from 'lucide-react';
import { EmptyState, ErrorState, LoadingBlock } from '@/components/ui/Feedback';
import { PageHeader } from '@/components/ui/common';
import { TournamentRegistrationInfo } from '@/components/domain/TournamentRegistrationInfo';
import { TournamentStatusBadge } from '@/components/domain/RoleBadge';
import { usePublicTournaments } from '@/hooks/useDomainData';
import { formatDate } from '@/lib/format';

export function TournamentsPage() {
  const { data, loading, error } = usePublicTournaments();

  return (
    <div>
      <PageHeader
        eyebrow="Public schedule"
        title="Tournaments"
        description="Browse every published event, check entry fees and live slot availability, then claim your place."
        actions={<Link to="/register" className="btn btn-success"><Trophy size={16} /> Register for a tournament</Link>}
      />

      {loading ? (
        <div className="glass glass-card card-flat"><LoadingBlock rows={3} /></div>
      ) : error ? (
        <div className="glass glass-card card-flat"><ErrorState message={error} /></div>
      ) : data.length === 0 ? (
        <div className="glass glass-card card-flat">
          <EmptyState icon={<Trophy size={26} />} title="Nothing published yet" description="Check back soon — organizers are preparing the next event." />
        </div>
      ) : (
        <div className="grid-3">
          {data.map((tournament) => (
            <div key={tournament.id} className="glass glass-card tournament-card">
              <div className="row-between">
                <TournamentStatusBadge status={tournament.status} />
                <span className="badge">{tournament.format || 'Tournament'}</span>
              </div>
              <Link to={`/tournaments/${tournament.id}`} className="tournament-card-title">
                <h3 style={{ margin: 0 }}>{tournament.name}</h3>
              </Link>
              <p style={{ margin: 0, fontSize: '0.88rem', minHeight: 44 }}>{tournament.description || 'No description provided.'}</p>
              <div className="stack" style={{ gap: 8, fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                <span className="row"><CalendarDays size={15} /> {formatDate(tournament.startDate)} — {formatDate(tournament.endDate)}</span>
                <span className="row"><MapPin size={15} /> {tournament.location || 'Location TBA'}</span>
              </div>
              <TournamentRegistrationInfo tournament={tournament} compact />
              <Link to={`/tournaments/${tournament.id}`} className="link-button row tournament-details-link">
                Tournament details <ArrowRight size={14} />
              </Link>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
