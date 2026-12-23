// PROTOTYPE, throwaway (issue #15). Variant G front-page parts: icons, Turning points cards,
// Red flags rows, the Watchlist strip.
import { useState, type ReactNode } from 'react';
import { fmt } from '../columns';
import { RED_LABEL, RED_RULES, RISK_FLAGS, TURN, type MarketRow, type RedKind, type Turn, type TurnKind } from '../market';
import type { Pass, Subnet } from '../types';
import { Mark, Spark, TurnChart, toneOf, useWidth } from './VariantGCharts';

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const signed = (v: number | null) => fmt(v, 'signedPct');

export function heat(n: number) { return Math.min(3, n); }

// ---------- Icons ----------
const ICON: Record<RedKind, ReactNode> = {
  ownerShareHigh: <><circle cx="8" cy="8" r="5.5" /><path d="M8 8V2.5A5.5 5.5 0 0 1 13.5 8Z" fill="currentColor" /></>,
  ownerFreeAlphaHigh: <><circle cx="8" cy="8" r="5.5" /><path d="M8 8V2.5A5.5 5.5 0 0 1 13.5 8Z" fill="currentColor" /></>,
  gammaDiverted: <><path d="M3 13V8.5C3 6 5 4 7.5 4H13" /><path d="M10.5 1.5 13 4l-2.5 2.5" /><path d="M3 8.5h4" strokeDasharray="1.5 1.5" /></>,
  emissionBurnHigh: <path d="M8 14.5c-2.8 0-4.5-1.9-4.5-4.4 0-2.9 2.6-4.3 2.9-7.6 2.5 1.4 3.4 3.4 3.3 5.2.8-.4 1.3-1.3 1.4-2.2 1.2 1 1.9 2.8 1.9 4.6 0 2.5-2 4.4-5 4.4Z" />,
  emissionOff: <><path d="M8 1.8v5.4" /><path d="M4.4 4.2a5.2 5.2 0 1 0 7.2 0" /></>,
  transfersOff: <><path d="M2.5 5.5h10l-2.5-2.5" /><path d="M13.5 10.5h-10l2.5 2.5" /><path d="M2 14 14 2" /></>,
  contested: <><path d="M2 2l7 7M14 2 7 9" /><path d="M4 12l-2 2M12 12l2 2M5.5 10.5 3.5 12.5M10.5 10.5l2 2" /></>,
  shortsAtCap: <><path d="M2.5 3h11" strokeWidth="2" /><path d="M8 13.5V5.5M5 8.5l3-3 3 3" /></>,
  longHeld: <><path d="M8 13.5V3M5 6l3-3 3 3" /><path d="M3 13.5h10" strokeDasharray="1.5 1.5" /></>,
  pruneDanger: <><path d="M4 2h8M4 14h8M5 2c0 3 6 3.5 6 6s-6 3-6 6M11 2c0 3-6 3.5-6 6" /></>,
  gateCrossed: <><path d="M2 5h12" strokeDasharray="2 1.6" /><path d="M8 2v10M5 9l3 3 3-3" /></>,
  registrationOff: <circle cx="8" cy="8" r="3" />,
  nullConsensus: <circle cx="8" cy="8" r="3" />,
  newSubnet: <circle cx="8" cy="8" r="3" />,
};

export function RedIcon({ kind, size = 16 }: { kind: RedKind; size?: number }) {
  return (
    <svg className="vg-ico" width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" role="img" aria-label={RED_LABEL[kind]}>
      <title>{RED_LABEL[kind]}</title>
      {ICON[kind]}
    </svg>
  );
}

export function TurnGlyph({ kind }: { kind: TurnKind }) {
  const d = {
    turningUp: 'M2 4c3 0 4 7 7 7 2 0 3-3 5-6M11 4.5h3v3',
    turningDown: 'M2 12c3 0 4-7 7-7 2 0 3 3 5 6M11 11.5h3v-3',
    flowTurning: 'M3 13V3M3 3 1 5M3 3l2 2M8 13V7M13 13V5',
    gateOpening: 'M2 13V5h3v8M11 13V5h3v8M5 8h6',
    squeeze: 'M2 3h12M2 13h12M8 5v6M6 9l2 2 2-2',
  }[kind];
  return (
    <svg className="vg-ico" width={14} height={14} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} />
    </svg>
  );
}

