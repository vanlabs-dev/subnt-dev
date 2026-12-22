// PROTOTYPE, throwaway (issue #15). Variant C building blocks: status marks, figures, charts.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Fig, Point, Status } from '../types';
import { STATUS_TEXT, fmt, statusNote, type Col } from '../columns';

export type TipFn = (el: HTMLElement | null, title: string, body: string) => void;

export function Mark({ s }: { s: Status }) {
  if (s === 'mismatch') return <svg className="vc-mark vc-mark-mismatch" viewBox="0 0 8 8" aria-hidden="true"><path d="M4 .6 7.6 7.2H.4Z" /></svg>;
  if (s === 'unreviewed') return <svg className="vc-mark vc-mark-unreviewed" viewBox="0 0 8 8" aria-hidden="true"><circle cx="4" cy="4" r="2.7" /></svg>;
  if (s === 'break') return <svg className="vc-mark vc-mark-break" viewBox="0 0 8 8" aria-hidden="true"><path d="M1.6 7.4 4 .6M4.4 7.4 6.8.6" /></svg>;
  if (s === 'stale') return <svg className="vc-mark vc-mark-stale" viewBox="0 0 8 8" aria-hidden="true"><circle cx="4" cy="4" r="3" /><path d="M4 2.2V4l1.3.9" /></svg>;
  return null;
}

export const statusWord = (s: Status) => (s === 'ok' ? 'OK' : STATUS_TEXT[s]);

export function tone(fig: Fig, col: Col): string {
  if (fig.v == null) return '';
  if (col.fmt === 'signedPct') return fig.v > 0 ? 'up' : fig.v < 0 ? 'down' : '';
  return '';
}

type FigProps = { fig: Fig; col: Col; spec: number; reviewed: number; onTip?: TipFn; display?: string; className?: string };

// One figure with at most one status mark. Status word lives in the accessible name.
export function FigCell({ fig, col, spec, reviewed, onTip, display, className = '' }: FigProps) {
  const text = display ?? fmt(fig.v, col.fmt);
  const cls = `vc-fig s-${fig.s} ${tone(fig, col)} ${className}`;
  if (fig.s === 'ok') return <span className={cls}>{text}</span>;
  const note = statusNote(fig, spec, reviewed);
  const word = statusWord(fig.s);
  const label = `${col.label}: ${text || 'no value'}. ${word}${note && note !== word ? `: ${note}` : ''}`;
  return (
    <button
      type="button"
      className={cls}
      aria-label={label}
      onMouseEnter={(e) => onTip?.(e.currentTarget, word, note)}
      onMouseLeave={() => onTip?.(null, '', '')}
      onFocus={(e) => onTip?.(e.currentTarget, word, note)}
      onBlur={() => onTip?.(null, '', '')}
      onClick={(e) => { e.stopPropagation(); onTip?.(e.currentTarget, word, note); }}
    >
      {fig.s === 'blank' ? <span className="vc-dash">–</span> : text}
      <Mark s={fig.s} />
    </button>
  );
}

// Tooltip: delay on first hover, instant while one is already showing.
export function useTip() {
  const [tip, setTip] = useState<{ x: number; y: number; below: boolean; title: string; body: string } | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const showing = useRef(false);
  const fn: TipFn = (el, title, body) => {
    window.clearTimeout(timer.current);
    if (!el) {
      timer.current = window.setTimeout(() => { showing.current = false; setTip(null); }, 120);
      return;
    }
    const r = el.getBoundingClientRect();
    const next = { x: Math.min(Math.max(r.left + r.width / 2, 130), window.innerWidth - 130), y: r.top < 90 ? r.bottom + 8 : r.top - 8, below: r.top < 90, title, body };
    if (showing.current) setTip(next);
    else timer.current = window.setTimeout(() => { showing.current = true; setTip(next); }, 280);
  };
  useEffect(() => {
    const hide = () => { window.clearTimeout(timer.current); showing.current = false; setTip(null); };
    window.addEventListener('scroll', hide, true);
    window.addEventListener('resize', hide);
    return () => { window.removeEventListener('scroll', hide, true); window.removeEventListener('resize', hide); };
  }, []);
  const node = tip && (
    <div className={`vc-tip${tip.below ? ' below' : ''}`} role="tooltip" style={{ left: tip.x, top: tip.y }}>
      <strong>{tip.title}</strong>
      {tip.body && tip.body !== tip.title && <span>{tip.body}</span>}
    </div>
  );
  return { onTip: fn, tipNode: node };
}

