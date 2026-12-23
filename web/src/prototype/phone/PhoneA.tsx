// PROTOTYPE, throwaway (issue #30). Variant A, "Map first": the map takes about three quarters of the
// screen. The lists rest in a low sheet that shows only its tabs; drag or tap a tab to raise it. The up
// axis is a bar at the bottom in thumb reach, each button carrying the market median for its axis.
// A subnet opens as a layer that slides up over the map; drag its header down or tap Back to close.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { UpAxis } from '../market';
import type { Pass } from '../types';
import type { Logos } from '../screener/Marks';
import { signed } from '../screener/Parts';
import { RailLists, searchRows, type Tab } from '../screener/Rail';
import { PhoneSubnet, type Period } from './PhoneSubnet';
import { Post, type PostWhat } from './Post';
import { AXIS_SHORT, Band, Fresh, IconSearch, IconShare, MapBox, useScreen } from './shared';

const AXES: UpAxis[] = ['ch7', 'ch7LongsOut', 'flow7'];
const AXIS_BTN: Record<UpAxis, string> = { ch7: '7d price', ch7LongsOut: 'Longs out', flow7: 'Net flow 7d' };
const AXIS_SUB: Record<UpAxis, string> = { ch7: '', ch7LongsOut: '7d price', flow7: '% of pool' };

