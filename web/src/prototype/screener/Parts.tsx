// PROTOTYPE, throwaway (issue #15). Shared bits for the restyled "Map with rail": palette, sparkline,
// status mark, star. Copied from Variant I and moved to the neutral research tokens.
import { useState } from 'react';
import { STATUS_TEXT, fmt, statusNote } from '../columns';
import type { Fig, Pass, Point } from '../types';
import { T } from './tokens';

// Colours for SVG and canvas code, named by use. Values come from tokens.ts.
export const C = {
  up: T.up, down: T.down, warn: T.warn,
  ink: T.ink, mute: T.mute, faint: T.faint, ring: T.ring,
  bg: T.map, bgLow: T.mapLow, disc: T.rule, discEmpty: T.elev,
};

export const signed = (v: number | null) => fmt(v, 'signedPct');
export const tone = (v: number | null | undefined) => (v == null || v === 0 ? '' : v > 0 ? 'is-up' : 'is-down');

export function priceText(v: number | null): string {
  if (v == null) return '';
  return v >= 1 ? v.toFixed(3) : v >= 0.01 ? v.toFixed(4) : v.toPrecision(3);
}

export function ago(iso: string, now = Date.now()): { text: string; level: 'fresh' | 'aging' | 'old' } {
  const m = Math.max(0, Math.round((now - Date.parse(iso)) / 60000));
  const level = m <= 30 ? 'fresh' : m <= 180 ? 'aging' : 'old';
  if (m < 60) return { text: `${m} min ago`, level };
  if (m < 48 * 60) return { text: `${Math.round(m / 60)} h ago`, level };
  return { text: new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }), level };
}

const STATUS_GLYPH: Record<Fig['s'], string> = { blank: '–', stale: '◷', mismatch: '≠', unreviewed: '?', break: '⌇', ok: '' };

// One mark per figure. Status word in the accessible name, reason on hover (title) or tap (inline note).
export function StatusMark({ fig, pass, label }: { fig: Fig; pass: Pass; label: string }) {
  const [open, setOpen] = useState(false);
  if (fig.s === 'ok') return null;
  const note = statusNote(fig, pass.spec, pass.reviewedSpec);
  return (
    <span className="mm-st-wrap">
      <button
        type="button"
        className={`mm-st is-${fig.s}`}
        title={`${STATUS_TEXT[fig.s]}: ${note}`}
        aria-expanded={open}
        aria-label={`${label}: ${STATUS_TEXT[fig.s]}. ${note}`}
        onClick={(e) => { e.stopPropagation(); setOpen(!open); }}
      >
        {STATUS_GLYPH[fig.s]}
      </button>
      {open && <span className="mm-st-note" role="note">{STATUS_TEXT[fig.s]}: {note}</span>}
    </span>
  );
}

export function StarIcon({ on }: { on: boolean }) {
  return (
    <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden>
      <path
        d="M10 2.2l2.35 4.9 5.35.7-3.9 3.73.97 5.32L10 14.3l-4.77 2.55.97-5.32L2.3 7.8l5.35-.7z"
        fill={on ? 'currentColor' : 'none'}
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function Star({ on, onToggle, name, big }: { on: boolean; onToggle: () => void; name: string; big?: boolean }) {
  return (
    <button
      type="button"
      className={`mm-star${on ? ' is-on' : ''}${big ? ' is-big' : ''}`}
      aria-pressed={on}
      aria-label={on ? `Remove ${name} from watchlist` : `Add ${name} to watchlist`}
      title={on ? 'On your watchlist' : 'Add to watchlist'}
      onClick={(e) => { e.stopPropagation(); onToggle(); }}
    >
      <StarIcon on={on} />
    </button>
  );
}

// Mini chart, thin lines only. `tail` highlights the last N points (the move), the rest stays gray.
export function Spark({ points, w = 76, h = 30, tail }: { points: Point[]; w?: number; h?: number; tail?: number }) {
  const n = points.length;
  if (n < 2) return <svg className="mm-spark" width={w} height={h} aria-hidden />;
  const ps = points.map((p) => p.price);
  const min = Math.min(...ps), max = Math.max(...ps), span = max - min || 1;
  const x = (i: number) => 1 + (i / (n - 1)) * (w - 2);
  const y = (v: number) => 3 + (1 - (v - min) / span) * (h - 6);
  const d = (from: number, to: number) => ps.slice(from, to + 1).map((p, i) => `${i ? 'L' : 'M'}${x(from + i).toFixed(1)},${y(p).toFixed(1)}`).join('');
  const cut = tail ? Math.max(0, n - 1 - tail) : 0;
  const up = ps[n - 1] >= ps[cut];
  const col = up ? C.up : C.down;
  return (
    <svg className="mm-spark" width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden>
      {tail ? (
        <>
          <path d={d(0, cut)} fill="none" stroke={C.ring} strokeWidth="1" strokeLinejoin="round" />
          <path d={d(cut, n - 1)} fill="none" stroke={col} strokeWidth="1.25" strokeLinejoin="round" />
        </>
      ) : (
        <path d={d(0, n - 1)} fill="none" stroke={col} strokeWidth="1.25" strokeLinejoin="round" />
      )}
      <circle cx={x(n - 1)} cy={y(ps[n - 1])} r="1.75" fill={col} />
    </svg>
  );
}

// Red-signal count as pips, all amber: one colour, one meaning.
export function RiskPips({ n }: { n: number }) {
  return (
    <span className="mm-pips" aria-label={`${n} red signal${n === 1 ? '' : 's'}`}>
      {[0, 1, 2].map((i) => <i key={i} className={i < n ? 'is-on' : ''} />)}
    </span>
  );
}