export function Star({ on, onToggle, name }: { on: boolean; onToggle: () => void; name: string }) {
  return (
    <button
      type="button"
      className={`vg-star${on ? ' is-on' : ''}`}
      aria-pressed={on}
      aria-label={on ? `Remove ${name} from watchlist` : `Add ${name} to watchlist`}
      onClick={(e) => { e.stopPropagation(); onToggle(); }}
    >
      <svg width={16} height={16} viewBox="0 0 16 16" aria-hidden>
        <path d="M8 1.6l1.9 4 4.4.5-3.3 3 .9 4.3L8 11.2l-3.9 2.2.9-4.3-3.3-3 4.4-.5Z" strokeLinejoin="round" strokeWidth={1.4} stroke="currentColor" fill={on ? 'currentColor' : 'none'} />
      </svg>
    </button>
  );
}

export function HeatChip({ n }: { n: number }) {
  return <span className={`vg-heat vg-h${heat(n)}`} aria-label={plural(n, 'red signal')}>{n}</span>;
}

// "Why?" reveals the rule, one tap away.
export function Why({ children, label = 'Why?' }: { children: ReactNode; label?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <span className="vg-why">
      <button type="button" className="vg-why-btn" aria-expanded={open} onClick={(e) => { e.stopPropagation(); setOpen((o) => !o); }}>{open ? 'Hide rule' : label}</button>
      {open && <span className="vg-why-text" role="note">{children}</span>}
    </span>
  );
}

const SnName = ({ s }: { s: Subnet }) => (
  <span className="vg-name"><span className="vg-sn">SN{s.netuid}</span><span className="vg-name-t">{s.name}</span></span>
);

// ---------- Turning points ----------
function turnTone(k: TurnKind) { return TURN[k].tone; }

function TurnDetail({ t }: { t: Turn }) {
  const m = /(\d+) → (\d+)/.exec(t.detail);
  if (t.kind === 'flowTurning' && m) {
    return (
      <span className="vg-rank">
        <span className="vg-rank-lab">Flow rank</span>
        <span className="vg-rank-from">{m[1]}</span>
        <svg width={22} height={10} viewBox="0 0 22 10" aria-hidden><path d="M1 5h18M15 1.5 19 5l-4 3.5" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" /></svg>
        <span className="vg-rank-to">{m[2]}</span>
        <span className="vg-rank-lab">in 24h</span>
      </span>
    );
  }
  // turningUp/turningDown details repeat the 30d and 7d figures already shown
  if (t.kind === 'turningUp' || t.kind === 'turningDown') return null;
  return <span className="vg-turn-detail">{t.detail}</span>;
}

export function TurningCard({ r, i, pass, watch, onOpen }: {
  r: MarketRow; i: number; pass: Pass; watch: { has: (n: number) => boolean; toggle: (n: number) => void }; onOpen: (n: number, el: HTMLElement) => void;
}) {
  const s = r.s;
  const lead = r.turns[0];
  const tone = turnTone(lead.kind) === 'up' ? 'up' : 'down';
  const ch7 = s.cols.ch7, ch30 = s.cols.ch30;
  return (
    <article className={`vg-card vg-t-${tone}`} style={{ ['--i' as string]: i }} onClick={(e) => onOpen(s.netuid, e.currentTarget.querySelector('button.vg-open') as HTMLElement)}>
      <header className="vg-card-head">
        <div className="vg-card-pills">
          {r.turns.map((t) => (
            <span key={t.kind} className={`vg-tpill vg-t-${turnTone(t.kind)}`}><TurnGlyph kind={t.kind} />{TURN[t.kind].label}</span>
          ))}
        </div>
        <Star on={watch.has(s.netuid)} onToggle={() => watch.toggle(s.netuid)} name={s.name} />
      </header>
      <button type="button" className="vg-open" onClick={(e) => { e.stopPropagation(); onOpen(s.netuid, e.currentTarget); }}>
        <SnName s={s} />
      </button>
      <TurnChart s={s} tone={toneOf(ch7.v)} delay={300 + Math.min(i, 6) * 60} />
      <div className="vg-card-foot">
        <span className="vg-figs">
          <span className={`vg-fig vg-t-${toneOf(ch30.v)}`}><small>30d</small>{signed(ch30.v)}<Mark fig={ch30} spec={pass.spec} reviewedSpec={pass.reviewedSpec} /></span>
          <span className={`vg-fig vg-t-${toneOf(ch7.v)}`}><small>7d</small>{signed(ch7.v)}<Mark fig={ch7} spec={pass.spec} reviewedSpec={pass.reviewedSpec} /></span>
        </span>
        {r.turns.map((t) => <TurnDetail key={t.kind} t={t} />)}
        <Why>{r.turns.map((t) => <span key={t.kind} className="vg-rule"><b>{TURN[t.kind].label}:</b> {TURN[t.kind].rule}.</span>)}</Why>
      </div>
    </article>
  );
}

