// PROTOTYPE, throwaway (issue #15). Variant H tiles around the map: Network instruments,
// Quadrant counts, Turning points, Red flags (heat column), Watchlist. Every item lights its dot.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { COLUMNS, fmt } from '../columns';
import { QUADRANT_LABEL, RED_LABEL, RED_RULES, TURN, type Market, type MarketRow, type Network, type Quadrant, type TurnKind } from '../market';
import type { Pass, Subnet } from '../types';
import { RedIcon, Spark, Spark7, Star, StatusMark, heat, sp, type Hot, type SetHot } from './VariantHParts';

type Common = { hot: Hot; setHot: SetHot; onOpen: (n: number, from?: HTMLElement) => void };
type Watch = { has: (n: number) => boolean; toggle: (n: number) => void; list: number[] };

// Tile with an optional rules face on the back ("Why?" flips it).
function Tile({ area, title, count, rules, children, className = '', extra }: {
  area: string; title: string; count?: ReactNode; rules?: { head: string; items: string[] }; children: ReactNode; className?: string; extra?: ReactNode;
}) {
  const [flip, setFlip] = useState(false);
  const head = (back: boolean) => (
    <header className="vh-tile-head">
      <h2>{title}{count != null && <span className="vh-count">{count}</span>}</h2>
      {extra}
      {rules && (
        <button type="button" className="vh-why" aria-expanded={flip} onClick={() => setFlip(!back)}>
          {back ? 'Done' : 'Why?'}
        </button>
      )}
    </header>
  );
  return (
    <section className={`vh-tile vh-a-${area} ${className} ${flip ? 'is-flipped' : ''}`} aria-label={title}>
      <div className="vh-face vh-front" inert={flip}>
        {head(false)}
        {children}
      </div>
      {rules && (
        <div className="vh-face vh-back" inert={!flip}>
          {head(true)}
          <p className="vh-rules-head">{rules.head}</p>
          <ul className="vh-rules">{rules.items.map((r) => <li key={r}>{r}</li>)}</ul>
        </div>
      )}
    </section>
  );
}

// Scroll a lit row into view inside its own list (never the page).
function useFollow(hot: Hot, list: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = list.current;
    if (!el || !hot || hot.src !== 'map' || hot.ids.size !== 1) return;
    const n = [...hot.ids][0];
    const row = el.querySelector<HTMLElement>(`[data-n="${n}"]`);
    if (!row) return;
    const top = row.offsetTop - el.offsetTop, bottom = top + row.offsetHeight;
    if (top < el.scrollTop || bottom > el.scrollTop + el.clientHeight) {
      el.scrollTo({ top: top - el.clientHeight / 2 + row.offsetHeight / 2, behavior: 'smooth' });
    }
  }, [hot, list]);
}

const lit = (hot: Hot, n: number) => (hot?.ids.has(n) ? 'is-hot' : hot ? 'is-dim' : '');

// ---------- Network ----------
function Gauge({ label, value, was, max = 40, state }: { label: string; value: number; was?: number; max?: number; state: ReactNode }) {
  const R = 34, C = Math.PI * R;
  const f = Math.min(1, value / max);
  const ang = (v: number) => Math.PI * (1 - Math.min(1, v / max));
  const wx = was != null ? 42 + R * Math.cos(ang(was)) : 0, wy = was != null ? 42 - R * Math.sin(ang(was)) : 0;
  return (
    <div className="vh-gauge">
      <svg viewBox="0 0 84 48" width="84" height="48" aria-hidden>
        <path className="vh-gauge-track" d={`M8,42 A${R},${R} 0 0 1 76,42`} />
        <path className="vh-gauge-val" d={`M8,42 A${R},${R} 0 0 1 76,42`} style={{ strokeDasharray: `${C}`, '--off': `${C * (1 - f)}`, '--c': `${C}` } as React.CSSProperties} />
        {was != null && <circle className="vh-gauge-was" cx={wx} cy={wy} r={2.6} />}
      </svg>
      <span className="vh-gauge-v">{+value.toFixed(1)}%</span>
      <span className="vh-gauge-l">{label}</span>
      {was != null && <span className="vh-gauge-was-t">was {+was.toFixed(1)}%</span>}
      <span className="vh-gauge-s">{state}</span>
    </div>
  );
}

const Pill = ({ on, children }: { on: boolean; children: ReactNode }) => (
  <span className={`vh-pill ${on ? 'is-on' : 'is-off'}`}><i aria-hidden />{children}<span className="vh-sr"> {on ? 'on' : 'off'}</span></span>
);

