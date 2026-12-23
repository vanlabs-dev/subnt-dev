// PROTOTYPE, throwaway (issue #30). Shared state and parts for the phone-first variants A, B and C.
// Layout lives in each variant; this file holds only state, the map box, the list row and icons.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { market, QUADRANT_LABEL, RED_LABEL, TURN, type MarketRow, type Quadrant, type UpAxis } from '../market';
import type { Pass } from '../types';
import { useWatchlist } from '../useWatchlist';
import { MarketMap } from '../screener/Map';
import { NetworkBand } from '../screener/Band';
import { MarksNotable } from '../screener/MarksNotable';
import type { Logos, MarkRenderer } from '../screener/Marks';
import { RiskPips, Spark, ago, priceText, signed } from '../screener/Parts';

// ---------- URL state: ?sn= opens a subnet, ?up= picks the up axis ----------
const UP_PARAM: Record<UpAxis, string | null> = { ch7: null, ch7LongsOut: 'longsout', flow7: 'flow' };
const readUp = (): UpAxis => {
  const q = new URLSearchParams(location.search).get('up');
  return (Object.keys(UP_PARAM) as UpAxis[]).find((k) => UP_PARAM[k] === q) ?? 'ch7';
};
const readSn = (): number | null => {
  const v = new URLSearchParams(location.search).get('sn');
  return v != null && /^\d+$/.test(v) ? Number(v) : null;
};

export type Screen = ReturnType<typeof useScreen>;

export function useScreen(pass: Pass) {
  const canFlow = useMemo(() => pass.subnets.some((s) => s.cols.flow7.v != null), [pass]);
  const [upPick, setUpPick] = useState<UpAxis>(readUp);
  const up: UpAxis = canFlow || upPick !== 'flow7' ? upPick : 'ch7';
  const m = useMemo(() => market(pass, up), [pass, up]);
  const watch = useWatchlist();
  const [sel, setSel] = useState<number | null>(readSn);
  const pushed = useRef(false); // true once this session pushed ?sn=, so Back can pop it
  const reduced = useMemo(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches, []);

  useEffect(() => {
    const onPop = () => { setSel(readSn()); setUpPick(readUp()); };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const setUp = useCallback((a: UpAxis) => {
    setUpPick(a);
    const url = new URL(location.href);
    const q = UP_PARAM[a];
    if (q == null) url.searchParams.delete('up'); else url.searchParams.set('up', q);
    history.replaceState(null, '', url);
  }, []);

  const open = useCallback((n: number) => {
    const url = new URL(location.href);
    url.searchParams.set('sn', String(n));
    if (readSn() != null) history.replaceState(null, '', url);
    else { history.pushState(null, '', url); pushed.current = true; }
    setSel(n);
  }, []);

  // Back pops the history entry this session pushed; a page opened on ?sn= (a link from X) drops the param instead
  const close = useCallback(() => {
    if (pushed.current) { pushed.current = false; history.back(); return; }
    const url = new URL(location.href);
    url.searchParams.delete('sn');
    history.replaceState(null, '', url);
    setSel(null);
  }, []);

  const row = sel != null ? m.rows.find((r) => r.s.netuid === sel) : undefined;
  const unplotted = m.rows.filter((r) => !r.quadrant).length;
  return { pass, m, up, setUp, canFlow, watch, sel, row, open, close, reduced, unplotted };
}

export const AXIS_SHORT: Record<UpAxis, string> = { ch7: '7d price', ch7LongsOut: '7d longs out', flow7: 'Net flow 7d' };
export const AXIS_LONG: Record<UpAxis, string> = { ch7: '7-day price change', ch7LongsOut: '7-day price change, longs out', flow7: 'Net flow over 7 days' };

export function passWhen(pass: Pass) {
  const d = new Date(pass.time);
  return d.toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }) + ' UTC';
}

// ---------- element size ----------
export function useBox<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize((s) => (s.w === el.clientWidth && s.h === el.clientHeight ? s : { w: el.clientWidth, h: el.clientHeight })));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
}

// ---------- the market map, sized to its box ----------
// top: room above the map for a tag or the axis strip; the watermark gets its own strip below the map
const MarksAllLogos: MarkRenderer = { ...MarksNotable, face: () => true, legend: 'Logos on every subnet' };

export function MapBox({ sc, logos, strip = true, controls = true, still = false, mark = true, top, className = '', zoom = null }: {
  sc: Screen; logos: Logos; strip?: boolean; controls?: boolean; still?: boolean; mark?: boolean; top?: number; className?: string;
  zoom?: Quadrant | null;
}) {
  const [ref, size] = useBox<HTMLDivElement>();
  const r = { l: 0, t: top ?? (strip ? 44 : 6), r: size.w, b: size.h - (mark ? 18 : 2) };
  const isWatched = useCallback((n: number) => sc.watch.has(n), [sc.watch]);
  return (
    <div ref={ref} className={`ph-mapbox${still ? ' is-still' : ''} ${className}`}>
      {size.w > 0 && size.h > 0 && (
        <MarketMap
          pass={sc.pass} rows={sc.m.rows} refRect={r} vis={r} phone reduced={sc.reduced}
          focusN={null} selN={sc.row?.quadrant ? sc.sel : null} isWatched={isWatched}
          onOpen={sc.open} unplotted={sc.unplotted} up={sc.up} canFlow={sc.canFlow} onAxis={sc.setUp}
          marks={zoom ? MarksAllLogos : MarksNotable} logos={logos} strip={strip} controls={controls} zoom={zoom} labelAll={!!zoom}
        />
      )}
      {mark && <span className="ph-water" aria-hidden>subnt.dev</span>}
    </div>
  );
}

// ---------- list row: Apple Stocks shape, square badge ----------
export type RowMode = 'turn' | 'red' | 'plain';

