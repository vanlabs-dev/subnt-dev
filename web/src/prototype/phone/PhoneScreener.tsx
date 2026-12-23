// PROTOTYPE, throwaway (issue #30). The phone screener, variant G as picked by the owner on 2026-12-23
// (all variants: branch prototype/phone-variants). A sticky four-way quadrant switch with each count, over
// one full-width list of large rows: name and move on top, a 30-day chart the full screen width under it,
// the last 7 days in colour. Swipe the list sideways to move between quadrants; it tracks the finger and
// rubber-bands at the first and last quadrant. No market map on a phone: it was too crammed to read.
import { useEffect, useRef, useState } from 'react';
import { QUADRANT_LABEL, RED_LABEL, TURN, type MarketRow, type Quadrant, type UpAxis } from '../market';
import type { Pass } from '../types';
import type { Logos } from '../screener/Marks';
import { Spark, signed } from '../screener/Parts';
import { T } from '../screener/tokens';
import { HeadTools, Overlays, useOverlays } from './overlays';
import { AXIS_SHORT, Band, Fresh, Logo, QUAD_ORDER, QUAD_SUB, quadCounts, useBox, useScreen, type Screen } from './shared';
import { quadRows } from './lists';

const AXES: UpAxis[] = ['ch7', 'ch7LongsOut', 'flow7'];
const AXIS_BTN: Record<UpAxis, string> = { ch7: '7d price', ch7LongsOut: 'Longs out', flow7: 'Net flow 7d' };

function AxisPick({ sc }: { sc: Screen }) {
  return (
    <div className="ph-axes-pick" role="radiogroup" aria-label="Up axis">
      <span>Up</span>
      {AXES.map((a) => (
        <button key={a} type="button" role="radio" aria-checked={sc.up === a} className={sc.up === a ? 'is-on' : ''}
          disabled={a === 'flow7' && !sc.canFlow} onClick={() => sc.setUp(a)}>{AXIS_BTN[a]}</button>
      ))}
    </div>
  );
}

function BigRow({ row, logo, onOpen }: { row: MarketRow; logo: string | null; onOpen: (n: number) => void }) {
  const [ref, size] = useBox<HTMLSpanElement>();
  const s = row.s;
  const v = row.up;
  const tag = row.turns[0] ? <span className={`mm-chip is-${TURN[row.turns[0].kind].tone}`}>{TURN[row.turns[0].kind].label}</span>
    : row.reds[0] ? <span className="mm-chip is-red">{RED_LABEL[row.reds[0]]}</span> : null;
  return (
    <li>
      <button type="button" className="ph-big" onClick={() => onOpen(s.netuid)}>
        <span className="ph-big-top">
          <Logo n={s.netuid} src={logo} big />
          <span className="ph-big-name"><b>{s.name}</b><span>SN{s.netuid} · 30d {signed(row.across)}</span></span>
          <span className={`ph-badge is-lg ${v == null ? '' : v >= 0 ? 'is-up' : 'is-down'}`}>{signed(v)}</span>
        </span>
        <span className="ph-big-chart" ref={ref}>
          {size.w > 0 && <Spark points={s.history.daily.slice(-31)} tail={7} w={size.w} h={40} />}
        </span>
        {tag && <span className="ph-big-tag">{tag}</span>}
      </button>
    </li>
  );
}