function SpecRing({ net }: { net: Network }) {
  // One status colour for the whole ring: the unreviewed count is not out of these segments.
  const n = COLUMNS.length;
  const R = 22, gap = 0.035;
  const segs = Array.from({ length: n }, (_, i) => {
    const a0 = (i / n) * Math.PI * 2 - Math.PI / 2 + gap, a1 = ((i + 1) / n) * Math.PI * 2 - Math.PI / 2 - gap;
    const p = (a: number) => `${(26 + R * Math.cos(a)).toFixed(2)},${(26 + R * Math.sin(a)).toFixed(2)}`;
    return <path key={i} d={`M${p(a0)}A${R},${R} 0 0 1 ${p(a1)}`} className={net.reviewed ? 'is-ok' : 'is-bad'} />;
  });
  return (
    <div className="vh-spec">
      <svg viewBox="0 0 52 52" width="52" height="52" className="vh-spec-ring" aria-hidden>{segs}</svg>
      <div className="vh-spec-t">
        <span className="vh-spec-k">Live spec</span>
        <span className="vh-spec-v">{net.spec}</span>
        <span className={`vh-spec-r ${net.reviewed ? 'is-ok' : 'is-bad'}`}>
          {net.reviewed ? `Reviewed` : `Reviewed ${net.reviewedSpec} · ${net.unreviewedCount} figures unreviewed`}
        </span>
      </div>
    </div>
  );
}

function capWas(pass: Pass, which: 'short' | 'long'): number | undefined {
  const c = pass.changes.find((x) => x.kind === 'parameterChanged' && x.detail.toLowerCase().startsWith(`${which} cap`));
  const o = c?.old != null ? parseFloat(c.old) : NaN;
  return Number.isNaN(o) ? undefined : o / 100;
}

export function NetworkTile({ net, pass }: { net: Network; pass: Pass }) {
  const used = net.subnetCount / net.subnetLimit;
  return (
    <Tile area="net" title="Network" className="vh-net">
      <div className="vh-net-top">
        <div className="vh-tao">
          <span className="vh-tao-v">${net.taoUsd?.toFixed(2) ?? '–'}<StatusMark fig={pass.strip.taoUsd} pass={pass} label="TAO price" /></span>
          <span className="vh-tao-k">TAO</span>
        </div>
        <div className={`vh-med ${(net.median7dPct ?? 0) >= 0 ? 'is-up' : 'is-down'}`}>
          <span className="vh-med-v">{sp(net.median7dPct)}<StatusMark fig={pass.strip.median7dPct} pass={pass} label="Median 7d change" /></span>
          <span className="vh-med-k">median 7d</span>
        </div>
      </div>
      <SpecRing net={net} />
      <div className="vh-gauges">
        <Gauge label="Short cap" value={net.shortCapPct} was={capWas(pass, 'short')} state={<Pill on={net.shortingOn}>Shorting</Pill>} />
        <Gauge label="Long cap" value={net.longCapPct} was={capWas(pass, 'long')}
          state={<><Pill on={net.plainLongsOn}>Plain</Pill><Pill on={net.buyLongsOn}>Buy</Pill></>} />
      </div>
      <div className="vh-gates">
        <Pill on={net.flowGateOn}>Flow gate</Pill>
        <Pill on={net.priceGateOn}>Price gate</Pill>
        <div className="vh-slots" aria-label={`${net.subnetCount} of ${net.subnetLimit} subnet slots used`}>
          <span className="vh-slots-t"><b>{net.subnetCount}</b>/{net.subnetLimit} subnets</span>
          <div className="vh-slots-bar"><span style={{ width: `${used * 100}%` }} /></div>
        </div>
      </div>
      {net.lastChange && (
        <p className="vh-last"><i aria-hidden />{net.lastChange.text}</p>
      )}
    </Tile>
  );
}

// ---------- Quadrant counts ----------
const QORDER: Quadrant[] = ['turningUp', 'strong', 'weak', 'turningDown'];

export function QuadTile({ m, hot, setHot, pin, setPin }: { m: Market; hot: Hot; setHot: SetHot; pin: Quadrant | null; setPin: (q: Quadrant | null) => void }) {
  const ids = (q: Quadrant) => m.rows.filter((r) => r.quadrant === q).map((r) => r.s.netuid);
  const unplotted = m.rows.filter((r) => !r.quadrant).length;
  const total = m.rows.length - unplotted;
  return (
    <Tile area="quad" title="Quadrants" className="vh-quad" extra={<span className="vh-quad-young">+{unplotted} young</span>}>
      <div className="vh-quad-grid">
        {QORDER.map((q) => {
          const list = ids(q);
          const on = pin === q || (hot?.src === 'tile' && hot.ids.size === list.length && list.every((n) => hot.ids.has(n)));
          return (
            <button key={q} type="button" className={`vh-qcell is-${q} ${on ? 'is-on' : ''}`} aria-pressed={pin === q}
              onPointerEnter={(e) => e.pointerType === 'mouse' && !pin && setHot(list, 'tile')}
              onPointerLeave={(e) => e.pointerType === 'mouse' && !pin && setHot(null)}
              onFocus={() => !pin && setHot(list, 'tile')} onBlur={() => !pin && setHot(null)}
              onClick={() => setPin(pin === q ? null : q)}>
              <span className="vh-qcell-n">{list.length}</span>
              <span className="vh-qcell-l">{QUADRANT_LABEL[q]}</span>
              <span className="vh-qcell-bar" style={{ width: `${(list.length / total) * 100}%` }} aria-hidden />
            </button>
          );
        })}
      </div>
    </Tile>
  );
}