export function Row({ row, logo, mode, onOpen, wide }: { row: MarketRow; logo: string | null; mode: RowMode; onOpen: (n: number) => void; wide?: boolean }) {
  const s = row.s;
  const ch = s.cols.ch7.v;
  return (
    <li>
      <button type="button" className={`ph-row${wide ? ' is-wide' : ''}`} onClick={() => onOpen(s.netuid)}>
        <Logo n={s.netuid} src={logo} />
        <span className="ph-row-body">
          <span className="ph-row-name">{s.name}</span>
          <span className="ph-row-sub">
            <span className="ph-row-sn">SN{s.netuid}</span>
            {mode === 'turn' && row.turns[0] && <span className={`mm-chip is-${TURN[row.turns[0].kind].tone}`}>{TURN[row.turns[0].kind].label}</span>}
            {mode === 'red' && <><RiskPips n={row.reds.length} /><span className="ph-row-red">{RED_LABEL[row.reds[0]]}{row.reds.length > 1 ? ` +${row.reds.length - 1}` : ''}</span></>}
            {mode === 'plain' && <span className="ph-row-q">{row.quadrant ? QUADRANT_LABEL[row.quadrant] : 'Too young to plot'}</span>}
          </span>
        </span>
        <span className="ph-row-chart">{wide ? <Spark points={s.history.daily.slice(-31)} tail={7} w={104} h={34} /> : <Spark points={s.history.hourly} w={64} h={26} />}</span>
        <span className="ph-row-fig">
          <span className="ph-row-p">{priceText(s.cols.price.v)}</span>
          <span className={`ph-badge ${ch == null ? '' : ch >= 0 ? 'is-up' : 'is-down'}`}>{ch == null ? '–' : signed(ch)}</span>
        </span>
      </button>
    </li>
  );
}

export function Logo({ n, src, big }: { n: number; src: string | null; big?: boolean }) {
  return <span className={`ph-logo${big ? ' is-big' : ''}`} aria-hidden>{src ? <img src={src} alt="" /> : <span>{n}</span>}</span>;
}

export function Fresh({ pass }: { pass: Pass }) {
  const a = ago(pass.time);
  return <span className="ph-fresh">{a.text}</span>;
}

// ---------- icons, 20px grid, 1.5 stroke ----------
const I = ({ children }: { children: ReactNode }) => (
  <svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>{children}</svg>
);
export const IconShare = () => <I><path d="M10 12.5V3M6.5 6.5L10 3l3.5 3.5M5 9.5H4v7.5h12V9.5h-1" /></I>;
export const IconSearch = () => <I><circle cx="8.5" cy="8.5" r="5.5" /><path d="M13 13l4 4" /></I>;
export const IconBack = () => <I><path d="M12.5 4.5L7 10l5.5 5.5" /></I>;
export const IconClose = () => <I><path d="M5 5l10 10M15 5L5 15" /></I>;
export const IconMap = () => <I><path d="M3 3v14h14" /><circle cx="8" cy="11" r="1.6" /><circle cx="12.5" cy="7" r="2.2" /><circle cx="14" cy="13" r="1.2" /></I>;
export const IconMovers = () => <I><path d="M3 14l4.5-4.5 3 3L17 6" /><path d="M12.5 6H17v4.5" /></I>;
export const IconStar = () => <I><path d="M10 2.6l2.2 4.6 5 .7-3.6 3.5.9 5L10 14l-4.5 2.4.9-5L2.8 7.9l5-.7z" strokeLinejoin="round" /></I>;
export const IconExpand = () => <I><path d="M4 8V4h4M16 12v4h-4M4 4l4.5 4.5M16 16l-4.5-4.5" /></I>;

// The desktop network band (gates, caps, TAO price, median, spec review), scrolling sideways in its slot.
export function Band({ sc, className = '' }: { sc: Screen; className?: string }) {
  return <div className={`ph-band ${className}`}><NetworkBand net={sc.m.network} pass={sc.pass} rows={sc.m.rows} /></div>;
}

// ---------- quadrants on a phone (F, G, H) ----------
export const QUAD_ORDER: Quadrant[] = ['turningUp', 'strong', 'turningDown', 'weak'];
export const QUAD_SUB: Record<Quadrant, string> = {
  turningUp: 'Down over 30 days, up this week',
  strong: 'Up over 30 days and this week',
  turningDown: 'Up over 30 days, down this week',
  weak: 'Down over 30 days and this week',
};
const LOC: Record<Quadrant, [number, number]> = { turningUp: [0, 0], strong: [1, 0], weak: [0, 1], turningDown: [1, 1] };

// 2x2 locator in the map's own places; tap a cell to go there
export function Locator({ at, onPick, counts }: { at: Quadrant; onPick: (q: Quadrant) => void; counts?: Record<Quadrant, number> }) {
  return (
    <span className="ph-loc" role="group" aria-label="Quadrants">
      {(Object.keys(LOC) as Quadrant[]).map((q) => (
        <button key={q} type="button" className={`is-${q}${q === at ? ' is-on' : ''}`} style={{ gridColumn: LOC[q][0] + 1, gridRow: LOC[q][1] + 1 }}
          aria-pressed={q === at} aria-label={`${QUADRANT_LABEL[q]}${counts ? `, ${counts[q]} subnets` : ''}`} onClick={() => onPick(q)}>
          {counts && <span>{counts[q]}</span>}
        </button>
      ))}
    </span>
  );
}

export function quadCounts(sc: Screen): Record<Quadrant, number> {
  const c = { turningUp: 0, strong: 0, turningDown: 0, weak: 0 };
  for (const r of sc.m.rows) if (r.quadrant) c[r.quadrant]++;
  return c;
}
