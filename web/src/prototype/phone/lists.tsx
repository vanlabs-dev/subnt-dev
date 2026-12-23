// PROTOTYPE, throwaway (issue #30). A quadrant's rows, and a full list page (watchlist, search).
import type { MarketRow, Quadrant } from '../market';
import type { Logos } from '../screener/Marks';
import { IconBack, Row, type RowMode, type Screen } from './shared';

// biggest 7d moves first, so each tile leads with what moved most
export function quadRows(sc: Screen, q: Quadrant): MarketRow[] {
  return sc.m.rows.filter((r) => r.quadrant === q).sort((a, b) => Math.abs(b.up ?? 0) - Math.abs(a.up ?? 0));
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
