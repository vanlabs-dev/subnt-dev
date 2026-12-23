// PROTOTYPE, throwaway (issue #30). Quadrant tiles and full list pages, shared by D, E and the post view.
import { useLayoutEffect, useRef, useState } from 'react';
import { QUADRANT_LABEL, type MarketRow, type Quadrant, type UpAxis } from '../market';
import type { Logos } from '../screener/Marks';
import { Spark, signed } from '../screener/Parts';
import { AXIS_SHORT, IconBack, Logo, Row, type RowMode, type Screen } from './shared';

const CELLS: Quadrant[] = ['turningUp', 'strong', 'weak', 'turningDown'];
const AXES: UpAxis[] = ['ch7', 'ch7LongsOut', 'flow7'];
const AXIS_BTN: Record<UpAxis, string> = { ch7: '7d price', ch7LongsOut: 'Longs out', flow7: 'Net flow 7d' };

// biggest 7d moves first, so each tile leads with what moved most
export function quadRows(sc: Screen, q: Quadrant): MarketRow[] {
  return sc.m.rows.filter((r) => r.quadrant === q).sort((a, b) => Math.abs(b.up ?? 0) - Math.abs(a.up ?? 0));
}

export function Tiles({ sc, logos, onTile, onOpen }: { sc: Screen; logos: Logos; onTile: (q: Quadrant) => void; onOpen: (n: number) => void }) {
  return (
    <section className="ph-tiles" aria-label={`Subnets by quadrant: 30-day price change across, ${AXIS_SHORT[sc.up]} up`}>
      <div className="ph-axes-pick" role="radiogroup" aria-label="Up axis">
        <span>Up</span>
        {AXES.map((a) => (
          <button key={a} type="button" role="radio" aria-checked={sc.up === a} className={sc.up === a ? 'is-on' : ''}
            disabled={a === 'flow7' && !sc.canFlow} onClick={() => sc.setUp(a)}>{AXIS_BTN[a]}</button>
        ))}
      </div>
      <div className="ph-tiles-grid">
        <span className="ph-tiles-y" aria-hidden>{AXIS_SHORT[sc.up]} ↑</span>
        {CELLS.map((q) => {
          const rows = quadRows(sc, q);
          return (
            <div key={q} className={`ph-tile is-${q}`}>
              <button type="button" className="ph-tile-head" onClick={() => onTile(q)} aria-label={`${QUADRANT_LABEL[q]}, ${rows.length} subnets, see all`}>
                <b>{QUADRANT_LABEL[q]}</b><span>{rows.length}</span><i aria-hidden>›</i>
              </button>
              <ul>
                {rows.slice(0, 3).map((r) => (
                  <li key={r.s.netuid}>
                    <button type="button" className="ph-tile-row" onClick={() => onOpen(r.s.netuid)}>
                      <Logo n={r.s.netuid} src={logos.src[r.s.netuid] ?? null} />
                      <span className="ph-tile-mid">
                        <span className="ph-tile-name">{r.s.name}</span>
                        <Spark points={r.s.history.hourly} w={56} h={14} />
                      </span>
                      <b className={(r.up ?? 0) >= 0 ? 'is-up' : 'is-down'}>{signed(r.up)}</b>
                    </button>
                  </li>
                ))}
                {!rows.length && <li className="ph-tile-none">None</li>}
              </ul>
            </div>
          );
        })}
        <span className="ph-tiles-x" aria-hidden>30d price change →</span>
      </div>
    </section>
  );
}

// a full list page: a quadrant, or a list's "see all"
export function ListPage({ title, sub, rows, logos, mode, onBack, onOpen, wide, children }: {
  title: string; sub: string; rows: MarketRow[]; logos: Logos; mode: RowMode; onBack: () => void; onOpen: (n: number) => void; wide?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <>
      <header className="ph-head is-sticky">
        <button type="button" className="ph-back" onClick={onBack}><IconBack />Back</button>
        <span className="ph-title"><b>{title}</b><span className="ph-fresh">{rows.length}</span></span>
      </header>
      {children}
      <p className="ph-list-h">{sub}</p>
      <ul className="ph-rows">{rows.map((r) => <Row key={r.s.netuid} row={r} logo={logos.src[r.s.netuid] ?? null} mode={mode} onOpen={onOpen} wide={wide} />)}</ul>
    </>
  );
}

// a sub-page inside the scrolling page: top on open, the old scroll spot on Back
export function useSubPage<T>() {
  const [page, setPage] = useState<T | null>(null);
  const y = useRef(0);
  const was = useRef<T | null>(null);
  useLayoutEffect(() => {
    if (page != null && was.current == null) window.scrollTo(0, 0);
    if (page == null && was.current != null) window.scrollTo(0, y.current);
    was.current = page;
  }, [page]);
  const show = (p: T | null) => { if (p != null && page == null) y.current = window.scrollY; setPage(p); };
  return [page, show] as const;
}

