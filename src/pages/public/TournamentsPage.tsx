import { Link } from 'react-router-dom';
import { CalendarDays, MapPin, Trophy } from 'lucide-react';
import { EmptyState, ErrorState, LoadingBlock } from '@/components/ui/Feedback';
import { PageHeader } from '@/components/ui/common';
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
        description="Browse every published event and follow the action as it unfolds."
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
            <Link
              key={tournament.id}
              to={`/tournaments/${tournament.id}`}
              className="glass glass-card"
              style={{ display: 'grid', gap: 14 }}
            >
              <div className="row-between">
                <TournamentStatusBadge status={tournament.status} />
                <span className="badge">{tournament.format || 'Tournament'}</span>
              </div>
              <h3 style={{ margin: 0 }}>{tournament.name}</h3>
              <p style={{ margin: 0, fontSize: '0.88rem', minHeight: 44 }}>{tournament.description || 'No description provided.'}</p>
              <div className="stack" style={{ gap: 8, fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                <span className="row"><CalendarDays size={15} /> {formatDate(tournament.startDate)} — {formatDate(tournament.endDate)}</span>
                <span className="row"><MapPin size={15} /> {tournament.location || 'Location TBA'}</span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
