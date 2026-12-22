// PROTOTYPE, throwaway (issue #15). Variant G market map, the hero. Every subnet a dot:
// 30d price change across, 7d up, on a clamped symmetric log scale centred at zero.
// Size = pool TAO, colour = red-signal count, white core = a turning-point rule hit, ring = watchlist.
import { useEffect, useMemo, useRef, useState, type MouseEvent as RMouseEvent, type PointerEvent as RPointerEvent } from 'react';
import { QUADRANT_LABEL, RED_LABEL, TURN, type MarketRow, type Quadrant } from '../market';
import type { Pass } from '../types';
import { Mark } from './VariantGCharts';
import { heat, plural, RedIcon, signed, TurnGlyph } from './VariantGParts';

const XC = 10, XMAX = 120, YC = 5, YMAX = 60;
const slog = (v: number, c: number) => Math.sign(v) * Math.log1p(Math.abs(v) / c);
// Normalised position in [-1, 1]; values past the clamp pin to the edge.
export const nx = (v: number) => Math.max(-1, Math.min(1, slog(v, XC) / slog(XMAX, XC)));
export const ny = (v: number) => Math.max(-1, Math.min(1, slog(v, YC) / slog(YMAX, YC)));

function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const set = () => { const r = el.getBoundingClientRect(); setSize({ w: r.width, h: r.height }); };
    set();
    const ro = new ResizeObserver(set);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
}

const radiusOf = (pool: number, max: number, phone: boolean) =>
  Math.min(phone ? 15 : 22, (phone ? 2.2 : 3) + (phone ? 13 : 19) * Math.sqrt(Math.max(0, pool) / max));

type Dot = {
  r: MarketRow; n: number; x: number; y: number; rad: number; h: number; turn: boolean;
  pinX: boolean; pinY: boolean; delay: number; fx: number; fy: number;
};

const Q_CORNER: Record<Quadrant, { gx: number; gy: number }> = {
  turningUp: { gx: 0, gy: 0 }, strong: { gx: 1, gy: 0 }, turningDown: { gx: 1, gy: 1 }, weak: { gx: 0, gy: 1 },
};

