// PROTOTYPE, throwaway (issue #15). Variant I Market map: the canvas behind everything.
// X = 30d price change, Y = 7d price change, symlog per axis, outliers pinned to the edge with a label.
// Pan by drag, zoom by wheel or pinch, reset. Hover (mouse) or tap (touch) shows the tip; click or a second tap opens.
import { useEffect, useMemo, useRef, useState } from 'react';
import { QUADRANT_LABEL, RED_LABEL, TURN, type MarketRow, type Quadrant } from '../market';
import { HEAT, QUAD_TONE, StatusMark, heat, signed } from './VariantIParts';
import type { Pass } from '../types';

export type Rect = { l: number; t: number; r: number; b: number };
type View = { k: number; tx: number; ty: number };
type Dot = { row: MarketRow; n: number; wx: number; wy: number; r: number; pin: string; delay: number; u: number; v: number };

const CX = 15; // symlog constant for 30d
const CY = 5; // symlog constant for 7d
const KMIN = 0.5;
const KMAX = 10;
const symlog = (x: number, c: number) => Math.sign(x) * Math.log1p(Math.abs(x) / c);
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const w = (r: Rect) => r.r - r.l;
const h = (r: Rect) => r.b - r.t;

function homeView(vis: Rect, ref: Rect): View {
  const k = Math.min(w(vis) / w(ref), h(vis) / h(ref));
  return { k, tx: (vis.l + vis.r) / 2, ty: (vis.t + vis.b) / 2 };
}

function p96(xs: number[]) {
  const s = xs.map(Math.abs).sort((a, b) => a - b);
  return s[Math.floor(0.96 * (s.length - 1))] || 1;
}

