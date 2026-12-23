// PROTOTYPE, throwaway (issue #15). The "Map with rail" shell copied from Variant I: the market map fills
// the viewport, the network band sits flush on top, the rail flush on the right with Turning points, Red flags
// and the Watchlist. On a phone the rail is a bottom sheet with three snaps. Only the marks differ per variant.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { market, type UpAxis } from '../market';
import type { Pass } from '../types';
import { useWatchlist } from '../useWatchlist';
import './map-marks.css';
import { tokenVars } from './tokens';
import { NetworkBand } from './Band';
import { MarketMap, type Rect } from './Map';
import { RailLists, searchRows, type Tab } from './Rail';
import { SubnetView } from './Subnet';
import type { Logos, MarkRenderer } from './Marks';

type Snap = 'peek' | 'half' | 'full';
const RAIL = 384;
const RAIL_WIDE = 560;
const BAND_PHONE = 58;
const MAP_TOP_DESK = 96; // band (56) plus the up-axis strip
const MAP_TOP_PHONE = BAND_PHONE + 34;
const SHEET_MAX = 1024; // tablets and small laptops get the phone layout: full-width map, rail as a sheet
const PEEK = 150; // handle + tabs + room for the variant switcher

function readSn(): number | null {
  const v = new URLSearchParams(location.search).get('sn');
  return v != null && /^\d+$/.test(v) ? Number(v) : null;
}

// issue #22: ?up=flow puts Net flow 7d on the up axis, ?up=longsout the Longs-out price, so tabs show each axis on one pass
const UP_PARAM: Record<UpAxis, string | null> = { ch7: null, ch7LongsOut: 'longsout', flow7: 'flow' };
function readUp(): UpAxis {
  const q = new URLSearchParams(location.search).get('up');
  return (Object.keys(UP_PARAM) as UpAxis[]).find((k) => UP_PARAM[k] === q) ?? 'ch7';
}

function setUpUrl(up: UpAxis) {
  const url = new URL(location.href);
  const q = UP_PARAM[up];
  if (q == null) url.searchParams.delete('up'); else url.searchParams.set('up', q);
  history.replaceState(null, '', url);
}

function setSnUrl(n: number | null) {
  const url = new URL(location.href);
  if (n == null) url.searchParams.delete('sn'); else url.searchParams.set('sn', String(n));
  history.pushState(null, '', url);
}

const rubber = (over: number, dim: number) => (over * dim * 0.55) / (dim + 0.55 * Math.abs(over));

