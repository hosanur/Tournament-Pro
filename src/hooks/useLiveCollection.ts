import { useEffect, useRef, useState, type DependencyList } from 'react';
import type { Unsubscribe } from '@/services/database-service';

export type SubscribeList<T> = (
  onData: (rows: T[]) => void,
  onError?: (error: Error) => void,
) => Unsubscribe;

interface CollectionState<T> {
  data: T[];
  loading: boolean;
  error: string | null;
}

/** Reusable live Postgres subscription with automatic cleanup. */
export function useLiveCollection<T>(subscribe: SubscribeList<T>, deps: DependencyList = []): CollectionState<T> {
  const [state, setState] = useState<CollectionState<T>>({ data: [], loading: true, error: null });
  const subscribeRef = useRef(subscribe);
  subscribeRef.current = subscribe;

  useEffect(() => {
    setState((current) => ({ ...current, loading: true }));
    return subscribeRef.current(
      (data) => setState({ data, loading: false, error: null }),
      (error) => setState({ data: [], loading: false, error: error.message }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  return state;
}
