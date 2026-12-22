// PROTOTYPE, throwaway (issue #15). Variant H shared bits: linked highlight type, sparkline,
// status mark, star, red signal icons, heat colours.
import { useState } from 'react';
import { STATUS_TEXT, fmt, statusNote } from '../columns';
import type { RedKind } from '../market';
import type { Fig, Pass, Point, Subnet } from '../types';

// Linked highlight: a set of netuids lit across every tile and the map.
export type Hot = { ids: Set<number>; src: 'map' | 'tile' } | null;
export type SetHot = (ids: number[] | null, src?: 'map' | 'tile') => void;

export const HEAT = ['#7d9cc7', '#ffc247', '#ff8c42', '#ff4d2e'];
export const heat = (n: number) => HEAT[Math.min(3, n)];

export const sp = (v: number | null) => fmt(v, 'signedPct');

export function ageText(iso: string): string {
  const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h}h ago`;
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

export function priceText(v: number | null): string {
  if (v == null) return '';
  return fmt(v, 'price');
}

// Last 30 daily points; the final 7 drawn in the move colour so the hook is visible.
export function Spark({ s, w = 96, h = 30, days = 30, tail = 7, tone }: {
  s: Subnet; w?: number; h?: number; days?: number; tail?: number; tone?: 'up' | 'down';
}) {
  let pts: Point[] = s.history.daily.slice(-days);
  let tailN = tail;
  if (pts.length < 8) { pts = s.history.hourly; tailN = Math.min(pts.length, 24); }
  if (pts.length < 2) return <svg className="vh-spark is-empty" width={w} height={h} aria-hidden />;
  const v = pts.map((p) => p.price);
  const min = Math.min(...v), max = Math.max(...v), span = max - min || 1;
  const x = (i: number) => (i / (v.length - 1)) * (w - 4) + 2;
  const y = (p: number) => 3 + (1 - (p - min) / span) * (h - 6);
  const path = (a: number, b: number) => v.slice(a, b + 1).map((p, i) => `${i ? 'L' : 'M'}${x(a + i).toFixed(1)},${y(p).toFixed(1)}`).join('');
  const cut = Math.max(0, v.length - 1 - tailN);
  const t = tone ?? (v[v.length - 1] >= v[cut] ? 'up' : 'down');
  return (
    <svg className={`vh-spark is-${t}`} width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden>
      <path className="vh-spark-base" d={path(0, cut)} />
      <path className="vh-spark-tail" d={path(cut, v.length - 1)} />
      <circle className="vh-spark-end" cx={x(v.length - 1)} cy={y(v[v.length - 1])} r={2.2} />
    </svg>
  );
}

// 7d hourly, one colour: for the watchlist.
export function Spark7({ s, w = 120, h = 36 }: { s: Subnet; w?: number; h?: number }) {
  const pts = s.history.hourly;
  if (pts.length < 2) return <svg className="vh-spark is-empty" width={w} height={h} aria-hidden />;
  const v = pts.map((p) => p.price);
  const min = Math.min(...v), max = Math.max(...v), span = max - min || 1;
  const d = v.map((p, i) => `${i ? 'L' : 'M'}${((i / (v.length - 1)) * w).toFixed(1)},${(3 + (1 - (p - min) / span) * (h - 6)).toFixed(1)}`).join('');
  const t = v[v.length - 1] >= v[0] ? 'up' : 'down';
  return (
    <svg className={`vh-spark vh-spark7 is-${t}`} width="100%" height={h} viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden>
      <path className="vh-spark-fill" d={`${d}L${w},${h}L0,${h}Z`} />
      <path className="vh-spark-tail" d={d} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

const GLYPH: Record<Fig['s'], string> = { blank: '–', stale: '◷', mismatch: '≠', unreviewed: '?', break: '⌇', ok: '' };

// One mark per figure, only when the figure is not ok. Status word in the name, reason on hover or tap.
export function StatusMark({ fig, pass, label }: { fig: Fig; pass: Pass; label: string }) {
  const [open, setOpen] = useState(false);
  if (fig.s === 'ok') return null;
  const note = statusNote(fig, pass.spec, pass.reviewedSpec);
  return (
    <span className="vh-st-wrap">
      <button type="button" className={`vh-st is-${fig.s}`} title={`${STATUS_TEXT[fig.s]}: ${note}`} aria-expanded={open}
        aria-label={`${label}: ${STATUS_TEXT[fig.s]}. ${note}`}
        onClick={(e) => { e.stopPropagation(); setOpen(!open); }}>
        {GLYPH[fig.s]}
      </button>
      {open && <span className="vh-st-note" role="note">{STATUS_TEXT[fig.s]}: {note}</span>}
    </span>
  );
}

export function Star({ on, onToggle, name, className = '' }: { on: boolean; onToggle: () => void; name: string; className?: string }) {
  return (
    <button type="button" className={`vh-star ${on ? 'is-on' : ''} ${className}`} aria-pressed={on}
      aria-label={on ? `Remove ${name} from watchlist` : `Add ${name} to watchlist`}
      title={on ? 'On your watchlist' : 'Add to watchlist'}
      onClick={(e) => { e.stopPropagation(); onToggle(); }}>
      <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden>
        <path d="M8 1.6l1.95 4.1 4.45.55-3.28 3.08.84 4.42L8 11.6l-3.96 2.15.84-4.42L1.6 6.25l4.45-.55z" />
      </svg>
    </button>
  );
}

// Hand-drawn 12px icons for each red signal kind.
const ICON: Partial<Record<RedKind, React.ReactNode>> = {
  ownerShareHigh: <><circle cx="6" cy="6" r="4.5" /><path d="M6 6V1.5A4.5 4.5 0 0 1 10.3 7.4Z" className="vh-ico-fill" /></>,
  gammaDiverted: <path d="M2 10.5 6 6.5V1.5M6 6.5l4 4M4 3.5l2-2 2 2" />,
  emissionBurnHigh: <path d="M6 11c-2.2 0-3.6-1.5-3.6-3.4 0-2.1 1.8-2.8 2-5.6 1.5 1 2.2 2.4 2 3.8.7-.3 1.1-1 1.2-1.8 1.3 1.1 2 2.4 2 3.6C9.6 9.5 8.2 11 6 11Z" />,
  emissionOff: <><circle cx="6" cy="6" r="4.5" /><path d="M2.8 9.2l6.4-6.4" /></>,
  transfersOff: <path d="M1.5 4h8l-2-2M10.5 8h-8l2 2M2 10.5 10 1.5" />,
  contested: <><circle cx="4.3" cy="6" r="3" /><circle cx="7.7" cy="6" r="3" /></>,
  shortsAtCap: <path d="M1.5 1.5h9M6 3.5v7M3.5 8l2.5 2.5L8.5 8" />,
  pruneDanger: <path d="M2.5 3h7M4.5 3V1.8h3V3M3.5 3l.6 7.5h3.8L8.5 3" />,
  gateCrossed: <path d="M2 10.5V2.5h8v8M2 5.5h8M6 6.5v4M4.5 9l1.5 1.5L7.5 9" />,
};

export function RedIcon({ k }: { k: RedKind }) {
  return (
    <svg className={`vh-ico is-${k}`} viewBox="0 0 12 12" width="12" height="12" aria-hidden>
      {ICON[k] ?? <circle cx="6" cy="6" r="3" />}
    </svg>
  );
}
