// PROTOTYPE, throwaway (issue #15). Round 3 watchlist (favorites): a set of netuids kept in this
// browser only. No wallet, no account, no server. Shared by variants G, H and I under one key.
import { useCallback, useEffect, useState } from 'react';

const KEY = 'proto-watchlist';

export function useWatchlist() {
  const [list, setList] = useState<number[]>(() => {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) return JSON.parse(raw) as number[];
    } catch { /* ignore */ }
    return [];
  });

  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify(list));
  }, [list]);

  const has = useCallback((n: number) => list.includes(n), [list]);
  const toggle = useCallback((n: number) => setList((l) => (l.includes(n) ? l.filter((x) => x !== n) : [...l, n])), []);

  return { list, has, toggle };
}