export function Sparkline({ pts, w = 72, h = 22 }: { pts: Point[]; w?: number; h?: number }) {
  if (pts.length < 2) return null;
  const ys = pts.map((p) => p.price);
  const lo = Math.min(...ys); const hi = Math.max(...ys);
  const d = ys.map((y, i) => `${i ? 'L' : 'M'}${((i / (ys.length - 1)) * w).toFixed(1)},${(h - 2 - ((y - lo) / (hi - lo || 1)) * (h - 4)).toFixed(1)}`).join('');
  const up = ys[ys.length - 1] >= ys[0];
  return (
    <svg className={`vc-spark ${up ? 'up' : 'down'}`} width={w} height={h} viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true">
      <path d={d} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(600);
  useLayoutEffect(() => {
    const el = ref.current; if (!el) return;
    setW(el.clientWidth);
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

const fmtDate = (t: string, hourly: boolean) => {
  const d = new Date(t);
  const md = d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  return hourly ? `${md} ${String(d.getUTCHours()).padStart(2, '0')}:00` : md;
};

type ChartProps = { pts: Point[]; field: 'price' | 'poolTao'; hourly: boolean; height: number; label: string; format: (v: number) => string };

export function LineChart({ pts, field, hourly, height, label, format }: ChartProps) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const padR = 56; const padT = 10; const padB = 20;
  const cw = Math.max(40, w - padR); const ch = height - padT - padB;
  const ys = pts.map((p) => p[field]);
  const lo = Math.min(...ys); const hi = Math.max(...ys);
  const span = hi - lo || Math.abs(hi) || 1;
  const x = (i: number) => (i / Math.max(1, pts.length - 1)) * cw;
  const y = (v: number) => padT + ch - ((v - lo) / span) * ch;
  const line = ys.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
  const area = `${line}L${cw},${padT + ch}L0,${padT + ch}Z`;
  const up = ys[ys.length - 1] >= ys[0];
  const id = `vcg-${field}-${hourly ? 'h' : 'd'}`;
  if (pts.length < 2) return <div className="vc-chart" ref={ref}><div className="vc-chart-head"><span className="vc-chart-label">{label}</span></div><p className="vc-empty">Not enough history yet ({pts.length} point{pts.length === 1 ? '' : 's'}).</p></div>;
  const ticks = [hi, lo + span / 2, lo];
  const hi_ = hover == null ? null : pts[hover];
  const change = ys.length ? ((ys[ys.length - 1] - ys[0]) / (ys[0] || 1)) * 100 : 0;
  return (
    <div className="vc-chart" ref={ref}>
      <div className="vc-chart-head">
        <span className="vc-chart-label">{label}</span>
        {hi_ ? (
          <span className="vc-chart-read"><b>{format(hi_[field])}</b> {fmtDate(hi_.t, hourly)}</span>
        ) : (
          <span className="vc-chart-read"><b>{format(ys[ys.length - 1])}</b> <em className={up ? 'up' : 'down'}>{change >= 0 ? '+' : '−'}{Math.abs(change).toFixed(1)}%</em></span>
        )}
      </div>
      <svg
        width={w} height={height} role="img"
        aria-label={`${label}, ${pts.length} points, from ${format(ys[0])} to ${format(ys[ys.length - 1])}`}
        onPointerMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const i = Math.round(((e.clientX - r.left) / cw) * (pts.length - 1));
          setHover(i >= 0 && i < pts.length ? i : null);
        }}
        onPointerLeave={() => setHover(null)}
      >
        <defs>
          <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" className={`vc-stop-a ${up ? 'up' : 'down'}`} />
            <stop offset="1" className="vc-stop-b" />
          </linearGradient>
        </defs>
        {ticks.map((t, i) => (
          <g key={i}>
            <line x1={0} x2={cw} y1={y(t)} y2={y(t)} className="vc-grid" />
            <text x={cw + 6} y={y(t) + 3.5} className="vc-axis">{format(t)}</text>
          </g>
        ))}
        <path d={area} fill={`url(#${id})`} />
        <path d={line} className={`vc-line ${up ? 'up' : 'down'}`} />
        <text x={0} y={height - 5} className="vc-axis">{fmtDate(pts[0].t, hourly)}</text>
        <text x={cw} y={height - 5} className="vc-axis" textAnchor="end">{fmtDate(pts[pts.length - 1].t, hourly)}</text>
        {hover != null && (
          <g>
            <line x1={x(hover)} x2={x(hover)} y1={padT} y2={padT + ch} className="vc-cross" />
            <circle cx={x(hover)} cy={y(ys[hover])} r={3.5} className={`vc-dot ${up ? 'up' : 'down'}`} />
          </g>
        )}
      </svg>
    </div>
  );
}