export function MapWithRail({ pass, marks, logos }: { pass: Pass; marks: MarkRenderer; logos: Logos }) {
  const canFlow = useMemo(() => pass.subnets.some((s) => s.cols.flow7.v != null), [pass]);
  const [upPick, setUpPick] = useState<UpAxis>(readUp);
  const up: UpAxis = canFlow || upPick !== 'flow7' ? upPick : 'ch7';
  const onUp = (a: UpAxis) => { setUpPick(a); setUpUrl(a); };
  const m = useMemo(() => market(pass, up), [pass, up]);
  const watch = useWatchlist();
  const [vp, setVp] = useState({ w: window.innerWidth, h: window.innerHeight });
  const phone = vp.w <= SHEET_MAX; // the sheet layout, not only phones
  const phoneRef = useRef(phone);
  phoneRef.current = phone;
  const reduced = useMemo(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches, []);
  const [sel, setSel] = useState<number | null>(readSn);
  const [tab, setTab] = useState<Tab>('turn');
  const [query, setQuery] = useState('');
  const [focusN, setFocusN] = useState<number | null>(null);
  const [snap, setSnap] = useState<Snap>(() => (readSn() != null ? 'full' : 'half'));
  const [kbd, setKbd] = useState(false);
  const prevSnap = useRef<Snap>('half');
  const opener = useRef<HTMLElement | null>(null);
  const opened = useRef(false); // false while the subnet shown came from the URL at load
  const searchRef = useRef<HTMLInputElement>(null);
  const hoverT = useRef(0);
  const unplotted = m.rows.filter((r) => !r.quadrant).length;

  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setVp((v) => (v.w === el.clientWidth && v.h === el.clientHeight ? v : { w: el.clientWidth, h: el.clientHeight })));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const onR = () => setVp({ w: window.innerWidth, h: window.innerHeight });
    const onPop = () => {
      const n = readSn();
      setSel(n);
      if (phoneRef.current) setSnap((s) => {
        if (n != null) { if (s !== 'full') prevSnap.current = s; return 'full'; }
        return s === 'full' ? prevSnap.current : s;
      });
    };
    window.addEventListener('resize', onR);
    window.addEventListener('popstate', onPop);
    return () => { window.removeEventListener('resize', onR); window.removeEventListener('popstate', onPop); };
  }, []);

  const onHover = useCallback((n: number | null) => {
    clearTimeout(hoverT.current);
    hoverT.current = window.setTimeout(() => setFocusN(n), n == null ? 320 : 110);
  }, []);

  const open = useCallback((n: number, el?: HTMLElement, viaKey = false) => {
    clearTimeout(hoverT.current);
    opener.current = el ?? null;
    opened.current = true;
    setKbd(viaKey);
    setFocusN(null);
    setSel(n);
    setSnUrl(n);
    if (phone) { setSnap((s) => { if (s !== 'full') prevSnap.current = s; return 'full'; }); }
  }, [phone]);

  const close = useCallback((restore = true) => {
    setSel(null);
    setSnUrl(null);
    if (phone) setSnap(prevSnap.current);
    if (restore) {
      const el = opener.current;
      requestAnimationFrame(() => (el && el.isConnected ? el : searchRef.current)?.focus({ preventScroll: false }));
    }
  }, [phone]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target;
      const typing = t instanceof Element && t.closest('input, textarea, select, [contenteditable="true"]');
      if (e.key === 'Escape' && sel != null) { e.preventDefault(); setKbd(true); close(); return; }
      if (e.key === '/' && !typing && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        if (sel != null) close(false);
        if (phone) setSnap((s) => (s === 'peek' ? 'half' : s));
        requestAnimationFrame(() => searchRef.current?.focus());
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sel, close, phone]);

  // ---------- layout rects for the map ----------
  const railW = sel != null ? Math.min(RAIL_WIDE, vp.w * 0.5) : RAIL;
  const snapY: Record<Snap, number> = { full: BAND_PHONE + 4, half: Math.round(vp.h * 0.5), peek: vp.h - PEEK };
  const refRect: Rect = phone
    ? { l: 0, t: MAP_TOP_PHONE, r: vp.w, b: snapY.half - 4 }
    : { l: 0, t: MAP_TOP_DESK, r: vp.w - RAIL - 24, b: vp.h - 64 }; // legend below, two or three rows
  const vis: Rect = phone
    ? (snap === 'full' ? refRect : { ...refRect, b: snapY[snap] - 4 })
    : { ...refRect, r: vp.w - railW - 24 };

  // ---------- sheet drag (phone) ----------
  const sheetRef = useRef<HTMLElement>(null);
  const drag = useRef<{ y0: number; off0: number; on: boolean; hist: { y: number; t: number }[] } | null>(null);
  const onSheetDown = (e: React.PointerEvent<HTMLElement>) => {
    if (!phone) return;
    const t = e.target as HTMLElement;
    if (!t.closest('[data-drag]') || t.closest('input')) return;
    drag.current = { y0: e.clientY, off0: snapY[snap], on: false, hist: [{ y: e.clientY, t: e.timeStamp }] };
  };
  const onSheetMove = (e: React.PointerEvent<HTMLElement>) => {
    const d = drag.current;
    const el = sheetRef.current;
    if (!d || !el) return;
    const dy = e.clientY - d.y0;
    if (!d.on) {
      if (Math.abs(dy) < 6) return;
      d.on = true;
      el.setPointerCapture(e.pointerId);
      el.classList.add('is-dragging');
    }
    d.hist.push({ y: e.clientY, t: e.timeStamp });
    if (d.hist.length > 6) d.hist.shift();
    let y = d.off0 + dy;
    if (y < snapY.full) y = snapY.full - rubber(snapY.full - y, vp.h);
    if (y > snapY.peek) y = snapY.peek + rubber(y - snapY.peek, vp.h);
    el.style.transform = `translateY(${y - snapY.full}px)`;
  };
  const onSheetUp = (e: React.PointerEvent<HTMLElement>) => {
    const d = drag.current;
    const el = sheetRef.current;
    drag.current = null;
    if (!d || !el || !d.on) return;
    el.classList.remove('is-dragging');
    const a = d.hist[0], b = d.hist[d.hist.length - 1];
    const v = b.t > a.t ? ((b.y - a.y) / (b.t - a.t)) * 1000 : 0; // px/s
    const y = d.off0 + (e.clientY - d.y0);
    const projected = y + (v / 1000) * 0.99 / (1 - 0.99);
    const order: Snap[] = sel != null ? ['full', 'half', 'peek'] : ['full', 'half', 'peek'];
    const next = order.reduce((best, s) => (Math.abs(snapY[s] - projected) < Math.abs(snapY[best] - projected) ? s : best), order[0]);
    el.style.transform = '';
    if (sel != null && next !== 'full') { close(false); setSnap(next); return; }
    setSnap(next);
  };

  const selRow = sel != null ? m.rows.find((r) => r.s.netuid === sel) : undefined;
  const isWatched = useCallback((n: number) => watch.has(n), [watch]);
  const act = useMemo(() => ({
    onOpen: (n: number, el: HTMLElement) => open(n, el, false),
    onHover,
  }), [open, onHover]);
  const tabName = { turn: 'Turning points', red: 'Red flags', change: 'Changes', watch: 'Watchlist' }[tab];

  return (
    <div
      ref={rootRef}
      className={`mm${phone ? ' is-phone' : ''}${reduced ? ' is-reduced' : ''}`}
      style={tokenVars}
      onPointerDown={() => { if (kbd) setKbd(false); }}
      onPointerMove={(e) => { if (kbd && e.pointerType === 'mouse') setKbd(false); }}
    >
      <MarketMap
        pass={pass}
        rows={m.rows}
        refRect={refRect}
        vis={vis}
        phone={phone}
        reduced={reduced || kbd}
        focusN={focusN}
        selN={selRow?.quadrant ? sel : null}
        isWatched={isWatched}
        onOpen={(n) => open(n)}
        unplotted={unplotted}
        up={up}
        canFlow={canFlow}
        onAxis={onUp}
        marks={marks}
        logos={logos}
      />

      <NetworkBand net={m.network} pass={pass} rows={m.rows} />

      <aside
        ref={sheetRef}
        className={`mm-rail${sel != null ? ' is-wide' : ''}${phone ? ` is-sheet is-${snap}` : ''}`}
        style={phone
          ? { transform: `translateY(${snapY[snap] - snapY.full}px)`, top: snapY.full, height: vp.h - snapY.full, '--mm-hidden': `${snapY[snap] - snapY.full}px` } as React.CSSProperties
          : { width: railW }}
        aria-label={sel != null ? 'Subnet view' : 'Market lists'}
        onPointerDown={onSheetDown}
        onPointerMove={onSheetMove}
        onPointerUp={onSheetUp}
        onPointerCancel={onSheetUp}
      >
        {phone && (
          <button
            type="button"
            className="mm-grab"
            data-drag
            aria-label={`Sheet ${snap === 'peek' ? 'lowered' : snap === 'half' ? 'half open' : 'fully open'}; tap to change`}
            onClick={() => setSnap(snap === 'peek' ? 'half' : snap === 'half' ? 'full' : 'peek')}
          >
            <i />
          </button>
        )}
        <div className="mm-rail-pane" hidden={sel != null}>
          <RailLists
            m={m}
            pass={pass}
            tab={tab}
            setTab={(t) => { setTab(t); if (phone && snap === 'peek') setSnap('half'); }}
            query={query}
            setQuery={setQuery}
            searchRef={searchRef}
            watch={watch}
            act={act}
            onEnter={() => { const f = searchRows(m, query)[0]; if (f) open(f.s.netuid, searchRef.current ?? undefined, true); }}
          />
        </div>
        {selRow && (
          <div className={`mm-rail-pane mm-sub-pane${kbd || reduced ? '' : ' is-anim'}`} key={selRow.s.netuid}>
            <SubnetView
              row={selRow}
              pass={pass}
              logo={logos.src[selRow.s.netuid] ?? null}
              starred={watch.has(selRow.s.netuid)}
              onStar={() => watch.toggle(selRow.s.netuid)}
              onClose={() => close()}
              backLabel={query ? 'Search' : tabName}
              focusBack={opened.current}
            />
          </div>
        )}
      </aside>
    </div>
  );
}