// ---------- Turning points ----------
export function TurningTile({ m, hot, setHot, onOpen, w }: { m: Market } & Common & { w: Watch }) {
  const list = useRef<HTMLOListElement>(null);
  useFollow(hot, list);
  const kinds = Object.keys(TURN) as TurnKind[];
  return (
    <Tile area="turn" title="Turning points" count={m.turning.length} className="vh-turn"
      rules={{ head: 'A subnet 14 days or older shows here when any of these holds:', items: kinds.map((k) => `${TURN[k].label}: ${TURN[k].rule}`) }}>
      {m.turning.length === 0 && <p className="vh-quiet">No subnet meets a turning rule in this pass.</p>}
      <ol className="vh-turn-list" ref={list}>
        {m.turning.map((r) => {
          const t0 = TURN[r.turns[0].kind];
          return (
            <li key={r.s.netuid} data-n={r.s.netuid} className={`vh-trow ${lit(hot, r.s.netuid)}`}>
              <button type="button" className="vh-trow-btn"
                onPointerEnter={(e) => e.pointerType === 'mouse' && setHot([r.s.netuid], 'tile')}
                onPointerLeave={(e) => e.pointerType === 'mouse' && setHot(null)}
                onFocus={() => setHot([r.s.netuid], 'tile')} onBlur={() => setHot(null)}
                onClick={(e) => onOpen(r.s.netuid, e.currentTarget)}>
                <span className="vh-trow-name"><span className="vh-n">{r.s.netuid}</span>{r.s.name}</span>
                <span className="vh-trow-turns">
                  {r.turns.map((t) => (
                    <span key={t.kind} className={`vh-turnpill is-${TURN[t.kind].tone}`} title={`Rule: ${TURN[t.kind].rule}`}>
                      <svg viewBox="0 0 10 10" width="9" height="9" aria-hidden><path d={TURN[t.kind].tone === 'up' ? 'M1.5 7.5 5 3l3.5 4.5' : 'M1.5 2.5 5 7l3.5-4.5'} /></svg>
                      {TURN[t.kind].label}
                    </span>
                  ))}
                </span>
                <span className="vh-trow-detail">{r.turns.map((t) => t.detail).join(' · ')}</span>
                <span className="vh-trow-chart"><Spark s={r.s} w={92} h={34} tone={t0.tone} /></span>
              </button>
              <Star on={w.has(r.s.netuid)} onToggle={() => w.toggle(r.s.netuid)} name={r.s.name} className="vh-trow-star" />
            </li>
          );
        })}
      </ol>
    </Tile>
  );
}

// ---------- Red flags ----------
function ShortsMeter({ m, pass }: { m: Market; pass: Pass }) {
  const top = [...m.rows].filter((r) => r.s.cols.shortCapUsedPct.v != null)
    .sort((a, b) => (b.s.cols.shortCapUsedPct.v ?? 0) - (a.s.cols.shortCapUsedPct.v ?? 0)).slice(0, 3);
  const atCap = m.rows.filter((r) => r.reds.includes('shortsAtCap')).length;
  return (
    <div className={`vh-shorts ${atCap ? 'is-alert' : ''}`}>
      <div className="vh-shorts-head">
        <span>Short cap used</span>
        <b>{atCap ? `${atCap} at the cap` : 'None at the cap'}</b>
      </div>
      {top.map((r) => {
        const v = r.s.cols.shortCapUsedPct.v ?? 0;
        return (
          <div key={r.s.netuid} className={`vh-shorts-row ${v >= 90 ? 'is-cap' : ''}`}>
            <span className="vh-shorts-n">{r.s.netuid}</span>
            <span className="vh-shorts-bar"><span style={{ width: `${Math.min(100, v)}%` }} /><i aria-hidden /></span>
            <span className="vh-shorts-v">{fmt(v, 'pct').replace(/\.\d+%/, '%')}<StatusMark fig={r.s.cols.shortCapUsedPct} pass={pass} label={`SN${r.s.netuid} short cap used`} /></span>
          </div>
        );
      })}
    </div>
  );
}