export function MarketMap({ rows, pass, has, match, onOpen }: {
  rows: MarketRow[]; pass: Pass; has: (n: number) => boolean; match: Set<number> | null;
  onOpen: (n: number, el: HTMLElement | null) => void;
}) {
  const [ref, { w, h }] = useSize<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const [sel, setSel] = useState<number | null>(null);
  const ptype = useRef('mouse');
  const phone = w > 0 && w < 640;
  const m = phone ? { l: 18, r: 18, t: 18, b: 34 } : { l: 56, r: 56, t: 34, b: 46 };
  const pw = Math.max(0, w - m.l - m.r), ph = Math.max(0, h - m.t - m.b);
  const cx = m.l + pw / 2, cy = m.t + ph / 2;

  const plotted = useMemo(() => rows.filter((r) => r.quadrant && r.s.cols.ch7.v != null && r.s.cols.ch30.v != null), [rows]);
  const unplotted = rows.length - plotted.length;
  const maxPool = useMemo(() => Math.max(1, ...rows.map((r) => r.s.cols.poolTao.v ?? 0)), [rows]);
  const radius = (pool: number) => radiusOf(pool, maxPool, phone);

  const dots: Dot[] = useMemo(() => {
    if (!pw) return [];
    const byPool = [...plotted].sort((a, b) => (b.s.cols.poolTao.v ?? 0) - (a.s.cols.poolTao.v ?? 0));
    const n = byPool.length;
    return byPool.map((r, k) => {
      const c30 = r.s.cols.ch30.v!, c7 = r.s.cols.ch7.v!;
      const x = cx + nx(c30) * (pw / 2), y = cy - ny(c7) * (ph / 2);
      return {
        r, n: r.s.netuid, x, y, rad: radiusOf(r.s.cols.poolTao.v ?? 0, maxPool, phone), h: heat(r.reds.length), turn: r.turns.length > 0,
        pinX: Math.abs(c30) > XMAX, pinY: Math.abs(c7) > YMAX,
        delay: Math.round(40 + 360 * Math.pow(k / Math.max(1, n - 1), 0.6)),
        fx: (cx - x) * 0.6, fy: (cy - y) * 0.6,
      };
    });
  }, [plotted, pw, ph, cx, cy, phone, maxPool]);

  const counts = useMemo(() => {
    const c: Record<Quadrant, number> = { turningUp: 0, strong: 0, turningDown: 0, weak: 0 };
    plotted.forEach((r) => { c[r.quadrant!]++; });
    return c;
  }, [plotted]);

  // Outlier labels at the edges, nudged apart along their edge.
  const labels = useMemo(() => {
    const out: { n: number; x: number; y: number; text: string; anchor: 'start' | 'end' | 'middle' }[] = [];
    dots.forEach((d) => {
      if (!d.pinX && !d.pinY) return;
      const c30 = d.r.s.cols.ch30.v!, c7 = d.r.s.cols.ch7.v!;
      const v = [d.pinX && `${signed(c30)} 30d`, d.pinY && `${signed(c7)} 7d`].filter(Boolean).join(', ');
      const text = `SN${d.n} ${v}`;
      if (d.pinX) out.push({ n: d.n, x: d.x + (c30 > 0 ? -d.rad - 8 : d.rad + 8), y: d.y + 4, text, anchor: c30 > 0 ? 'end' : 'start' });
      else out.push({ n: d.n, x: d.x, y: c7 > 0 ? d.y + d.rad + 15 : d.y - d.rad - 8, text, anchor: 'middle' });
    });
    out.sort((a, b) => a.y - b.y);
    for (let i = 1; i < out.length; i++) {
      const p = out[i - 1], q = out[i];
      if (Math.abs(p.x - q.x) < 120 && q.y - p.y < 15) q.y = p.y + 15;
    }
    return out;
  }, [dots]);

  const find = (e: RPointerEvent | RMouseEvent, tol: number) => {
    // the svg scales to its box (viewBox, meet); map the pointer back into plot units
    const rect = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
    const k = Math.min(rect.width / w, rect.height / h) || 1;
    const px = (e.clientX - rect.left - (rect.width - w * k) / 2) / k;
    const py = (e.clientY - rect.top - (rect.height - h * k) / 2) / k;
    let best: Dot | null = null, bd = Infinity;
    for (const d of dots) {
      const dist = Math.hypot(d.x - px, d.y - py) - d.rad;
      if (dist < bd) { bd = dist; best = d; }
    }
    return best && bd <= tol ? best.n : null;
  };

  const onMove = (e: RPointerEvent<SVGSVGElement>) => {
    if (e.pointerType === 'touch') return;
    setHover(find(e, 12));
  };
  const onClick = (e: RMouseEvent<SVGSVGElement>) => {
    const touch = ptype.current === 'touch';
    const n = find(e, touch ? 22 : 12);
    if (touch) {
      if (n == null) setSel(null);
      else if (n === sel) onOpen(n, ref.current);
      else setSel(n);
    } else if (n != null) onOpen(n, ref.current);
  };

  const focus = hover ?? sel;
  const fd = focus != null ? dots.find((d) => d.n === focus) : undefined;

  const xt = phone ? [-50, -10, 10, 50] : [-50, -20, -5, 5, 20, 50, 100];
  const yt = phone ? [-20, -5, 5, 20] : [-40, -20, -10, -5, 5, 10, 20, 40];
  const qName = (k: Quadrant, x: number, y: number, anchor: 'start' | 'end', below: boolean) => (
    <g className={`vg-qname vg-q-${k}`}>
      <text x={x} y={below ? y : y} textAnchor={anchor} className="vg-qname-t">{QUADRANT_LABEL[k]}</text>
      <text x={x} y={below ? y + (phone ? 16 : 22) : y + (phone ? 16 : 22)} textAnchor={anchor} className="vg-qname-n">{plural(counts[k], 'subnet')}</text>
    </g>
  );
  const ins = phone ? 10 : 22;
  const flowNote = /(\d{4})-(\d{2})-(\d{2}) (\d{2}:\d{2})/.exec(rows.find((r) => r.s.cols.flow7.note)?.s.cols.flow7.note ?? '');
  const flowFrom = flowNote ? `from ${new Date(`${flowNote[1]}-${flowNote[2]}-${flowNote[3]}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })} ${flowNote[4]} UTC` : 'not yet available';
  const sample = [1000, 10000, 100000].filter((v) => v <= maxPool * 1.2);

  return (
    <section className="vg-mapsec" aria-labelledby="vg-map-title">
      <div className="vg-map-head">
        <div>
          <h2 id="vg-map-title" className="vg-hd2">Market map</h2>
          <p className="vg-sub">Every subnet by its price change. Across: 30 days. Up: 7 days.</p>
        </div>
        <div className="vg-seg" role="group" aria-label="Vertical axis">
          <button type="button" aria-pressed="true" className="is-on">7d price</button>
          <button type="button" disabled title={`Net flow 7d, ${flowFrom}`}>Net flow 7d <small>{flowFrom}</small></button>
        </div>
      </div>
      <div ref={ref} className="vg-map" tabIndex={-1}>
        {w > 0 && h > 0 && (
          <svg
            viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="xMidYMid meet" className="vg-map-svg"
            role="img"
            aria-label={`Market map of ${plotted.length} subnets. Turning up ${counts.turningUp}, Strong ${counts.strong}, Turning down ${counts.turningDown}, Weak ${counts.weak}. ${unplotted} too young to plot.`}
            onPointerDown={(e) => { ptype.current = e.pointerType; }}
            onPointerMove={onMove}
            onPointerLeave={() => setHover(null)}
            onClick={onClick}
            style={{ cursor: hover != null ? 'pointer' : 'default' }}
          >
            <defs>
              {(Object.keys(Q_CORNER) as Quadrant[]).map((k) => (
                <radialGradient key={k} id={`vg-qg-${k}`} cx={Q_CORNER[k].gx} cy={Q_CORNER[k].gy} r="1.05">
                  <stop offset="0" className={`vg-qstop vg-q-${k}`} stopOpacity=".34" />
                  <stop offset=".55" className={`vg-qstop vg-q-${k}`} stopOpacity=".08" />
                  <stop offset="1" className={`vg-qstop vg-q-${k}`} stopOpacity="0" />
                </radialGradient>
              ))}
              {[0, 1, 2, 3].map((k) => (
                <radialGradient key={k} id={`vg-halo-${k}`}>
                  <stop offset="0" className={`vg-hstop vg-h${k}`} stopOpacity={k ? '.55' : '.18'} />
                  <stop offset="1" className={`vg-hstop vg-h${k}`} stopOpacity="0" />
                </radialGradient>
              ))}
            </defs>
            <g className="vg-fields">
              <rect x={m.l} y={m.t} width={pw / 2} height={ph / 2} fill="url(#vg-qg-turningUp)" />
              <rect x={cx} y={m.t} width={pw / 2} height={ph / 2} fill="url(#vg-qg-strong)" />
              <rect x={cx} y={cy} width={pw / 2} height={ph / 2} fill="url(#vg-qg-turningDown)" />
              <rect x={m.l} y={cy} width={pw / 2} height={ph / 2} fill="url(#vg-qg-weak)" />
            </g>
            <g className="vg-gridlines">
              {xt.map((v) => <line key={`x${v}`} x1={cx + nx(v) * pw / 2} x2={cx + nx(v) * pw / 2} y1={m.t} y2={m.t + ph} />)}
              {yt.map((v) => <line key={`y${v}`} y1={cy - ny(v) * ph / 2} y2={cy - ny(v) * ph / 2} x1={m.l} x2={m.l + pw} />)}
            </g>
            <g className="vg-zero">
              <line x1={cx} x2={cx} y1={m.t - 6} y2={m.t + ph + 6} />
              <line y1={cy} y2={cy} x1={m.l - 6} x2={m.l + pw + 6} />
            </g>
            <g className="vg-ticks">
              {xt.map((v) => <text key={`x${v}`} x={cx + nx(v) * pw / 2} y={m.t + ph + 16} textAnchor="middle">{signed(v)}</text>)}
              {!phone && yt.map((v) => <text key={`y${v}`} x={m.l - 10} y={cy - ny(v) * ph / 2 + 4} textAnchor="end">{signed(v)}</text>)}
              {phone && yt.map((v) => <text key={`y${v}`} x={cx + 4} y={cy - ny(v) * ph / 2 - 3} textAnchor="start">{signed(v)}</text>)}
              <text x={m.l + pw} y={m.t + ph + (phone ? 30 : 36)} textAnchor="end" className="vg-axcap">30d change →</text>
              <text x={m.l} y={m.t + ph + (phone ? 30 : 36)} textAnchor="start" className="vg-axcap">← 30d change</text>
              <text x={cx + 8} y={m.t + 4} textAnchor="start" className="vg-axcap">↑ 7d change</text>
            </g>
            {qName('turningUp', m.l + ins, m.t + ins + (phone ? 14 : 28), 'start', false)}
            {qName('strong', m.l + pw - ins, m.t + ins + (phone ? 14 : 28), 'end', false)}
            {qName('turningDown', m.l + pw - ins, m.t + ph - ins - (phone ? 18 : 24), 'end', true)}
            {qName('weak', m.l + ins, m.t + ph - ins - (phone ? 18 : 24), 'start', true)}

            <g className="vg-dots">
              {dots.map((d) => (
                <g key={d.n} transform={`translate(${d.x.toFixed(1)} ${d.y.toFixed(1)})`} className={`vg-dot vg-h${d.h}${match && !match.has(d.n) ? ' is-dim' : ''}${match && match.has(d.n) ? ' is-match' : ''}${focus === d.n ? ' is-focus' : ''}`}>
                  <g className="vg-dot-in" style={{ ['--fx' as string]: `${d.fx.toFixed(1)}px`, ['--fy' as string]: `${d.fy.toFixed(1)}px`, ['--d' as string]: `${d.delay}ms` }}>
                    {d.h > 0 && <circle r={d.rad * 2.1} fill={`url(#vg-halo-${d.h})`} className="vg-halo" />}
                    <circle r={d.rad} className="vg-dot-c" />
                    {d.turn && <circle r={Math.max(1.6, d.rad * 0.34)} className="vg-core" />}
                    {has(d.n) && <circle r={d.rad + 3.5} className="vg-ring" />}
                    {(d.pinX || d.pinY) && (
                      <path className="vg-pin" d={d.pinX
                        ? (d.r.s.cols.ch30.v! > 0 ? `M${d.rad + 3} -4l4 4-4 4` : `M${-d.rad - 3} -4l-4 4 4 4`)
                        : (d.r.s.cols.ch7.v! > 0 ? `M-4 ${-d.rad - 3}l4 -4 4 4` : `M-4 ${d.rad + 3}l4 4 4-4`)} />
                    )}
                  </g>
                </g>
              ))}
            </g>
            <g className="vg-outliers">
              {labels.map((l) => <text key={l.n} x={l.x} y={l.y} textAnchor={l.anchor}>{l.text}</text>)}
            </g>
          </svg>
        )}
        {fd && <MapTip d={fd} w={w} h={h} phone={phone} pass={pass} touch={sel === fd.n && hover == null} onOpen={() => onOpen(fd.n, ref.current)} />}
      </div>
      <div className="vg-legend">
        <span className="vg-leg">
          <span className="vg-leg-k">Size</span>
          {sample.map((v) => {
            const r = radius(v);
            return <span key={v} className="vg-leg-i"><svg width={r * 2 + 2} height={r * 2 + 2} aria-hidden><circle cx={r + 1} cy={r + 1} r={r} className="vg-leg-size" /></svg>{v >= 1000 ? `${v / 1000}k` : v}</span>;
          })}
          <span className="vg-leg-u">TAO in pool</span>
        </span>
        <span className="vg-leg">
          <span className="vg-leg-k">Heat</span>
          {['None', '1', '2', '3+'].map((t, k) => <span key={k} className="vg-leg-i"><span className={`vg-leg-dot vg-h${k}`} />{t}</span>)}
          <span className="vg-leg-u">red signals</span>
        </span>
        <span className="vg-leg">
          <span className="vg-leg-i"><svg width={16} height={16} aria-hidden><circle cx={8} cy={8} r={6} className="vg-leg-size" /><circle cx={8} cy={8} r={2.2} className="vg-core" /></svg>Turning point</span>
          <span className="vg-leg-i"><svg width={18} height={18} aria-hidden><circle cx={9} cy={9} r={4.5} className="vg-leg-size" /><circle cx={9} cy={9} r={7.5} className="vg-ring" /></svg>Watchlist</span>
        </span>
        <span className="vg-leg vg-leg-note">{unplotted} too young to plot · scale is log, past ±{XMAX}% 30d and ±{YMAX}% 7d pinned to the edge</span>
      </div>
    </section>
  );
}

