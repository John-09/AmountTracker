import { useCallback, useEffect, useRef, useState } from 'react';

interface AsyncDataState<T> {
  data: T;
  loading: boolean;
  error: Error | null;
  refresh: () => Promise<void>;
}

export function useAsyncData<T>(
  loader: () => Promise<T>,
  initialValue: T,
  dependencyKey: string | number,
): AsyncDataState<T> {
  const [data, setData] = useState(initialValue);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const loaderRef = useRef(loader);
  const requestId = useRef(0);

  useEffect(() => {
    loaderRef.current = loader;
  }, [loader]);

  const refresh = useCallback(async () => {
    const currentRequest = ++requestId.current;
    setLoading(true);
    setError(null);
    try {
      const next = await loaderRef.current();
      if (currentRequest === requestId.current) setData(next);
    } catch (caught) {
      if (currentRequest === requestId.current) {
        setError(caught instanceof Error ? caught : new Error('Something went wrong.'));
      }
    } finally {
      if (currentRequest === requestId.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timeout = setTimeout(() => void refresh(), 0);
    return () => {
      clearTimeout(timeout);
      requestId.current += 1;
    };
  }, [dependencyKey, refresh]);

  return { data, loading, error, refresh };
}
