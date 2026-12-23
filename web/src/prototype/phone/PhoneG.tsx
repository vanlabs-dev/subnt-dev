// PROTOTYPE, throwaway (issue #30). Variant G, "Quadrant tabs, big rows": a sticky four-way switch with
// each quadrant's count, over one full-width list. Each row is large: name and move on top, a chart the
// full width of the screen under it (30 days, the last 7 in colour). One scrolling page, no grid.
// Owner, 2026-12-23: the 2x2 grid was cramped and read as a table.
import { useEffect, useState } from 'react';
import { QUADRANT_LABEL, RED_LABEL, TURN, type MarketRow, type Quadrant } from '../market';
import type { Pass } from '../types';
import type { Logos } from '../screener/Marks';
import { Spark, signed } from '../screener/Parts';
import { T } from '../screener/tokens';
import { HeadTools, Overlays, useOverlays } from './overlays';
import { AXIS_SHORT, Band, Fresh, Logo, QUAD_ORDER, QUAD_SUB, quadCounts, useBox, useScreen } from './shared';
import { quadRows } from './tiles';
import { AxisPick } from './PhoneF';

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

export function PhoneG({ pass, logos }: { pass: Pass; logos: Logos }) {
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

  return (
    <div className="ph ph-c is-doc">
      <header className="ph-head is-sticky">
        <span className="ph-title"><b>Subnets</b><Fresh pass={pass} /></span>
        <HeadTools ov={ov} post={{ kind: 'quad', q }} />
      </header>
      <Band sc={sc} />
      <div className="ph-g-pick"><AxisPick sc={sc} /></div>

      <div className="ph-g-switch" role="tablist" aria-label="Quadrants">
        {QUAD_ORDER.map((k) => (
          <button key={k} type="button" role="tab" aria-selected={q === k} className={`is-${k}${q === k ? ' is-on' : ''}`}
            onClick={() => { setQ(k); window.scrollTo({ top: 0, behavior: 'auto' }); }}>
            <span>{QUADRANT_LABEL[k]}</span><b>{counts[k]}</b>
          </button>
        ))}
      </div>
      <p className="ph-list-h">{QUAD_SUB[q]}. Biggest {AXIS_SHORT[sc.up]} move first.</p>
      <ul className="ph-rows">{quadRows(sc, q).map((r) => <BigRow key={r.s.netuid} row={r} logo={logos.src[r.s.netuid] ?? null} onOpen={open} />)}</ul>

      <Overlays sc={sc} logos={logos} ov={ov} home="Subnets" />
    </div>
  );
}