export function PhoneA({ pass, logos }: { pass: Pass; logos: Logos }) {
  const sc = useScreen(pass);
  const [full, setFull] = useState(false);
  const [tab, setTab] = useState<Tab>('turn');
  const [query, setQuery] = useState('');
  const [period, setPeriod] = useState<Period>('7D');
  const [post, setPost] = useState<PostWhat | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const sheetRef = useRef<HTMLElement>(null);
  const subRef = useRef<HTMLDivElement>(null);
  const act = useMemo(() => ({ onOpen: (n: number) => sc.open(n), onHover: () => {} }), [sc.open]);

  // ---------- sheet drag: two rests, peek and full ----------
  const drag = useRef<{ y0: number; t0: number; on: boolean; full: boolean } | null>(null);
  const onDown = (e: React.PointerEvent<HTMLElement>) => {
    const t = e.target as HTMLElement;
    if (!t.closest('[data-drag]') || t.closest('input')) return;
    drag.current = { y0: e.clientY, t0: e.timeStamp, on: false, full };
  };
  const onMove = (e: React.PointerEvent<HTMLElement>) => {
    const d = drag.current, el = sheetRef.current;
    if (!d || !el) return;
    const dy = e.clientY - d.y0;
    if (!d.on) {
      if (Math.abs(dy) < 6) return;
      d.on = true;
      el.setPointerCapture(e.pointerId);
      el.classList.add('is-dragging');
    }
    const travel = el.offsetHeight - PEEK;
    const base = d.full ? 0 : travel;
    el.style.transform = `translateY(${Math.min(travel + 40, Math.max(-20, base + dy))}px)`;
  };
  const onUp = (e: React.PointerEvent<HTMLElement>) => {
    const d = drag.current, el = sheetRef.current;
    drag.current = null;
    if (!d || !el || !d.on) return;
    el.classList.remove('is-dragging');
    el.style.transform = '';
    const dy = e.clientY - d.y0;
    const v = dy / Math.max(1, e.timeStamp - d.t0); // px per ms
    if (Math.abs(v) > 0.4) setFull(v < 0);
    else setFull(d.full ? dy < el.offsetHeight * 0.25 : -dy > el.offsetHeight * 0.25);
  };

  // ---------- subnet layer drag down to close ----------
  const sdrag = useRef<{ y0: number; t0: number; on: boolean } | null>(null);
  const onSubDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const t = e.target as HTMLElement;
    if (!t.closest('[data-drag]') || t.closest('button')) return;
    sdrag.current = { y0: e.clientY, t0: e.timeStamp, on: false };
  };
  const onSubMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = sdrag.current, el = subRef.current;
    if (!d || !el) return;
    const dy = Math.max(0, e.clientY - d.y0);
    if (!d.on) { if (dy < 6) return; d.on = true; el.setPointerCapture(e.pointerId); el.classList.add('is-dragging'); }
    el.style.transform = `translateY(${dy}px)`;
  };
  const onSubUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = sdrag.current, el = subRef.current;
    sdrag.current = null;
    if (!d || !el || !d.on) return;
    el.classList.remove('is-dragging');
    const dy = e.clientY - d.y0;
    const v = dy / Math.max(1, e.timeStamp - d.t0);
    el.style.transform = '';
    if (dy > el.offsetHeight * 0.25 || v > 0.4) sc.close();
  };

  // A subnet opened from the sheet leaves the sheet where it was; Escape closes the top layer
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (post) setPost(null); else if (sc.sel != null) sc.close(); else if (full) setFull(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [post, sc, full]);

  // keep the last subnet drawn while the layer slides away
  const last = useRef(sc.row);
  if (sc.row) last.current = sc.row;
  const shown = sc.row ?? last.current;

  const openSearch = () => { setFull(true); requestAnimationFrame(() => searchRef.current?.focus()); };

  return (
    <div className="ph ph-a">
      <header className="ph-head">
        <span className="ph-title"><b>Subnets</b><Fresh pass={pass} /></span>
        <button type="button" className="ph-icon" aria-label="Search subnets" onClick={openSearch}><IconSearch /></button>
        <button type="button" className="ph-icon" aria-label="Post view of the map" onClick={() => setPost({ kind: 'map' })}><IconShare /></button>
      </header>

      <Band sc={sc} className="ph-a-band" />
      <div className="ph-a-map">
        <MapBox sc={sc} logos={logos} strip={false} top={36} />
        <span className="ph-a-axis" aria-hidden>Up: {AXIS_SHORT[sc.up]}</span>
      </div>

      <aside
        ref={sheetRef}
        className={`ph-a-sheet${full ? ' is-full' : ''}`}
        aria-label="Market lists"
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
      >
        <button type="button" className="ph-grab" data-drag aria-label={full ? 'Lower the lists' : 'Raise the lists'} onClick={() => setFull(!full)}><i /></button>
        <RailLists
          m={sc.m} pass={pass} tab={tab}
          setTab={(t) => { setTab(t); setFull(true); }}
          query={query} setQuery={setQuery} searchRef={searchRef} watch={sc.watch} act={act}
          onEnter={() => { const f = searchRows(sc.m, query)[0]; if (f) sc.open(f.s.netuid); }}
        />
      </aside>

      <nav className="ph-a-bar" role="radiogroup" aria-label="Up axis of the map">
        {AXES.map((a) => {
          const off = a === 'flow7' && !sc.canFlow;
          // only the 7d median is a pass figure (strip.median7dPct); the other buttons carry plain words
          const v = a === 'ch7' ? pass.strip.median7dPct.v : null;
          return (
            <button key={a} type="button" role="radio" aria-checked={sc.up === a} className={sc.up === a ? 'is-on' : ''} disabled={off} onClick={() => sc.setUp(a)}>
              <span>{AXIS_BTN[a]}</span>
              <b className={v == null ? '' : v >= 0 ? 'is-up' : 'is-down'}>{off ? 'not yet' : a === 'ch7' ? `median ${signed(v)}` : AXIS_SUB[a]}</b>
            </button>
          );
        })}
      </nav>

      <div
        ref={subRef}
        className={`ph-a-layer${sc.row ? ' is-open' : ''}`}
        aria-hidden={!sc.row}
        onPointerDown={onSubDown} onPointerMove={onSubMove} onPointerUp={onSubUp} onPointerCancel={onSubUp}
      >
        {shown && (
          <PhoneSubnet
            key={shown.s.netuid}
            row={shown} pass={pass} logo={logos.src[shown.s.netuid] ?? null}
            starred={sc.watch.has(shown.s.netuid)} onStar={() => sc.watch.toggle(shown.s.netuid)}
            onBack={sc.close} backLabel="Map" onPost={() => setPost({ kind: 'subnet', n: shown.s.netuid, period })}
            period={period} setPeriod={setPeriod}
          />
        )}
      </div>

      {post && <Post what={post} sc={sc} logos={logos} onClose={() => setPost(null)} />}
    </div>
  );
}

const PEEK = 72;
