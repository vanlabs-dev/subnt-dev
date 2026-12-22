// PROTOTYPE, throwaway (issue #15). Variant I shared bits: palette, sparkline, status mark, star.
import { useState } from 'react';
import { STATUS_TEXT, fmt, statusNote } from '../columns';
import type { Quadrant } from '../market';
import type { Fig, Pass, Point } from '../types';

// Red-signal heat: 0 calm, 1, 2, 3+.
export const HEAT = ['#9db4e0', '#ffc857', '#ff8a3d', '#ff3d6e'];
export const heat = (n: number) => Math.min(3, n);
export const QUAD_TONE: Record<Quadrant, string> = {
  turningUp: '#2ee6d6', strong: '#4ade80', turningDown: '#fbbf24', weak: '#7c8db5',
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
    <span className="vi-st-wrap">
      <button
        type="button"
        className={`vi-st is-${fig.s}`}
        title={`${STATUS_TEXT[fig.s]}: ${note}`}
        aria-expanded={open}
        aria-label={`${label}: ${STATUS_TEXT[fig.s]}. ${note}`}
        onClick={(e) => { e.stopPropagation(); setOpen(!open); }}
      >
        {STATUS_GLYPH[fig.s]}
      </button>
      {open && <span className="vi-st-note" role="note">{STATUS_TEXT[fig.s]}: {note}</span>}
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
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function Star({ on, onToggle, name, big }: { on: boolean; onToggle: () => void; name: string; big?: boolean }) {
  return (
    <button
      type="button"
      className={`vi-star${on ? ' is-on' : ''}${big ? ' is-big' : ''}`}
      aria-pressed={on}
      aria-label={on ? `Remove ${name} from watchlist` : `Add ${name} to watchlist`}
      title={on ? 'On your watchlist' : 'Add to watchlist'}
      onClick={(e) => { e.stopPropagation(); onToggle(); }}
    >
      <StarIcon on={on} />
    </button>
  );
}

// Mini chart. `tail` highlights the last N points (the move), the rest stays quiet.
export function Spark({ points, w = 76, h = 30, tail }: { points: Point[]; w?: number; h?: number; tail?: number }) {
  const n = points.length;
  if (n < 2) return <svg className="vi-spark" width={w} height={h} aria-hidden />;
  const ps = points.map((p) => p.price);
  const min = Math.min(...ps), max = Math.max(...ps), span = max - min || 1;
  const x = (i: number) => 1 + (i / (n - 1)) * (w - 2);
  const y = (v: number) => 3 + (1 - (v - min) / span) * (h - 6);
  const d = (from: number, to: number) => ps.slice(from, to + 1).map((p, i) => `${i ? 'L' : 'M'}${x(from + i).toFixed(1)},${y(p).toFixed(1)}`).join('');
  const cut = tail ? Math.max(0, n - 1 - tail) : 0;
  const up = ps[n - 1] >= ps[cut];
  const col = up ? 'var(--vi-up)' : 'var(--vi-down)';
  return (
    <svg className="vi-spark" width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden>
      {tail ? (
        <>
          <path d={d(0, cut)} fill="none" stroke="var(--vi-faint)" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
          <path d={`${d(cut, n - 1)}L${x(n - 1)},${h}L${x(cut)},${h}Z`} fill={col} opacity="0.14" />
          <path d={d(cut, n - 1)} fill="none" stroke={col} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </>
      ) : (
        <>
          <path d={`${d(0, n - 1)}L${x(n - 1)},${h}L${x(0)},${h}Z`} fill={col} opacity="0.12" />
          <path d={d(0, n - 1)} fill="none" stroke={col} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
      <circle cx={x(n - 1)} cy={y(ps[n - 1])} r="2.2" fill={col} />
    </svg>
  );
}

export function HeatPips({ n }: { n: number }) {
  return (
    <span className="vi-pips" aria-label={`${n} red signal${n === 1 ? '' : 's'}`}>
      {[0, 1, 2].map((i) => <i key={i} style={{ background: i < n ? HEAT[heat(n)] : undefined }} />)}
    </span>
  );
}
