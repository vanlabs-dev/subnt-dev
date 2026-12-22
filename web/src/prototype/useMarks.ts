// PROTOTYPE, throwaway (issue #15). The owner's hand-set Held / Watching marks, kept in the browser.
// Shared by variants D, E and F under one key, so marks survive a variant switch.
// With no saved marks, a demo set is seeded from the pass so the page has something to say.
import { useCallback, useEffect, useState } from 'react';
import { meetsBuy, RISK_FLAGS, type Mark, type Marks } from './signals';
import type { Pass } from './types';

const KEY = 'proto-marks';

function demoMarks(pass: Pass): Marks {
  const m: Marks = {};
  const subs = pass.subnets;
  const pick = (pred: (s: Pass['subnets'][number]) => boolean, n: number, mark: Mark) =>
    subs.filter((s) => !m[s.netuid] && pred(s)).slice(0, n).forEach((s) => (m[s.netuid] = mark));
  pick((s) => s.flags.some((f) => RISK_FLAGS.includes(f)), 1, 'held');
  pick((s) => (s.cols.gateMult.v ?? 1) < 0.9, 1, 'held');
  pick((s) => s.cols.flowRank.v != null && s.prev24h?.flowRank != null && s.cols.flowRank.v - s.prev24h.flowRank >= 20, 1, 'held');
  const calm = (s: Pass['subnets'][number]) => !s.flags.length && (s.cols.gateMult.v ?? 1) >= 0.95 && (s.cols.pruneRank.v ?? 99) > 10
    && !(s.cols.flowRank.v != null && s.prev24h?.flowRank != null && s.cols.flowRank.v - s.prev24h.flowRank >= 20)
    && !((s.cols.openShortsPct.v ?? 0) - (s.prev24h?.openShortsPct ?? 0) > 1);
  pick((s) => (s.cols.poolTao.v ?? 0) > 50000 && calm(s), 3, 'held');
  pick((s) => meetsBuy(s), 1, 'watching');
  pick((s) => !meetsBuy(s) && calm(s), 3, 'watching');
  return m;
}

export function useMarks(pass: Pass) {
  const [marks, setMarks] = useState<Marks>(() => {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) return JSON.parse(raw) as Marks;
    } catch { /* ignore */ }
    return demoMarks(pass);
  });

  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify(marks));
  }, [marks]);

  const setMark = useCallback((netuid: number, mark: Mark | null) => {
    setMarks((prev) => {
      const next = { ...prev };
      if (mark) next[netuid] = mark;
      else delete next[netuid];
      return next;
    });
  }, []);

  const resetDemo = useCallback(() => setMarks(demoMarks(pass)), [pass]);

  return { marks, setMark, resetDemo };
}