export function PhoneScreener({ pass, logos }: { pass: Pass; logos: Logos }) {
  const sc = useScreen(pass);
  const ov = useOverlays();
  const [q, setQ] = useState<Quadrant>('turningUp');
  const counts = quadCounts(sc);
  const open = sc.open; // the subnet is a layer over this page, so the page keeps its scroll
  useEffect(() => {
    const html = document.documentElement;
    const prev = html.style.background;
    html.style.background = T.map;
    return () => { html.style.background = prev; };
  }, []);

  // ---------- swipe between quadrants ----------
  const pane = useRef<HTMLDivElement>(null);
  const switchRef = useRef<HTMLDivElement>(null);
  const g = useRef<{ x0: number; y0: number; t0: number; on: boolean | null; dx: number } | null>(null);
  const swiped = useRef(false);
  const busy = useRef(false);
  const i = QUAD_ORDER.indexOf(q);

  // keep the switch in view: if the page is scrolled past it, bring the list top up under the header
  const toListTop = () => {
    const sw = switchRef.current;
    if (!sw) return;
    const head = 52 + (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--ph-top')) || 0);
    const top = sw.getBoundingClientRect().top + window.scrollY - head;
    if (window.scrollY > top) window.scrollTo(0, top);
  };

  const go = (next: number, dir: 1 | -1) => {
    const el = pane.current;
    if (next < 0 || next > 3 || next === i || busy.current) return;
    if (!el || sc.reduced) { setQ(QUAD_ORDER[next]); toListTop(); return; }
    busy.current = true;
    const w = el.offsetWidth;
    el.style.transition = 'transform 160ms cubic-bezier(0.4, 0, 1, 1)';
    el.style.transform = `translateX(${-dir * w}px)`;
    window.setTimeout(() => {
      setQ(QUAD_ORDER[next]);
      toListTop();
      el.style.transition = 'none';
      el.style.transform = `translateX(${dir * w * 0.35}px)`;
      requestAnimationFrame(() => requestAnimationFrame(() => {
        el.style.transition = 'transform 280ms var(--mm-ease)';
        el.style.transform = '';
        busy.current = false;
      }));
    }, 160);
  };

  const onDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (busy.current || (e.pointerType === 'mouse' && e.button !== 0)) return;
    g.current = { x0: e.clientX, y0: e.clientY, t0: e.timeStamp, on: null, dx: 0 };
    swiped.current = false;
  };
  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = g.current, el = pane.current;
    if (!d || !el) return;
    const dx = e.clientX - d.x0, dy = e.clientY - d.y0;
    if (d.on === null) {
      if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.2) { d.on = true; el.setPointerCapture(e.pointerId); el.style.transition = 'none'; el.classList.add('is-swiping'); }
      else if (Math.abs(dy) > 10) { d.on = false; return; }
      else return;
    }
    if (!d.on) return;
    const edge = (dx > 0 && i === 0) || (dx < 0 && i === 3);
    d.dx = edge ? dx * 0.25 : dx; // rubber band past the first and last quadrant
    el.style.transform = `translateX(${d.dx}px)`;
  };
  const onUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = g.current, el = pane.current;
    g.current = null;
    if (!d || !el || !d.on) return;
    el.classList.remove('is-swiping');
    swiped.current = true;
    const v = d.dx / Math.max(1, e.timeStamp - d.t0); // px per ms
    const dir: 1 | -1 = d.dx < 0 ? 1 : -1;
    const next = i + dir;
    if ((Math.abs(d.dx) > el.offsetWidth * 0.25 || Math.abs(v) > 0.4) && next >= 0 && next <= 3) { go(next, dir); return; }
    el.style.transition = 'transform 280ms var(--mm-ease)';
    el.style.transform = '';
  };

  return (
    <div className="ph ph-g">
      <header className="ph-head is-sticky">
        <span className="ph-title"><b>Subnets</b><Fresh pass={pass} /></span>
        <HeadTools ov={ov} post={{ kind: 'quad', q }} />
      </header>
      <Band sc={sc} />
      <div className="ph-g-pick"><AxisPick sc={sc} /></div>

      <div className="ph-g-switch" role="tablist" aria-label="Quadrants, or swipe the list" ref={switchRef} style={{ '--i': i } as React.CSSProperties}>
        <span className="ph-g-ind" aria-hidden />
        {QUAD_ORDER.map((k, j) => (
          <button key={k} type="button" role="tab" aria-selected={q === k} className={`is-${k}${q === k ? ' is-on' : ''}`}
            onClick={() => go(j, j > i ? 1 : -1)}>
            <span>{QUADRANT_LABEL[k]}</span><b>{counts[k]}</b>
          </button>
        ))}
      </div>
      <div className="ph-g-pane" ref={pane} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
        onClickCapture={(e) => { if (swiped.current) { e.stopPropagation(); e.preventDefault(); swiped.current = false; } }}>
        <p className="ph-list-h">{QUAD_SUB[q]}. Biggest {AXIS_SHORT[sc.up]} move first. Swipe for the next quadrant.</p>
        <ul className="ph-rows">{quadRows(sc, q).map((r) => <BigRow key={r.s.netuid} row={r} logo={logos.src[r.s.netuid] ?? null} onOpen={open} />)}</ul>
      </div>

      <Overlays sc={sc} logos={logos} ov={ov} home="Subnets" />
    </div>
  );
}
