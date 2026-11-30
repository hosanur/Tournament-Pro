import { useEffect, useState } from 'react';
import type {
  Area,
  Fixture,
  Match,
  MatchEvent,
  MatchStatistics,
  Organizer,
  PaymentRecord,
  Player,
  Registration,
  Team,
  Tournament,
} from '@/types';
import {
  subscribeToAllPaymentRecords,
  subscribeToAllRegistrations,
  subscribeToAllTournaments,
  subscribeToAreas,
  subscribeToOrganizers,
  subscribeToAnnouncements,
  subscribeToAuditLogs,
  subscribeToFixtures,
  subscribeToInvitations,
  subscribeToMatch,
  subscribeToMatchEvents,
  subscribeToMatches,
  subscribeToMatchStatistics,
  subscribeToMyRegistrations,
  subscribeToPlayers,
  subscribeToRegistration,
  subscribeToTournamentRegistrations,
  subscribeToPublicTournaments,
  subscribeToSiteContent,
  subscribeToTeams,
  subscribeToTournament,
  subscribeToTournamentFixtures,
  subscribeToTournamentMatches,
  subscribeToTournamentPaymentRecords,
  subscribeToTournamentPlayers,
  subscribeToTournamentTeams,
  subscribeToUsers,
} from '@/services/database-service';
import { useLiveCollection } from './useLiveCollection';

export const useUsers = () => useLiveCollection(subscribeToUsers);
export const useInvitations = () => useLiveCollection(subscribeToInvitations);
export const useAreas = () => useLiveCollection<Area>(subscribeToAreas);
export const useOrganizers = () => useLiveCollection<Organizer>(subscribeToOrganizers);
export const useAllPaymentRecords = () => useLiveCollection<PaymentRecord>(subscribeToAllPaymentRecords);
export const usePublicTournaments = () => useLiveCollection(subscribeToPublicTournaments);
export const useAllTournaments = () => useLiveCollection(subscribeToAllTournaments);
export const useFixtures = () => useLiveCollection(subscribeToFixtures);
export const useMatches = () => useLiveCollection(subscribeToMatches);
export const useAuditLogs = () => useLiveCollection(subscribeToAuditLogs);
export const useTeams = () => useLiveCollection(subscribeToTeams);
export const usePlayers = () => useLiveCollection(subscribeToPlayers);
export const useAnnouncements = () => useLiveCollection(subscribeToAnnouncements);
export const useSiteContent = () => useLiveCollection(subscribeToSiteContent);
export const useAllRegistrations = () => useLiveCollection(subscribeToAllRegistrations);

export const useMyRegistrations = (userId: string | undefined) =>
  useLiveCollection<Registration>(
    (onData, onError) =>
      userId ? subscribeToMyRegistrations(userId, onData, onError) : () => {},
    [userId],
  );

export function useRegistration(id: string | undefined) {
  const [registration, setRegistration] = useState<Registration | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) {
      setRegistration(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    return subscribeToRegistration(
      id,
      (next) => {
        setRegistration(next);
        setLoading(false);
      },
      (nextError) => {
        setError(nextError.message);
        setLoading(false);
      },
    );
  }, [id]);

  return { registration, loading, error };
}

export function useTournament(id: string | undefined) {
  const [tournament, setTournament] = useState<Tournament | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) {
      setTournament(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    return subscribeToTournament(
      id,
      (next) => {
        setTournament(next);
        setLoading(false);
      },
      (nextError) => {
        setError(nextError.message);
        setLoading(false);
      },
    );
  }, [id]);

  return { tournament, loading, error };
}

export function useMatch(id: string | undefined) {
  const [match, setMatch] = useState<Match | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) {
      setMatch(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    return subscribeToMatch(
      id,
      (next) => {
        setMatch(next);
        setLoading(false);
      },
      (nextError) => {
        setError(nextError.message);
        setLoading(false);
      },
    );
  }, [id]);

  return { match, loading, error };
}

function useTournamentCollection<T>(
  id: string | undefined,
  subscribe: (tournamentId: string, onData: (rows: T[]) => void, onError?: (error: Error) => void) => () => void,
) {
  const [data, setData] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) {
      setData([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    return subscribe(
      id,
      (rows) => {
        setData(rows);
        setLoading(false);
      },
      (nextError) => {
        setData([]);
        setError(nextError.message);
        setLoading(false);
      },
    );
  }, [id, subscribe]);

  return { data, loading, error };
}

export const useTournamentFixtures = (id: string | undefined) =>
  useTournamentCollection<Fixture>(id, subscribeToTournamentFixtures);

export const useTournamentMatches = (id: string | undefined) =>
  useTournamentCollection<Match>(id, subscribeToTournamentMatches);

export const useTournamentTeams = (id: string | undefined) =>
  useTournamentCollection<Team>(id, subscribeToTournamentTeams);

export const useTournamentPlayers = (id: string | undefined) =>
  useTournamentCollection<Player>(id, subscribeToTournamentPlayers);

export const useTournamentRegistrations = (id: string | undefined) =>
  useTournamentCollection<Registration>(id, subscribeToTournamentRegistrations);

export const useTournamentPaymentRecords = (id: string | undefined) =>
  useTournamentCollection<PaymentRecord>(id, subscribeToTournamentPaymentRecords);

function useMatchCollection<T>(
  id: string | undefined,
  subscribe: (matchId: string, onData: (rows: T[]) => void, onError?: (error: Error) => void) => () => void,
) {
  const [data, setData] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) {
      setData([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    return subscribe(
      id,
      (rows) => {
        setData(rows);
        setLoading(false);
      },
      (nextError) => {
        setData([]);
        setError(nextError.message);
        setLoading(false);
      },
    );
  }, [id, subscribe]);

  return { data, loading, error };
}

export const useMatchEvents = (id: string | undefined) =>
  useMatchCollection<MatchEvent>(id, subscribeToMatchEvents);

export const useMatchStatistics = (id: string | undefined) =>
  useMatchCollection<MatchStatistics>(id, subscribeToMatchStatistics);
