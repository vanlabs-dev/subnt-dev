// PROTOTYPE, throwaway (issue #15). Variant G charts: status marks, sparks, the turn chart and the
// scrubbable sheet chart. Hand-drawn SVG, no chart library.
import { useEffect, useId, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { STATUS_TEXT, statusNote } from '../columns';
import type { Fig, Point, Subnet } from '../types';

export type Tone = 'up' | 'down' | 'flat';

export function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    setW(el.getBoundingClientRect().width);
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

// One mark per figure; the status word is in the accessible name, the reason on hover.
export function Mark({ fig, spec, reviewedSpec }: { fig: Fig; spec: number; reviewedSpec: number }) {
  if (fig.s === 'ok') return null;
  const note = statusNote(fig, spec, reviewedSpec);
  const word = STATUS_TEXT[fig.s];
  const glyph = { blank: '–', stale: '◷', mismatch: '≠', unreviewed: '?', break: '⌇' }[fig.s];
  return (
    <span className={`vg-mark vg-mark-${fig.s}`} role="img" aria-label={`${word}: ${note}`} title={note === word ? word : `${word}: ${note}`} tabIndex={0}>
      {glyph}
    </span>
  );
}

const path = (pts: [number, number][]) => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('');

export function toneOf(v: number | null | undefined): Tone {
  return v == null || v === 0 ? 'flat' : v > 0 ? 'up' : 'down';
}

// 7d hourly price, the simplest moving line.
export function Spark({ points, w, h, tone, draw = false }: { points: Point[]; w: number; h: number; tone: Tone; draw?: boolean }) {
  const id = useId();
  if (points.length < 2 || w <= 0) return <svg className="vg-spark" width={w} height={h} aria-hidden />;
  const ps = points.map((p) => p.price);
  const lo = Math.min(...ps), hi = Math.max(...ps), span = hi - lo || hi || 1;
  const pts = ps.map((p, i) => [(i / (ps.length - 1)) * (w - 4) + 2, h - 3 - ((p - lo) / span) * (h - 6)] as [number, number]);
  const last = pts[pts.length - 1];
  return (
    <svg className={`vg-spark vg-t-${tone}`} width={w} height={h} aria-hidden>
      <defs>
        <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="currentColor" stopOpacity=".28" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${path(pts)}L${last[0]} ${h}L${pts[0][0]} ${h}Z`} fill={`url(#${id})`} />
      <path className={draw ? 'vg-draw' : undefined} pathLength={1} d={path(pts)} fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinejoin="round" />
      <circle cx={last[0]} cy={last[1]} r={2.2} fill="currentColor" />
    </svg>
  );
}

// The turn chart: 30d of context (daily, dim) running into the last 7d (hourly, bright).
// The bend between the two is the turn the card names.
export function TurnChart({ s, tone, h = 72, delay = 0 }: { s: Subnet; tone: Tone; h?: number; delay?: number }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const id = useId();
  const hourly = s.history.hourly;
  const end = hourly.length ? Date.parse(hourly[hourly.length - 1].t) : Date.now();
  const t0 = end - 30 * 864e5;
  const h0 = hourly.length ? Date.parse(hourly[0].t) : end;
  const daily = s.history.daily.filter((p) => { const t = Date.parse(p.t); return t >= t0 && t < h0; });
  const all = [...daily, ...hourly];
  let body = null;
  if (w > 0 && all.length > 1) {
    const ps = all.map((p) => p.price);
    const lo = Math.min(...ps), hi = Math.max(...ps), span = hi - lo || hi || 1;
    // broken time axis: 30d of context squeezed into the left 42%, the last 7d hourly gets the rest
    const sx = w * 0.42;
    const X = (t: number) => t < h0
      ? 2 + ((t - t0) / Math.max(1, h0 - t0)) * (sx - 2)
      : sx + ((t - h0) / Math.max(1, end - h0)) * (w - 6 - sx);
    const Y = (p: number) => h - 14 - ((p - lo) / span) * (h - 22);
    const ctx = [...daily, ...(hourly[0] ? [hourly[0]] : [])].map((p) => [X(Date.parse(p.t)), Y(p.price)] as [number, number]);
    const now = hourly.map((p) => [X(Date.parse(p.t)), Y(p.price)] as [number, number]);
    const last = now[now.length - 1] ?? ctx[ctx.length - 1];
    const split = sx;
    body = (
      <svg viewBox={`0 0 ${w} ${h}`} width="100%" preserveAspectRatio="xMinYMin meet" aria-hidden>
        <defs>
          <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="currentColor" stopOpacity=".32" />
            <stop offset="1" stopColor="currentColor" stopOpacity="0" />
          </linearGradient>
        </defs>
        <rect x={split} y={0} width={w - split} height={h - 12} className="vg-turn-zone" />
        {ctx.length > 1 && <path d={path(ctx)} className="vg-turn-ctx" fill="none" />}
        {now.length > 1 && (
          <>
            <path d={`${path(now)}L${last[0]} ${h - 12}L${now[0][0]} ${h - 12}Z`} fill={`url(#${id})`} className="vg-fade" style={{ animationDelay: `${delay + 200}ms` }} />
            <path d={path(now)} pathLength={1} className="vg-turn-now vg-draw" fill="none" style={{ animationDelay: `${delay}ms` }} />
          </>
        )}
        <circle cx={last[0]} cy={last[1]} r={3} className="vg-turn-end" />
        <text x={2} y={h - 2} className="vg-turn-axis">30d before</text>
        <text x={split + 3} y={h - 2} className="vg-turn-axis">last 7d, hourly</text>
      </svg>
    );
  }
  return <div ref={ref} className={`vg-turnchart vg-t-${tone}`} style={{ height: h }}>{body}</div>;
}

// Scrubbable chart for the sheet: crosshair, readout of value and time.
export function ScrubChart({
  points, field, h, format, label, big = false,
}: { points: Point[]; field: 'price' | 'poolTao'; h: number; format: (v: number) => string; label: string; big?: boolean }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const id = useId();
  const [i, setI] = useState<number | null>(null);
  const vs = points.map((p) => p[field]);
  const first = vs[0], last = vs[vs.length - 1];
  const ch = first ? ((last - first) / first) * 100 : null;
  const tone = toneOf(ch);
  const pad = { l: 4, r: big ? 56 : 48, t: 10, b: 22 };
  const lo = vs.length ? Math.min(...vs) : 0, hi = vs.length ? Math.max(...vs) : 1, span = hi - lo || hi || 1;
  const X = (k: number) => pad.l + (k / Math.max(1, vs.length - 1)) * (w - pad.l - pad.r);
  const Y = (v: number) => pad.t + (1 - (v - lo) / span) * (h - pad.t - pad.b);
  const pts = vs.map((v, k) => [X(k), Y(v)] as [number, number]);
  const shown = i == null ? last : vs[i];
  const shownCh = i == null ? ch : first ? ((vs[i] - first) / first) * 100 : null;
  const when = i == null ? 'Now' : new Date(points[i].t).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });

  const onMove = (e: RPointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - r.left) / ((r.width / w) || 1);
    const k = Math.round(((x - pad.l) / (w - pad.l - pad.r)) * (vs.length - 1));
    setI(Math.max(0, Math.min(vs.length - 1, k)));
  };
  const ticks = [hi, (hi + lo) / 2, lo];
  const days = points.length > 1 ? (Date.parse(points[points.length - 1].t) - Date.parse(points[0].t)) / 864e5 : 0;
  const xticks = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(f * (vs.length - 1)));

  return (
    <div className={`vg-scrub${big ? ' vg-scrub-big' : ''} vg-t-${tone}`}>
      <div className="vg-scrub-head">
        <span className="vg-scrub-label">{label}</span>
        <span className="vg-scrub-val">{vs.length ? format(shown) : 'No data'}</span>
        {shownCh != null && <span className={`vg-pill vg-t-${toneOf(shownCh)}`}>{shownCh > 0 ? '+' : shownCh < 0 ? '−' : ''}{Math.abs(shownCh).toFixed(1)}%</span>}
        <span className="vg-scrub-when">{when}</span>
      </div>
      <div ref={ref} className="vg-scrub-plot" style={{ height: h }}>
        {w > 0 && pts.length > 1 && (
          <svg viewBox={`0 0 ${w} ${h}`} width="100%" preserveAspectRatio="xMinYMin meet" onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={() => setI(null)} role="img" aria-label={`${label} over ${Math.round(days)} days, ${format(first)} to ${format(last)}`}>
            <defs>
              <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0" stopColor="currentColor" stopOpacity=".3" />
                <stop offset="1" stopColor="currentColor" stopOpacity="0" />
              </linearGradient>
            </defs>
            {ticks.map((v, k) => (
              <g key={k}>
                <line x1={pad.l} x2={w - pad.r} y1={Y(v)} y2={Y(v)} className="vg-grid" />
                <text x={w - pad.r + 6} y={Y(v) + 4} className="vg-axis">{format(v)}</text>
              </g>
            ))}
            {xticks.map((k, n) => (
              <text key={n} x={X(k)} y={h - 6} className="vg-axis" textAnchor={n === 0 ? 'start' : n === 4 ? 'end' : 'middle'}>
                {days < 2
                  ? new Date(points[k].t).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
                  : new Date(points[k].t).toLocaleDateString(undefined, days > 10 ? { month: 'short', day: 'numeric' } : { weekday: 'short', day: 'numeric' })}
              </text>
            ))}
            <line x1={pad.l} x2={w - pad.r} y1={Y(first)} y2={Y(first)} className="vg-base" />
            <path d={`${path(pts)}L${pts[pts.length - 1][0]} ${h - pad.b}L${pts[0][0]} ${h - pad.b}Z`} fill={`url(#${id})`} />
            <path d={path(pts)} fill="none" stroke="currentColor" strokeWidth={big ? 2 : 1.5} strokeLinejoin="round" />
            {i != null && (
              <g className="vg-cross">
                <line x1={pts[i][0]} x2={pts[i][0]} y1={pad.t} y2={h - pad.b} />
                <circle cx={pts[i][0]} cy={pts[i][1]} r={4.5} />
              </g>
            )}
            {i == null && <circle cx={pts[pts.length - 1][0]} cy={pts[pts.length - 1][1]} r={3.5} fill="currentColor" className="vg-glow" />}
          </svg>
        )}
      </div>
    </div>
  );
}