function MapTip({ d, w, h, phone, pass, touch, onOpen }: { d: Dot; w: number; h: number; phone: boolean; pass: Pass; touch: boolean; onOpen: () => void }) {
  const s = d.r.s;
  const TW = phone ? 214 : 232;
  const TH = 112 + 24 * (d.r.turns.length + Math.max(1, d.r.reds.length));
  const off = d.rad + 10;
  let left: number, top: number;
  if (phone) {
    left = Math.max(8, Math.min(w - TW - 8, d.x - TW / 2));
    top = d.y > TH + off + 8 ? d.y - off - TH : d.y + off;
  } else {
    left = d.x > w * 0.6 ? d.x - off - TW : d.x + off;
    top = Math.max(8, Math.min(h - TH - 8, d.y - TH / 2));
  }
  const style = { left, top, width: TW };
  return (
    <div className={`vg-tip${touch ? ' is-touch' : ''}`} style={style} onClick={onOpen} role={touch ? 'button' : undefined} tabIndex={touch ? 0 : undefined}>
      <div className="vg-tip-head">
        <span className="vg-sn">SN{s.netuid}</span>
        <b className="vg-tip-name">{s.name}</b>
      </div>
      <div className="vg-tip-q">{QUADRANT_LABEL[d.r.quadrant!]}</div>
      <div className="vg-tip-figs">
        <span><small>30d</small><b className={`vg-t-${(s.cols.ch30.v ?? 0) >= 0 ? 'up' : 'down'}`}>{signed(s.cols.ch30.v)}</b><Mark fig={s.cols.ch30} spec={pass.spec} reviewedSpec={pass.reviewedSpec} /></span>
        <span><small>7d</small><b className={`vg-t-${(s.cols.ch7.v ?? 0) >= 0 ? 'up' : 'down'}`}>{signed(s.cols.ch7.v)}</b><Mark fig={s.cols.ch7} spec={pass.spec} reviewedSpec={pass.reviewedSpec} /></span>
      </div>
      {d.r.turns.map((t) => (
        <div key={t.kind} className={`vg-tip-row vg-t-${TURN[t.kind].tone}`}><TurnGlyph kind={t.kind} /><span>{TURN[t.kind].label}</span></div>
      ))}
      {d.r.reds.length > 0 ? d.r.reds.map((k) => (
        <div key={k} className={`vg-tip-row vg-tip-red vg-h${d.h}`}><RedIcon kind={k} size={14} /><span>{RED_LABEL[k]}</span></div>
      )) : <div className="vg-tip-row vg-tip-calm">No red signals</div>}
      <div className="vg-tip-hint">{touch ? 'Tap again to open' : 'Click to open'}</div>
    </div>
  );
}
