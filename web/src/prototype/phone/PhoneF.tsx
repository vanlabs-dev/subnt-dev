// PROTOTYPE, throwaway (issue #30). Variant F, "Swipe one quadrant": each quadrant fills the screen as a
// card. Swipe left and right between the four; the 2x2 locator shows where you are and jumps on tap.
// Each card draws its subnets as bars of the up-axis move, biggest first: a chart, not a table.
// Owner, 2026-12-23: the 2x2 grid was cramped and read as a table.
import { useEffect, useRef, useState } from 'react';
import { QUADRANT_LABEL, type MarketRow, type Quadrant, type UpAxis } from '../market';
import type { Pass } from '../types';
import type { Logos } from '../screener/Marks';
import { signed } from '../screener/Parts';
import { HeadTools, Overlays, useOverlays } from './overlays';
import { AXIS_SHORT, Locator, Logo, QUAD_ORDER, QUAD_SUB, quadCounts, useScreen, type Screen } from './shared';
import { quadRows } from './tiles';

const AXES: UpAxis[] = ['ch7', 'ch7LongsOut', 'flow7'];
const AXIS_BTN: Record<UpAxis, string> = { ch7: '7d price', ch7LongsOut: 'Longs out', flow7: 'Net flow 7d' };

export function AxisPick({ sc }: { sc: Screen }) {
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

// one bar per subnet: length is the up-axis move on a shared scale, colour its sign; 30d sits under the name
export function Bars({ rows, logos, onOpen }: { rows: MarketRow[]; logos: Logos; onOpen: (n: number) => void }) {
  const max = Math.max(1, ...rows.map((r) => Math.abs(r.up ?? 0)));
  return (
    <ul className="ph-bars">
      {rows.map((r) => {
        const v = r.up ?? 0;
        return (
          <li key={r.s.netuid}>
            <button type="button" className="ph-bar" onClick={() => onOpen(r.s.netuid)}>
              <Logo n={r.s.netuid} src={logos.src[r.s.netuid] ?? null} />
              <span className="ph-bar-body">
                <span className="ph-bar-top"><b>{r.s.name}</b><span className={v >= 0 ? 'is-up' : 'is-down'}>{signed(r.up)}</span></span>
                <span className="ph-bar-track"><i className={v >= 0 ? 'is-up' : 'is-down'} style={{ width: `${Math.max(1.5, (Math.abs(v) / max) * 100)}%` }} /></span>
                <span className="ph-bar-sub">SN{r.s.netuid} · 30d {signed(r.across)}{r.reds.length ? <em> · {r.reds.length} red</em> : null}</span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

export function PhoneF({ pass, logos }: { pass: Pass; logos: Logos }) {
  const sc = useScreen(pass);
  const ov = useOverlays();
  const [at, setAt] = useState<Quadrant>('turningUp');
  const pager = useRef<HTMLDivElement>(null);
  const counts = quadCounts(sc);

  // the card in view sets the locator
  useEffect(() => {
    const el = pager.current;
    if (!el) return;
    const on = () => { const i = Math.round(el.scrollLeft / el.clientWidth); setAt(QUAD_ORDER[Math.max(0, Math.min(3, i))]); };
    el.addEventListener('scroll', on, { passive: true });
    return () => el.removeEventListener('scroll', on);
  }, []);
  const go = (q: Quadrant) => {
    const el = pager.current;
    if (el) el.scrollTo({ left: QUAD_ORDER.indexOf(q) * el.clientWidth, behavior: sc.reduced ? 'auto' : 'smooth' });
  };

  return (
    <div className="ph ph-f">
      <header className="ph-head">
        <span className="ph-title"><b>{QUADRANT_LABEL[at]}</b><span className="ph-fresh">{counts[at]}</span></span>
        <HeadTools ov={ov} post={{ kind: 'quad', q: at }} />
      </header>
      <div className="ph-f-bar">
        <Locator at={at} onPick={go} counts={counts} />
        <AxisPick sc={sc} />
      </div>
      <div className="ph-f-pager" ref={pager}>
        {QUAD_ORDER.map((q) => (
          <section key={q} className={`ph-f-card is-${q}`} aria-label={QUADRANT_LABEL[q]}>
            <p className="ph-f-sub">{QUAD_SUB[q]}. Bars are the {AXIS_SHORT[sc.up]} move, biggest first.</p>
            <Bars rows={quadRows(sc, q)} logos={logos} onOpen={sc.open} />
          </section>
        ))}
      </div>
      <Overlays sc={sc} logos={logos} ov={ov} home={QUADRANT_LABEL[at]} />
    </div>
  );
}
