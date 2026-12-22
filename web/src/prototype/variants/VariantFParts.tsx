// PROTOTYPE, throwaway (issue #15). Variant F parts: list row, inline notes, sparkline, mark control.
import { type ReactNode } from 'react';
import { fmt } from '../columns';
import type { Mark, Statement, Tier } from '../signals';
import type { Point, Subnet } from '../types';

export const TIER_SHORT: Record<Tier, string> = {
  risk: 'Risk',
  exit: 'Consider exit',
  network: 'Network',
  buy: 'Buy candidate',
  candidate: 'Worth a look',
};

export function priceText(v: number | null): string {
  return v == null ? '' : fmt(v, 'price');
}

function downsample(points: Point[], n: number): number[] {
  if (points.length <= n) return points.map((p) => p.price);
  const out: number[] = [];
  for (let i = 0; i < n; i++) out.push(points[Math.round((i / (n - 1)) * (points.length - 1))].price);
  return out;
}

export function Sparkline({ points }: { points: Point[] }) {
  const v = downsample(points, 48);
  if (v.length < 2) return <span className="vf-spark" aria-hidden />;
  const W = 72;
  const H = 30;
  const min = Math.min(...v);
  const max = Math.max(...v);
  const span = max - min || 1;
  const y = (p: number) => 2 + (1 - (p - min) / span) * (H - 4);
  const d = v.map((p, i) => `${i ? 'L' : 'M'}${((i / (v.length - 1)) * W).toFixed(1)},${y(p).toFixed(1)}`).join('');
  const up = v[v.length - 1] >= v[0];
  return (
    <svg className={`vf-spark ${up ? 'is-up' : 'is-down'}`} viewBox={`0 0 ${W} ${H}`} aria-hidden>
      <line x1="0" x2={W} y1={y(v[0])} y2={y(v[0])} className="vf-spark-base" />
      <path d={d} />
    </svg>
  );
}

// Change over the drawn series, so the pill always agrees with the sparkline and the chart.
export function seriesChange(points: Point[]): number | null {
  if (points.length < 2 || !points[0].price) return null;
  return ((points[points.length - 1].price - points[0].price) / points[0].price) * 100;
}

export function ChangePill({ value }: { value: number | null }) {
  if (value == null) return <span className="vf-pill is-none">–</span>;
  const cls = value > 0.05 ? 'is-up' : value < -0.05 ? 'is-down' : 'is-flat';
  return <span className={`vf-pill ${cls}`}>{fmt(value, 'signedPct')}</span>;
}

export function NoteText({ st, bare }: { st: Statement; bare?: boolean }) {
  return (
    <>
      {!bare && <span className="vf-note-tier">{TIER_SHORT[st.tier]}</span>}
      <span className="vf-note-head">{st.headline}.</span>
      {st.evidence.length > 0 && (
        <span className="vf-note-ev">
          {st.evidence.map((e, i) => (
            <span key={i}>
              {i > 0 && ', '}
              {(i > 0 ? e.label.toLowerCase() : e.label).replace(/ /g, '\u00a0')}{'\u00a0'}
              <b>{e.value}</b>
              {e.quality && <small className="vf-q"> ({e.quality})</small>}
            </span>
          ))}
        </span>
      )}
    </>
  );
}

export function MarkControl({ mark, onChange, name, compact }: {
  mark: Mark | null; onChange: (m: Mark | null) => void; name: string; compact?: boolean;
}) {
  const opts: [Mark | null, string][] = [['held', 'Held'], ['watching', 'Watching'], [null, compact ? 'None' : 'Not marked']];
  return (
    <div className={`vf-seg${compact ? ' is-compact' : ''}`} role="radiogroup" aria-label={`Mark ${name}`}>
      {opts.map(([m, label]) => (
        <button
          key={label}
          type="button"
          role="radio"
          aria-checked={mark === m}
          className={mark === m ? 'is-on' : ''}
          onClick={(e) => { e.stopPropagation(); onChange(m); }}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

type RowProps = {
  s: Subnet;
  notes: Statement[];
  folded: Tier | null; // tier of the most pressing note folded behind "N more"
  open: boolean;
  editing: boolean;
  mark: Mark | null;
  onToggle: (keyboard: boolean) => void;
  onMark: (m: Mark | null) => void;
  rowRef: (el: HTMLButtonElement | null) => void;
  action?: ReactNode;
  children?: ReactNode; // the open Subnet view
};

export function Row({ s, notes, folded, open, editing, mark, onToggle, onMark, rowRef, action, children }: RowProps) {
  const lead = notes[0]?.tier ?? null;
  return (
    <li className={`vf-item${open ? ' is-open' : ''}${notes.length ? ' has-notes' : ''}`} data-tier={lead ?? undefined}>
      <div className="vf-rowline">
        <button
          ref={rowRef}
          type="button"
          className="vf-row"
          aria-expanded={open}
          aria-controls={`vf-panel-${s.netuid}`}
          onClick={(e) => onToggle(e.detail === 0)}
        >
          <span className="vf-id">
            <span className="vf-name">
              {folded && <span className="vf-dot" data-tier={folded} aria-label={`${TIER_SHORT[folded]} note folded`} />}
              {s.name}
            </span>
            <span className="vf-sub">SN{s.netuid}{s.symbol ? ` · ${s.symbol}` : ''}</span>
          </span>
          {!editing && (
            <>
              <Sparkline points={s.history.hourly} />
              <span className="vf-px">
                <span className="vf-price">{priceText(s.cols.price.v)}<span className="vf-unit"> τ</span></span>
                <ChangePill value={seriesChange(s.history.hourly)} />
              </span>
            </>
          )}
          <span className="vf-chev" aria-hidden />
        </button>
        {editing && <MarkControl mark={mark} onChange={onMark} name={s.name} compact />}
      </div>
      {((notes.length > 0 && !open) || action) && (
        <div className="vf-notes-wrap">
          {notes.length > 0 && !open && (
            <ul className="vf-notes">
              {notes.map((st) => (
                <li key={st.id} className="vf-note" data-tier={st.tier}><NoteText st={st} bare={st.tier === 'candidate'} /></li>
              ))}
            </ul>
          )}
          {action}
        </div>
      )}
      {children}
    </li>
  );
}
