// PROTOTYPE, throwaway (issue #15). Variant H market map: every subnet a dot, 30d across, 7d up,
// symlog scales clamped at the edges, size = pool TAO, colour = red signal count, ring = watchlist.
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { QUADRANT_LABEL, TURN, RED_LABEL, type MarketRow, type Quadrant } from '../market';
import { HEAT, heat, sp, type Hot, type SetHot } from './VariantHParts';

type Dot = {
  r: MarketRow; n: number; x: number; y: number; rad: number;
  vx: number; vy: number; clampX: number; clampY: number; // clamp: -1 below, 1 above, 0 inside
};

const symlog = (v: number, c: number) => Math.sign(v) * Math.log10(1 + Math.abs(v) / c);

function domain(vals: number[]): [number, number] {
  const s = [...vals].sort((a, b) => a - b);
  const q = (p: number) => s[Math.round(p * (s.length - 1))];
  const lo = Math.min(-5, Math.max(s[0], q(0.03) * 1.8));
  const hi = Math.max(5, Math.min(s[s.length - 1], q(0.97) * 1.8));
  return [lo, hi];
}

const TICKS = [-75, -50, -25, -10, 0, 10, 25, 50, 100];

export function MarketMap({ rows, hot, setHot, onOpen, has }: {
  rows: MarketRow[]; hot: Hot; setHot: SetHot; onOpen: (n: number) => void; has: (n: number) => boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [tip, setTip] = useState<{ n: number; pinned: boolean } | null>(null);
  const lastType = useRef<string>('mouse');

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      const { width, height } = e.contentRect;
      // flushSync: draw at the new size in the same frame as the resize.
      if (width > 0 && height > 0) flushSync(() => setSize({ w: Math.round(width), h: Math.round(height) }));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const plotted = useMemo(() => rows.filter((r) => r.quadrant), [rows]);
  const dx = useMemo(() => domain(plotted.map((r) => r.s.cols.ch30.v!)), [plotted]);
  const dy = useMemo(() => domain(plotted.map((r) => r.s.cols.ch7.v!)), [plotted]);

  const geo = useMemo(() => {
    if (!size) return null;
    const { w, h } = size;
    const pad = { l: 34, r: w < 480 ? 58 : 74, t: 18, b: 26 };
    const cx = 10, cy = 5;
    const sx0 = symlog(dx[0], cx), sx1 = symlog(dx[1], cx), sy0 = symlog(dy[0], cy), sy1 = symlog(dy[1], cy);
    const X = (v: number) => pad.l + ((symlog(Math.max(dx[0], Math.min(dx[1], v)), cx) - sx0) / (sx1 - sx0)) * (w - pad.l - pad.r);
    const Y = (v: number) => pad.t + (1 - (symlog(Math.max(dy[0], Math.min(dy[1], v)), cy) - sy0) / (sy1 - sy0)) * (h - pad.t - pad.b);
    const maxPool = Math.max(...plotted.map((r) => r.s.cols.poolTao.v ?? 0)) || 1;
    const k = Math.min(w, h) / 560;
    const dots: Dot[] = plotted.map((r) => {
      const vx = r.s.cols.ch30.v!, vy = r.s.cols.ch7.v!;
      return {
        r, n: r.s.netuid, x: X(vx), y: Y(vy), vx, vy,
        rad: (2.6 + Math.sqrt((r.s.cols.poolTao.v ?? 0) / maxPool) * 14) * Math.max(0.7, Math.min(1.15, k)),
        clampX: vx > dx[1] ? 1 : vx < dx[0] ? -1 : 0, clampY: vy > dy[1] ? 1 : vy < dy[0] ? -1 : 0,
      };
    }).sort((a, b) => b.rad - a.rad);
    // Thin the ticks so labels never collide on narrow maps.
    const thin = (ts: number[], at: (t: number) => number, gap: number) => {
      const out: number[] = [];
      for (const t of ts) if (Math.abs(at(t) - at(0)) >= gap && out.every((o) => Math.abs(at(o) - at(t)) >= gap)) out.push(t);
      return out;
    };
    const tx = thin(TICKS.filter((t) => t > dx[0] && t < dx[1] && t !== 0), X, 34);
    const ty = thin(TICKS.filter((t) => t > dy[0] && t < dy[1] && t !== 0), Y, 18);
    return { w, h, pad, X, Y, dots, ox: X(0), oy: Y(0), tx, ty };
  }, [size, dx, dy, plotted]);

  const nearest = (e: React.PointerEvent | React.MouseEvent, touch: boolean): Dot | null => {
    if (!geo || !box.current) return null;
    const b = box.current.getBoundingClientRect();
    const px = e.clientX - b.left, py = e.clientY - b.top;
    let best: Dot | null = null, bd = Infinity;
    for (const d of geo.dots) {
      const dist = Math.hypot(d.x - px, d.y - py) - d.rad;
      if (dist < bd) { bd = dist; best = d; }
    }
    return bd <= (touch ? 22 : 10) ? best : null;
  };

  const onMove = (e: React.PointerEvent) => {
    lastType.current = e.pointerType;
    if (e.pointerType !== 'mouse') return;
    const d = nearest(e, false);
    if (d) { if (tip?.n !== d.n) { setTip({ n: d.n, pinned: false }); setHot([d.n], 'map'); } }
    else if (tip && !tip.pinned) { setTip(null); setHot(null); }
  };
  const onLeave = (e: React.PointerEvent) => {
    if (e.pointerType === 'mouse' && tip && !tip.pinned) { setTip(null); setHot(null); }
  };
  const onClick = (e: React.MouseEvent) => {
    const touch = lastType.current !== 'mouse';
    const d = nearest(e, touch);
    if (!touch) { if (d) onOpen(d.n); return; }
    if (!d) { setTip(null); setHot(null); return; }
    if (tip?.n === d.n && tip.pinned) { onOpen(d.n); return; }
    setTip({ n: d.n, pinned: true });
    setHot([d.n], 'map');
  };

  // A single netuid lit from another tile: show its callout on the map.
  const single = hot && hot.ids.size === 1 ? [...hot.ids][0] : null;
  const focusing = !!hot;
  const tipN = tip?.n ?? (hot?.src === 'tile' ? single : null);
  const tipDot = geo && tipN != null ? geo.dots.find((d) => d.n === tipN) : null;

  const counts = useMemo(() => {
    const c: Record<Quadrant, number> = { turningUp: 0, strong: 0, turningDown: 0, weak: 0 };
    plotted.forEach((r) => c[r.quadrant!]++);
    return c;
  }, [plotted]);

  // Edge labels for clamped outliers: in the right gutter when 30d runs off, beside the dot when 7d does.
  const outliers = useMemo(() => {
    if (!geo) return [];
    const gx = geo.w - geo.pad.r + 10;
    const list = geo.dots.filter((d) => d.clampX || d.clampY).map((d) => {
      const lines = d.clampX
        ? [`${d.n} ${sp(d.vx)}`, ...(d.clampY ? [`${sp(d.vy)} 7d`] : [])]
        : [`${d.n} ${sp(d.vy)} 7d`];
      const gutter = d.clampX === 1;
      return { d, lines, gutter, lx: gutter ? gx : d.x + d.rad + 5, ly: d.y };
    }).sort((a, b) => a.ly - b.ly);
    const g = list.filter((o) => o.gutter);
    for (let i = 1; i < g.length; i++) {
      const need = g[i - 1].ly + g[i - 1].lines.length * 12 + 2;
      if (g[i].ly < need) g[i].ly = need;
    }
    return list;
  }, [geo]);

  return (
    <div className="vh-map" ref={box} onPointerDown={(e) => { lastType.current = e.pointerType; }} onPointerMove={onMove} onPointerLeave={onLeave} onClick={onClick}>
      {geo && (
        <svg className={`vh-map-svg ${focusing ? 'is-focusing' : ''}`} viewBox={`0 0 ${geo.w} ${geo.h}`} role="img"
          aria-label={`Market map of ${plotted.length} subnets. Turning up ${counts.turningUp}, strong ${counts.strong}, turning down ${counts.turningDown}, weak ${counts.weak}.`}>
          <defs>
            <radialGradient id="vh-glow-up" cx="0" cy="0" r="1"><stop offset="0" stopColor="#3ddc97" stopOpacity=".16" /><stop offset="1" stopColor="#3ddc97" stopOpacity="0" /></radialGradient>
            <radialGradient id="vh-glow-dn" cx="1" cy="1" r="1"><stop offset="0" stopColor="#ffb547" stopOpacity=".12" /><stop offset="1" stopColor="#ffb547" stopOpacity="0" /></radialGradient>
          </defs>
          {/* quadrants */}
          <rect className="vh-q is-turningUp" x={geo.pad.l} y={geo.pad.t} width={geo.ox - geo.pad.l} height={geo.oy - geo.pad.t} />
          <rect className="vh-q is-strong" x={geo.ox} y={geo.pad.t} width={geo.w - geo.pad.r - geo.ox} height={geo.oy - geo.pad.t} />
          <rect className="vh-q is-weak" x={geo.pad.l} y={geo.oy} width={geo.ox - geo.pad.l} height={geo.h - geo.pad.b - geo.oy} />
          <rect className="vh-q is-turningDown" x={geo.ox} y={geo.oy} width={geo.w - geo.pad.r - geo.ox} height={geo.h - geo.pad.b - geo.oy} />
          {/* grid */}
          {geo.tx.map((t) => (
            <g key={`x${t}`} className="vh-tick">
              <line x1={geo.X(t)} x2={geo.X(t)} y1={geo.pad.t} y2={geo.h - geo.pad.b} />
              <text x={geo.X(t)} y={geo.h - geo.pad.b + 15} textAnchor="middle">{t > 0 ? '+' : ''}{t}%</text>
            </g>
          ))}
          {geo.ty.map((t) => (
            <g key={`y${t}`} className="vh-tick">
              <line x1={geo.pad.l} x2={geo.w - geo.pad.r} y1={geo.Y(t)} y2={geo.Y(t)} />
              <text x={geo.pad.l - 6} y={geo.Y(t) + 3.5} textAnchor="end">{t > 0 ? '+' : ''}{t}%</text>
            </g>
          ))}
          <line className="vh-zero" x1={geo.ox} x2={geo.ox} y1={geo.pad.t} y2={geo.h - geo.pad.b} />
          <line className="vh-zero" x1={geo.pad.l} x2={geo.w - geo.pad.r} y1={geo.oy} y2={geo.oy} />
          <text className="vh-axis" x={geo.w - geo.pad.r} y={geo.oy - 6} textAnchor="end">30d →</text>
          <text className="vh-axis" x={geo.ox + 6} y={geo.pad.t + 10}>7d ↑</text>
          {/* quadrant names */}
          <g className="vh-qname">
            <text x={geo.pad.l + 10} y={geo.pad.t + 18} className="is-turningUp">Turning up <tspan>{counts.turningUp}</tspan></text>
            <text x={geo.w - geo.pad.r - 10} y={geo.pad.t + 18} textAnchor="end" className="is-strong">Strong <tspan>{counts.strong}</tspan></text>
            <text x={geo.pad.l + 10} y={geo.h - geo.pad.b - 10} className="is-weak">Weak <tspan>{counts.weak}</tspan></text>
            <text x={geo.w - geo.pad.r - 10} y={geo.h - geo.pad.b - 10} textAnchor="end" className="is-turningDown">Turning down <tspan>{counts.turningDown}</tspan></text>
          </g>
          {/* dots, largest first so small ones stay on top */}
          <g className="vh-dots">
            {geo.dots.map((d) => {
              const dist = Math.hypot(d.x - geo.ox, d.y - geo.oy);
              const delay = Math.round(Math.sqrt(dist / Math.hypot(geo.w, geo.h)) * 520 + (d.n % 7) * 12);
              const isHot = !!hot?.ids.has(d.n);
              return (
                <g key={d.n} transform={`translate(${d.x.toFixed(1)},${d.y.toFixed(1)})`} className={`vh-dotg h${Math.min(3, d.r.reds.length)} ${isHot ? 'is-hot' : ''}`}>
                  <circle className="vh-dot" r={d.rad}
                    style={{ fill: heat(d.r.reds.length), '--fx': `${(geo.ox - d.x).toFixed(1)}px`, '--fy': `${(geo.oy - d.y).toFixed(1)}px`, '--d': `${delay}ms` } as React.CSSProperties} />
                  {d.r.turns.length > 0 && <circle className="vh-dot-turn" r={d.rad + 2.5} />}
                  {has(d.n) && <circle className="vh-dot-watch" r={d.rad + (d.r.turns.length ? 5 : 3)} />}
                </g>
              );
            })}
          </g>
          {/* outlier labels */}
          <g className="vh-outliers">
            {outliers.map((o) => (
              <g key={o.d.n}>
                {o.gutter && <path className="vh-out-arrow" d={`M${geo.w - geo.pad.r + 1},${o.d.y - 3.5}l4,3.5l-4,3.5`} />}
                {o.d.clampY === 1 && !o.gutter && <path className="vh-out-arrow" d={`M${o.d.x - 3.5},${o.d.y - o.d.rad - 3}l3.5,-4l3.5,4`} />}
                <text x={o.lx} y={o.ly + 3.5}>
                  {o.lines.map((t, i) => <tspan key={i} x={o.lx} dy={i ? 12 : 0} className={i ? 'is-sub' : ''}>{t}</tspan>)}
                </text>
              </g>
            ))}
          </g>
          {/* hot rings on top */}
          {hot && hot.ids.size <= 12 && geo.dots.filter((d) => hot.ids.has(d.n)).map((d) => (
            <g key={`h${d.n}`} transform={`translate(${d.x},${d.y})`} className="vh-hot">
              <circle className="vh-hot-ring" r={d.rad + 4} />
              <circle key={`p${d.n}`} className="vh-hot-pulse" r={d.rad + 4} />
            </g>
          ))}
        </svg>
      )}
      {geo && tipDot && (
        <MapTip d={tipDot} w={geo.w} h={geo.h} pinned={!!tip?.pinned} compact={!tip} onOpen={() => onOpen(tipDot.n)} />
      )}
    </div>
  );
}

function MapTip({ d, w, h, pinned, compact, onOpen }: { d: Dot; w: number; h: number; pinned: boolean; compact: boolean; onOpen: () => void }) {
  const s = d.r.s;
  const left = d.x > w * 0.62;
  const top = Math.max(8, Math.min(h - 150, d.y - 30));
  const style: React.CSSProperties = left ? { right: w - d.x + d.rad + 10, top } : { left: d.x + d.rad + 10, top };
  return (
    <div className={`vh-tip ${pinned ? 'is-pinned' : ''} ${compact ? 'is-compact' : ''}`} style={style}
      role={pinned ? 'button' : undefined} tabIndex={pinned ? 0 : -1}
      onClick={(e) => { e.stopPropagation(); if (pinned) onOpen(); }}>
      <div className="vh-tip-head">
        <span className="vh-tip-n">{s.netuid}</span>
        <span className="vh-tip-name">{s.name}</span>
        {d.r.quadrant && <span className={`vh-tip-q is-${d.r.quadrant}`}>{QUADRANT_LABEL[d.r.quadrant]}</span>}
      </div>
      {!compact && (
        <>
          <div className="vh-tip-figs">
            <span><b className={d.vx >= 0 ? 'is-up' : 'is-down'}>{sp(d.vx)}</b> 30d</span>
            <span><b className={d.vy >= 0 ? 'is-up' : 'is-down'}>{sp(d.vy)}</b> 7d</span>
          </div>
          {d.r.turns.map((t) => <div key={t.kind} className={`vh-tip-turn is-${TURN[t.kind].tone}`}>{TURN[t.kind].label}</div>)}
          {d.r.reds.length > 0 && (
            <div className="vh-tip-reds">
              <span className="vh-tip-dot" style={{ background: heat(d.r.reds.length) }} />
              {d.r.reds.map((k) => RED_LABEL[k]).join(' · ')}
            </div>
          )}
          <div className="vh-tip-hint">{pinned ? 'Tap again to open' : 'Click to open'}</div>
        </>
      )}
    </div>
  );
}

export function MapLegend({ unplotted }: { unplotted: number }) {
  return (
    <div className="vh-map-foot">
      <span className="vh-legend" aria-label="Dot colour is the red signal count">
        {HEAT.map((c, i) => <span key={c} className="vh-legend-sw" style={{ background: c }}>{i === 3 ? '3+' : i}</span>)}
        <span className="vh-legend-t">red signals</span>
      </span>
      <span className="vh-legend-t"><span className="vh-legend-ring" />turning point</span>
      <span className="vh-legend-t">size = pool TAO</span>
      <span className="vh-legend-t vh-young">{unplotted} too young to plot</span>
    </div>
  );
}