export function RedTile({ m, pass, hot, setHot, onOpen, w }: { m: Market; pass: Pass } & Common & { w: Watch }) {
  const list = useRef<HTMLOListElement>(null);
  const [all, setAll] = useState(false);
  useFollow(hot, list);
  return (
    <Tile area="red" title="Red flags" count={m.redList.length} className={`vh-red ${all ? 'is-all' : ''}`}
      rules={{ head: 'Red signals, each counted once:', items: RED_RULES }}>
      <ShortsMeter m={m} pass={pass} />
      <ol className="vh-red-list" ref={list}>
        {m.redList.map((r) => (
          <li key={r.s.netuid} data-n={r.s.netuid} className={`vh-rrow ${lit(hot, r.s.netuid)}`}>
            <button type="button" className="vh-rrow-btn"
              onPointerEnter={(e) => e.pointerType === 'mouse' && setHot([r.s.netuid], 'tile')}
              onPointerLeave={(e) => e.pointerType === 'mouse' && setHot(null)}
              onFocus={() => setHot([r.s.netuid], 'tile')} onBlur={() => setHot(null)}
              onClick={(e) => onOpen(r.s.netuid, e.currentTarget)}
              aria-label={`${r.s.netuid} ${r.s.name}: ${r.reds.length} red signals, ${r.reds.map((k) => RED_LABEL[k]).join(', ')}`}>
              <span className="vh-heat" style={{ '--h': heat(r.reds.length) } as React.CSSProperties}>{r.reds.length}</span>
              <span className="vh-rrow-name"><span className="vh-n">{r.s.netuid}</span>{r.s.name}</span>
              <span className="vh-rrow-icons">
                {r.reds.map((k) => (
                  <span key={k} className={`vh-redsig is-${k}`} title={RED_LABEL[k]}><RedIcon k={k} /><span className="vh-redsig-t">{RED_LABEL[k]}</span></span>
                ))}
              </span>
            </button>
            <Star on={w.has(r.s.netuid)} onToggle={() => w.toggle(r.s.netuid)} name={r.s.name} className="vh-rrow-star" />
          </li>
        ))}
      </ol>
      {m.redList.length > 8 && (
        <button type="button" className="vh-more" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${m.redList.length}`}</button>
      )}
    </Tile>
  );
}

// ---------- Watchlist ----------
export function WatchTile({ rows, hot, setHot, onOpen, w }: { rows: MarketRow[] } & Common & { w: Watch }) {
  const list = useRef<HTMLUListElement>(null);
  const items = w.list.map((n) => rows.find((r) => r.s.netuid === n)).filter((r): r is MarketRow => !!r);
  return (
    <Tile area="watch" title="Watchlist" count={items.length || undefined} className="vh-watch">
      {items.length === 0 ? (
        <div className="vh-watch-empty">
          <div className="vh-ghosts" aria-hidden><span /><span /><span /></div>
          <p><b>Star a subnet to pin it here.</b> Use ☆ on any row or in a subnet. Kept in this browser only.</p>
        </div>
      ) : (
        <ul className="vh-watch-list" ref={list}>
          {items.map((r) => <WatchCard key={r.s.netuid} r={r} hot={hot} setHot={setHot} onOpen={onOpen} w={w} />)}
        </ul>
      )}
    </Tile>
  );
}

function WatchCard({ r, hot, setHot, onOpen, w }: { r: MarketRow } & Common & { w: Watch }) {
  const s: Subnet = r.s;
  const ch = s.cols.ch7.v;
  return (
    <li className={`vh-wcard ${lit(hot, s.netuid)}`} data-n={s.netuid}>
      <button type="button" className="vh-wcard-btn"
        onPointerEnter={(e) => e.pointerType === 'mouse' && setHot([s.netuid], 'tile')}
        onPointerLeave={(e) => e.pointerType === 'mouse' && setHot(null)}
        onFocus={() => setHot([s.netuid], 'tile')} onBlur={() => setHot(null)}
        onClick={(e) => onOpen(s.netuid, e.currentTarget)}>
        <span className="vh-wcard-name"><span className="vh-n">{s.netuid}</span>{s.name}</span>
        <span className={`vh-wcard-ch ${(ch ?? 0) >= 0 ? 'is-up' : 'is-down'}`}>{sp(ch)}<small> 7d</small></span>
        <Spark7 s={s} h={34} />
        {(r.reds.length > 0 || r.turns.length > 0) && (
          <span className="vh-wcard-tags">
            {r.turns.length > 0 && <span className={`vh-tag is-${TURN[r.turns[0].kind].tone}`}>{TURN[r.turns[0].kind].label}</span>}
            {r.reds.length > 0 && <span className="vh-tag is-red" style={{ '--h': heat(r.reds.length) } as React.CSSProperties}>{r.reds.length} red</span>}
          </span>
        )}
      </button>
      <Star on onToggle={() => w.toggle(s.netuid)} name={s.name} className="vh-wcard-star" />
    </li>
  );
}