export function MarketMap({
  pass, rows, refRect: ref, vis, phone, reduced, focusN, selN, isWatched, onOpen, unplotted,
}: {
  pass: Pass; rows: MarketRow[]; refRect: Rect; vis: Rect; phone: boolean; reduced: boolean;
  focusN: number | null; selN: number | null; isWatched: (n: number) => boolean;
  onOpen: (n: number) => void; unplotted: number;
}) {
  // ---------- world ----------
  const hw = w(ref) / 2 - (phone ? 26 : 84);
  const hh = h(ref) / 2 - (phone ? 34 : 54);
  const { dots, dx, dy } = useMemo(() => {
    const plotted = rows.filter((r) => r.quadrant);
    const dx = p96(plotted.map((r) => symlog(r.s.cols.ch30.v!, CX))) * 1.04;
    const dy = p96(plotted.map((r) => symlog(r.s.cols.ch7.v!, CY))) * 1.04;
    const maxPool = Math.max(...plotted.map((r) => r.s.cols.poolTao.v ?? 0), 1);
    const dots: Dot[] = plotted.map((row) => {
      const fu = symlog(row.s.cols.ch30.v!, CX) / dx;
      const fv = symlog(row.s.cols.ch7.v!, CY) / dy;
      const u = clamp(fu, -1, 1), v = clamp(fv, -1, 1);
      const pin = Math.abs(fu) > 1 ? signed(row.s.cols.ch30.v) : Math.abs(fv) > 1 ? signed(row.s.cols.ch7.v) : '';
      const r = (phone ? 2.6 : 3) + (phone ? 11 : 15) * Math.sqrt((row.s.cols.poolTao.v ?? 0) / maxPool);
      const dist = Math.hypot(u, v) / Math.SQRT2;
      const delay = Math.round(80 + 560 * Math.pow(dist, 0.8) + (row.s.netuid % 7) * 9);
      return { row, n: row.s.netuid, wx: u * hw, wy: -v * hh, r, pin, delay, u, v };
    }).sort((a, b) => b.r - a.r);
    return { dots, dx, dy };
  }, [rows, phone, hw, hh]);
  const byN = useMemo(() => new Map(dots.map((d) => [d.n, d])), [dots]);

  // ---------- view ----------
  const target = selN ?? focusN;
  const focusView = (d: Dot, kmin: number, from: View): View => {
    const hk = homeView(vis, ref).k;
    const k = clamp(Math.max(from.k, kmin * hk), KMIN, KMAX);
    // centre the dot, then keep the cloud's bounds over the visible rect so an edge dot keeps its context
    const ex = k * (hw + (phone ? 20 : 60)), ey = k * (hh + (phone ? 30 : 46));
    const cx = (vis.l + vis.r) / 2, cy = (vis.t + vis.b) / 2;
    const tx = 2 * ex >= w(vis) ? clamp(cx - k * d.wx, vis.r - ex, vis.l + ex) : cx;
    const ty = 2 * ey >= h(vis) ? clamp(cy - k * d.wy, vis.b - ey, vis.t + ey) : cy;
    return { k, tx, ty };
  };
  const [view, setView] = useState<View>(() => {
    const d = selN != null ? byN.get(selN) : undefined;
    const home = homeView(vis, ref);
    return d ? focusView(d, 1.25, home) : home;
  });
  const viewRef = useRef(view);
  const apply = (v: View) => { viewRef.current = v; setView(v); };
  const raf = useRef(0);
  const userView = useRef<View | null>(null);

  const fly = (to: View, dur = 460) => {
    cancelAnimationFrame(raf.current);
    const from = viewRef.current;
    if (reduced) { apply(to); return; }
    const t0 = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - t0) / dur);
      const e = easeInOut(t);
      // zoom in log space so it feels even
      const k = Math.exp(Math.log(from.k) + (Math.log(to.k) - Math.log(from.k)) * e);
      apply({ k, tx: from.tx + (to.tx - from.tx) * e, ty: from.ty + (to.ty - from.ty) * e });
      if (t < 1) raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
  };
  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  const hasSel = selN != null;
  const visKey = `${vis.l},${vis.t},${vis.r},${vis.b},${hw},${hh}`;
  const mounted = useRef(false);
  useEffect(() => {
    if (!mounted.current) { mounted.current = true; return; }
    const d = target != null ? byN.get(target) : undefined;
    if (d) fly(focusView(d, selN != null ? 1.25 : 1.5, userView.current ?? homeView(vis, ref)));
    else fly(userView.current ?? homeView(vis, ref));
  }, [target, hasSel, visKey]);

  // ---------- tip ----------
  const [tip, setTip] = useState<number | null>(null);
  const [tipTouch, setTipTouch] = useState(false);
  const [key, setKey] = useState(false);

  // ---------- gestures ----------
  const svgRef = useRef<SVGSVGElement>(null);
  const ptrs = useRef(new Map<number, { x: number; y: number }>());
  const gest = useRef<{ start: View; x: number; y: number; moved: boolean; n: number | null; type: string; pinch?: { d: number; mx: number; my: number; start: View } } | null>(null);

  const zoomAt = (factor: number, cx: number, cy: number, animate: boolean) => {
    const v = viewRef.current;
    const k = clamp(v.k * factor, KMIN, KMAX);
    const f = k / v.k;
    const to = { k, tx: cx - (cx - v.tx) * f, ty: cy - (cy - v.ty) * f };
    userView.current = to;
    if (animate) fly(to, 220); else { cancelAnimationFrame(raf.current); apply(to); }
  };

  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const scale = e.ctrlKey ? 0.012 : 0.0016; // ctrl = trackpad pinch
      zoomAt(Math.exp(-e.deltaY * scale), e.clientX, e.clientY, false);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  });

  const nFrom = (t: EventTarget | null): number | null => {
    const el = (t as Element | null)?.closest?.('[data-n]');
    return el ? Number(el.getAttribute('data-n')) : null;
  };

  const onDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    cancelAnimationFrame(raf.current);
    if (ptrs.current.size === 1) {
      gest.current = { start: viewRef.current, x: e.clientX, y: e.clientY, moved: false, n: nFrom(e.target), type: e.pointerType };
    } else if (ptrs.current.size === 2 && gest.current) {
      const [a, b] = [...ptrs.current.values()];
      gest.current.moved = true;
      gest.current.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, start: viewRef.current };
    }
  };
  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!ptrs.current.has(e.pointerId)) {
      if (e.pointerType === 'mouse') { const n = nFrom(e.target); if (n !== tip || tipTouch) { setTip(n); setTipTouch(false); } }
      return;
    }
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gest.current;
    if (!g) return;
    if (ptrs.current.size >= 2 && g.pinch) {
      const [a, b] = [...ptrs.current.values()];
      const p = g.pinch;
      const d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      const k = clamp(p.start.k * (d / p.d), KMIN, KMAX);
      const f = k / p.start.k;
      apply({ k, tx: mx - (p.mx - p.start.tx) * f, ty: my - (p.my - p.start.ty) * f });
      return;
    }
    const ddx = e.clientX - g.x, ddy = e.clientY - g.y;
    if (!g.moved && Math.hypot(ddx, ddy) > 8) { g.moved = true; setTip(null); }
    if (g.moved) apply({ k: g.start.k, tx: g.start.tx + ddx, ty: g.start.ty + ddy });
  };
  const onUp = (e: React.PointerEvent<SVGSVGElement>) => {
    ptrs.current.delete(e.pointerId);
    const g = gest.current;
    if (!g) return;
    if (ptrs.current.size === 0) {
      gest.current = null;
      if (g.moved) { userView.current = viewRef.current; return; }
      const n = g.n;
      if (n == null) { setTip(null); return; }
      if (g.type === 'mouse') onOpen(n);
      else if (tip === n && tipTouch) onOpen(n);
      else { setTip(n); setTipTouch(true); }
    } else if (ptrs.current.size === 1) {
      const [p] = [...ptrs.current.values()];
      gest.current = { start: viewRef.current, x: p.x, y: p.y, moved: true, n: null, type: g.type };
    }
  };

  // ---------- render ----------
  const { k, tx, ty } = view;
  const rk = Math.min(1.7, Math.pow(k, 0.3));
  const sx = (d: Dot) => tx + k * d.wx;
  const sy = (d: Dot) => ty + k * d.wy;

  // labels: selected, focused, tip, pinned outliers, turning points, watchlist; greedy collision skip
  const labelled = useMemo(() => {
    const pri = (d: Dot) =>
      d.n === selN ? 0 : d.n === focusN ? 1 : d.pin ? 2 : d.row.turns.length ? 3 : isWatched(d.n) ? 4 : 9;
    return dots.filter((d) => pri(d) < 9).sort((a, b) => pri(a) - pri(b));
  }, [dots, selN, focusN, isWatched]);
  const boxes: { x: number; y: number; w: number; h: number }[] = [];
  const labels: { d: Dot; x: number; y: number; anchor: 'start' | 'end'; text: string }[] = [];
  for (const d of labelled) {
    if (d.n === tip) continue;
    const x = sx(d), y = sy(d);
    if (x < vis.l - 20 || x > vis.r + 20 || y < vis.t - 10 || y > vis.b + 10) continue;
    const text = d.pin ? `${d.row.s.name} ${d.pin}` : d.row.s.name;
    const lw = text.length * 6.3 + 4;
    const rr = d.r * rk + 5;
    const tryAt = (anchor: 'start' | 'end') => {
      const bx = anchor === 'start' ? x + rr : x - rr - lw;
      const box = { x: bx, y: y - 8, w: lw, h: 15 };
      const hit = boxes.some((b) => b.x < box.x + box.w && box.x < b.x + b.w && b.y < box.y + box.h && box.y < b.y + b.h);
      const out = box.x < vis.l + 2 || box.x + box.w > vis.r - 2;
      return hit || out ? null : box;
    };
    const pref: ('start' | 'end')[] = d.u > 0.55 ? ['end', 'start'] : ['start', 'end'];
    for (const a of pref) {
      const box = tryAt(a);
      if (box) { boxes.push(box); labels.push({ d, x: a === 'start' ? x + rr : x - rr, y: y + 4, anchor: a, text }); break; }
    }
  }

  const xticks = [-50, -20, 0, 20, 50, 100, 200].filter((t) => Math.abs(symlog(t, CX)) <= dx);
  const yticks = [-30, -10, -3, 0, 3, 10, 30].filter((t) => Math.abs(symlog(t, CY)) <= dy);
  const wxOf = (t: number) => (symlog(t, CX) / dx) * hw;
  const wyOf = (t: number) => -(symlog(t, CY) / dy) * hh;

  const counts = rows.reduce<Record<string, number>>((m, r) => { if (r.quadrant) m[r.quadrant] = (m[r.quadrant] ?? 0) + 1; return m; }, {});
  const quads: { q: Quadrant; x: number; y: number; anchor: 'start' | 'end'; below: boolean }[] = [
    { q: 'turningUp', x: -hw, y: -hh, anchor: 'start', below: true },
    { q: 'strong', x: hw, y: -hh, anchor: 'end', below: true },
    { q: 'turningDown', x: hw, y: hh, anchor: 'end', below: false },
    { q: 'weak', x: -hw, y: hh, anchor: 'start', below: false },
  ];

  const tipDot = tip != null ? byN.get(tip) : undefined;
  const ringFor = target != null ? byN.get(target) : undefined;
  const selected = selN != null ? byN.get(selN) : undefined;

  return (
    <div className={`vi-map${selN != null ? ' has-sel' : focusN != null ? ' has-focus' : ''}`}>
      <svg
        ref={svgRef}
        className="vi-map-svg"
        role="img"
        aria-label={`Market map: ${dots.length} subnets placed by 30-day price change across and 7-day price change up. ${unplotted} too young to plot. Use the list on the right to open one.`}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onPointerLeave={(e) => { if (e.pointerType === 'mouse' && !tipTouch) setTip(null); }}
      >
        <defs>
          {quads.map(({ q, x, y }) => (
            <radialGradient key={q} id={`vi-q-${q}`} gradientUnits="userSpaceOnUse" cx={x} cy={y} r={Math.max(hw, hh) * 1.15}>
              <stop offset="0" stopColor={QUAD_TONE[q]} stopOpacity={q === 'weak' ? 0.13 : 0.2} />
              <stop offset="0.55" stopColor={QUAD_TONE[q]} stopOpacity="0.04" />
              <stop offset="1" stopColor={QUAD_TONE[q]} stopOpacity="0" />
            </radialGradient>
          ))}
          {HEAT.map((c, i) => (
            <radialGradient key={i} id={`vi-heat-${i}`} cx="0.38" cy="0.34" r="0.7">
              <stop offset="0" stopColor="#fff" stopOpacity={i ? 0.55 : 0.7} />
              <stop offset="0.35" stopColor={c} />
              <stop offset="1" stopColor={c} stopOpacity="0.78" />
            </radialGradient>
          ))}
        </defs>

        <g transform={`translate(${tx} ${ty}) scale(${k})`}>
          {quads.map(({ q, x, y }) => (
            <rect key={q} x={Math.min(0, x * 3)} y={Math.min(0, y * 3)} width={Math.abs(x) * 3} height={Math.abs(y) * 3} fill={`url(#vi-q-${q})`} />
          ))}
          {xticks.filter(Boolean).map((t) => (
            <line key={`x${t}`} x1={wxOf(t)} x2={wxOf(t)} y1={-hh * 1.08} y2={hh * 1.08} className="vi-grid" vectorEffect="non-scaling-stroke" />
          ))}
          {yticks.filter(Boolean).map((t) => (
            <line key={`y${t}`} y1={wyOf(t)} y2={wyOf(t)} x1={-hw * 1.08} x2={hw * 1.08} className="vi-grid" vectorEffect="non-scaling-stroke" />
          ))}
          <line x1={-hw * 1.1} x2={hw * 1.1} y1={0} y2={0} className="vi-axis" vectorEffect="non-scaling-stroke" />
          <line y1={-hh * 1.1} y2={hh * 1.1} x1={0} x2={0} className="vi-axis" vectorEffect="non-scaling-stroke" />
        </g>

        {quads.map(({ q, x, y, anchor, below }) => {
          // names sit in the margin outside the cloud: top pair above it, bottom pair below it
          const px = tx + k * x - (phone && q === 'strong' ? 44 : 0);
          const py = ty + k * y + (below ? -(phone ? 12 : 16) : phone ? 24 : 32);
          return (
            <g key={q} className="vi-quad" transform={`translate(${px} ${py})`} textAnchor={anchor}>
              <text className="vi-quad-name" style={{ fill: QUAD_TONE[q] }}>
                {anchor === 'end' && <tspan className="vi-quad-n" dx="0">{counts[q] ?? 0} subnets  </tspan>}
                <tspan>{QUADRANT_LABEL[q]}</tspan>
                {anchor === 'start' && <tspan className="vi-quad-n">  {counts[q] ?? 0} subnets</tspan>}
              </text>
            </g>
          );
        })}

        <g className="vi-dots">
          {dots.map((d) => {
            const x = sx(d), y = sy(d), r = d.r * rk;
            const hn = heat(d.row.reds.length);
            const on = d.n === selN || d.n === focusN || d.n === tip;
            return (
              <g key={d.n} transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`} data-n={d.n} className={`vi-dot${on ? ' is-on' : ''}${d.n === selN ? ' is-sel' : ''}`}>
                <g className="vi-dot-in" style={{ '--dx': `${(tx - x).toFixed(0)}px`, '--dy': `${(ty - y).toFixed(0)}px`, '--d': `${d.delay}ms` } as React.CSSProperties}>
                  {hn > 0 && <circle r={r * 1.9} fill={HEAT[hn]} className="vi-dot-halo" />}
                  <circle r={r} fill={`url(#vi-heat-${hn})`} className="vi-dot-core" />
                  {isWatched(d.n) && <circle r={r + 3.2} className="vi-dot-watch" />}
                  {d.pin && <path d={d.u >= 1 ? `M${r + 4},-4l4,4l-4,4` : d.u <= -1 ? `M${-r - 4},-4l-4,4l4,4` : d.v >= 1 ? `M-4,${-r - 4}l4,-4l4,4` : `M-4,${r + 4}l4,4l4,-4`} className="vi-dot-pin" />}
                  <circle r={Math.max(r + 6, phone ? 14 : 9)} className="vi-hit" />
                </g>
              </g>
            );
          })}
        </g>

        {ringFor && (
          <g transform={`translate(${sx(ringFor)} ${sy(ringFor)})`} className="vi-ring" pointerEvents="none">
            <circle r={ringFor.r * rk + 5} className="vi-ring-a" />
            <circle r={ringFor.r * rk + 5} className="vi-ring-pulse" key={`${ringFor.n}-${selN != null}`} />
          </g>
        )}
        {selected && selected !== ringFor && (
          <g transform={`translate(${sx(selected)} ${sy(selected)})`} className="vi-ring" pointerEvents="none">
            <circle r={selected.r * rk + 5} className="vi-ring-a" />
          </g>
        )}

        <g className="vi-labels" pointerEvents="none">
          {labels.map((l) => (
            <text key={l.d.n} x={l.x} y={l.y} textAnchor={l.anchor} className={`vi-label${l.d.n === selN || l.d.n === focusN ? ' is-on' : ''}`}>
              {l.text}
            </text>
          ))}
        </g>

        <g className="vi-ticks" pointerEvents="none">
          {xticks.map((t) => {
            const x = tx + k * wxOf(t);
            if (!t || x < vis.l + 30 || x > vis.r - 30) return null;
            return <text key={t} x={x} y={clamp(ty + 15, vis.t + 20, vis.b - 6)} textAnchor="middle">{signed(t)}</text>;
          })}
          {yticks.map((t) => {
            const y = ty + k * wyOf(t);
            if (!t || y < vis.t + 44 || y > vis.b - 24) return null;
            return <text key={t} x={clamp(tx + 6, vis.l + 8, vis.r - 60)} y={y - 4}>{signed(t)}</text>;
          })}
          {!phone && <text x={vis.r - 58} y={clamp(ty - 8, vis.t + 20, vis.b - 6)} textAnchor="end" className="vi-axis-title">30d price change →</text>}
        </g>
      </svg>

      {tipDot && (() => {
        const x = clamp(sx(tipDot), vis.l + 120, vis.r - 120);
        const y = sy(tipDot);
        const below = y - vis.t < 150;
        const s = tipDot.row.s;
        return (
          <div
            className={`vi-tip${below ? ' is-below' : ''}${tipTouch ? ' is-touch' : ''}`}
            style={{ left: x, top: below ? y + tipDot.r * rk + 10 : y - tipDot.r * rk - 10 }}
            role="status"
          >
            <button type="button" className="vi-tip-in" onClick={() => onOpen(s.netuid)} tabIndex={tipTouch ? 0 : -1}>
              <span className="vi-tip-head">
                <span className="vi-sn">SN{s.netuid}</span>
                <b>{s.name}</b>
                {tipDot.row.quadrant && <span className="vi-tip-q" style={{ color: QUAD_TONE[tipDot.row.quadrant] }}>{QUADRANT_LABEL[tipDot.row.quadrant]}</span>}
              </span>
              <span className="vi-tip-ch">
                <span><i>30d</i><b className={s.cols.ch30.v! >= 0 ? 'is-up' : 'is-down'}>{signed(s.cols.ch30.v)}</b><StatusMark fig={s.cols.ch30} pass={pass} label="30d change" /></span>
                <span><i>7d</i><b className={s.cols.ch7.v! >= 0 ? 'is-up' : 'is-down'}>{signed(s.cols.ch7.v)}</b><StatusMark fig={s.cols.ch7} pass={pass} label="7d change" /></span>
              </span>
              {tipDot.row.turns.map((t) => (
                <span key={t.kind} className={`vi-chip is-${TURN[t.kind].tone}`}>{TURN[t.kind].label}</span>
              ))}
              {tipDot.row.reds.map((r) => (
                <span key={r} className="vi-chip is-red" style={{ '--c': HEAT[heat(tipDot.row.reds.length)] } as React.CSSProperties}>{RED_LABEL[r]}</span>
              ))}
              {!tipDot.row.turns.length && !tipDot.row.reds.length && <span className="vi-tip-calm">No turn, no red signal</span>}
              <span className="vi-tip-go">{tipTouch ? 'Tap again to open' : 'Click to open'}</span>
            </button>
          </div>
        );
      })()}

      <div className="vi-map-ctl" style={{ left: vis.r - 46, top: vis.t + 10 }}>
        {!phone && <button type="button" aria-label="Zoom in" onClick={() => zoomAt(1.6, (vis.l + vis.r) / 2, (vis.t + vis.b) / 2, true)}>+</button>}
        {!phone && <button type="button" aria-label="Zoom out" onClick={() => zoomAt(1 / 1.6, (vis.l + vis.r) / 2, (vis.t + vis.b) / 2, true)}>−</button>}
        <button type="button" aria-label="Reset the map" title="Reset" onClick={() => { userView.current = null; fly(homeView(vis, ref), 380); }}>
          <svg viewBox="0 0 20 20" width="15" height="15" aria-hidden><path d="M4 8V4h4M16 12v4h-4M4 4l4.5 4.5M16 16l-4.5-4.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
        </button>
        {phone && (
          <button type="button" aria-label="Map key" aria-expanded={key} className={key ? 'is-on' : ''} onClick={() => setKey(!key)}>
            <svg viewBox="0 0 20 20" width="15" height="15" aria-hidden><circle cx="6" cy="7" r="2.4" fill="#9db4e0" /><circle cx="13.5" cy="7" r="2.4" fill="#ffc857" /><circle cx="6" cy="14" r="2.4" fill="#ff8a3d" /><circle cx="13.5" cy="14" r="2.4" fill="#ff3d6e" /></svg>
          </button>
        )}
      </div>
      {phone && key && (
        <div className="vi-map-key" style={{ right: window.innerWidth - vis.r + 52, top: vis.t + 10 }}>
          <Legend unplotted={unplotted} />
        </div>
      )}

      <div className={`vi-map-top${phone ? '' : ' is-center'}`} style={{ left: phone ? vis.l + 10 : clamp(tx, vis.l + 200, vis.r - 200), top: vis.t + (phone ? 6 : 4) }}>
        {!phone && (
          <div className="vi-yaxis" role="radiogroup" aria-label="Up axis">
            <span className="vi-yaxis-l">Up ↑</span>
            <button type="button" role="radio" aria-checked="true" className="is-on">7d price</button>
            <button type="button" role="radio" aria-checked="false" disabled title="Net flow is blank until the first 7 days of flow are captured">
              Net flow 7d <small>from 22 Dec 18:00 UTC</small>
            </button>
          </div>
        )}
      </div>
      {!phone && (
        <div className="vi-map-legend" style={{ left: vis.l + 14, top: vis.b + 6 }}>
          <Legend unplotted={unplotted} />
        </div>
      )}
    </div>
  );
}

function Legend({ unplotted }: { unplotted: number }) {
  return (
    <div className="vi-legend">
      <span className="vi-legend-row">
        <span className="vi-legend-k">Red signals</span>
        {HEAT.map((c, i) => (
          <span key={i} className="vi-legend-heat"><i style={{ background: c }} />{i === 3 ? '3+' : i}</span>
        ))}
      </span>
      <span className="vi-legend-row">
        <span className="vi-legend-size"><i style={{ width: 5, height: 5 }} /><i style={{ width: 8, height: 8 }} /><i style={{ width: 12, height: 12 }} /> size is pool TAO</span>
        <span className="vi-legend-size"><i className="is-ring" /> watchlist</span>
        <span className="vi-legend-young">{unplotted} too young to plot</span>
      </span>
    </div>
  );
}
