import { useState, useEffect, Dispatch, SetStateAction } from 'react';

const CACHE_PREFIX = 'polatools_cache_v1:';

export function readToolCache<T>(key: string, fallback: T): T {
  try {
    if (typeof window === 'undefined') return fallback;
    const raw = window.localStorage.getItem(CACHE_PREFIX + key);
    if (raw === null) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function writeToolCache<T>(key: string, value: T): void {
  try {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(CACHE_PREFIX + key, JSON.stringify(value));
  } catch {
    // Ignore storage quota or serialization errors gracefully
  }
}

export function useCachedState<T>(
  key: string,
  initialValue: T
): [T, Dispatch<SetStateAction<T>>] {
  const [state, setState] = useState<T>(() => readToolCache<T>(key, initialValue));

  useEffect(() => {
    const timer = window.setTimeout(() => {
      writeToolCache(key, state);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [key, state]);

  return [state, setState];
}
