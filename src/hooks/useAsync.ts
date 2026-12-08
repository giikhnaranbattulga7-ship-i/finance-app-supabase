import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';

// Дэлгэц focus авах бүрд өгөгдлийг дахин ачаална (өөр дэлгэцээс засаад буцахад шинэчлэгдэнэ)
export function useFocusData<T>(loader: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Сүүлийн loader-ийг ref-д хадгална. deps өөрчлөгдөхөд л дахин ачаална.
  const loaderRef = useRef(loader);
  useEffect(() => { loaderRef.current = loader; });
  const depsKey = JSON.stringify(deps);

  const load = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      setData(await loaderRef.current());
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [depsKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useFocusEffect(useCallback(() => { load(); }, [load]));

  return { data, loading, refreshing, error, reload: load, refresh: () => load(true) };
}