// ---------- Red flags ----------
export function redRule(k: RedKind): string {
  if (k === 'shortsAtCap') return RED_RULES[1];
  if (k === 'pruneDanger') return RED_RULES[2];
  if (k === 'gateCrossed') return RED_RULES[3];
  return RED_RULES[0];
}

export function RedKindBars({ rows, active, onPick }: { rows: MarketRow[]; active: RedKind | null; onPick: (k: RedKind | null) => void }) {
  const counts = new Map<RedKind, number>();
  rows.forEach((r) => r.reds.forEach((k) => counts.set(k, (counts.get(k) ?? 0) + 1)));
  const all: RedKind[] = [...RISK_FLAGS, 'shortsAtCap', 'pruneDanger', 'gateCrossed'];
  const max = Math.max(1, ...counts.values());
  return (
    <div className="vg-kinds" role="group" aria-label="Filter by red signal">
      {all.map((k) => {
        const n = counts.get(k) ?? 0;
        return (
          <button key={k} type="button" className={`vg-kind${active === k ? ' is-on' : ''}${n ? '' : ' is-zero'}`} aria-pressed={active === k} disabled={!n} onClick={() => onPick(active === k ? null : k)}>
            <RedIcon kind={k} size={14} />
            <span className="vg-kind-lab">{RED_LABEL[k]}</span>
            <span className="vg-kind-bar"><span style={{ width: `${(n / max) * 100}%` }} /></span>
            <span className="vg-kind-n">{n}</span>
          </button>
        );
      })}
    </div>
  );
}

export function RedRow({ r, i, pass, watch, onOpen }: { r: MarketRow; i: number; pass: Pass; watch: { has: (n: number) => boolean; toggle: (n: number) => void }; onOpen: (n: number, el: HTMLElement) => void }) {
  const s = r.s;
  const [ref, w] = useWidth<HTMLSpanElement>();
  return (
    <li className="vg-red" style={{ ['--i' as string]: i }} onClick={(e) => onOpen(s.netuid, e.currentTarget.querySelector('button.vg-open') as HTMLElement)}>
      <HeatChip n={r.reds.length} />
      <button type="button" className="vg-open" onClick={(e) => { e.stopPropagation(); onOpen(s.netuid, e.currentTarget); }}>
        <SnName s={s} />
      </button>
      <span className="vg-red-icons">
        {r.reds.map((k) => <span key={k} className="vg-red-ico" title={`${RED_LABEL[k]}. ${redRule(k)}`}><RedIcon kind={k} /><span className="vg-red-lab">{RED_LABEL[k]}</span></span>)}
      </span>
      <span ref={ref} className="vg-red-spark"><Spark points={s.history.hourly} w={w} h={26} tone={toneOf(s.cols.ch7.v)} /></span>
      <span className={`vg-red-ch vg-t-${toneOf(s.cols.ch7.v)}`}>{signed(s.cols.ch7.v) || '–'}<Mark fig={s.cols.ch7} spec={pass.spec} reviewedSpec={pass.reviewedSpec} /></span>
      <Star on={watch.has(s.netuid)} onToggle={() => watch.toggle(s.netuid)} name={s.name} />
    </li>
  );
}

// ---------- Watchlist ----------
export function WatchTile({ r, pass, watch, onOpen }: { r: MarketRow; pass: Pass; watch: { has: (n: number) => boolean; toggle: (n: number) => void }; onOpen: (n: number, el: HTMLElement) => void }) {
  const s = r.s;
  const ch7 = s.cols.ch7;
  const [ref, w] = useWidth<HTMLDivElement>();
  return (
    <li className={`vg-tile vg-t-${toneOf(ch7.v)}`} onClick={(e) => onOpen(s.netuid, e.currentTarget.querySelector('button.vg-open') as HTMLElement)}>
      <div className="vg-tile-head">
        <button type="button" className="vg-open" onClick={(e) => { e.stopPropagation(); onOpen(s.netuid, e.currentTarget); }}><SnName s={s} /></button>
        <Star on onToggle={() => watch.toggle(s.netuid)} name={s.name} />
      </div>
      <div className="vg-tile-fig">
        <span className="vg-tile-ch">{signed(ch7.v) || '–'}<Mark fig={ch7} spec={pass.spec} reviewedSpec={pass.reviewedSpec} /></span>
        <small>7d</small>
        {r.reds.length > 0 && <HeatChip n={r.reds.length} />}
        {r.turns.length > 0 && <span className={`vg-tdot vg-t-${TURN[r.turns[0].kind].tone}`} title={TURN[r.turns[0].kind].label}><TurnGlyph kind={r.turns[0].kind} /></span>}
      </div>
      <div ref={ref} className="vg-tile-spark"><Spark points={s.history.hourly} w={w} h={44} tone={toneOf(ch7.v)} /></div>
    </li>
  );
}
