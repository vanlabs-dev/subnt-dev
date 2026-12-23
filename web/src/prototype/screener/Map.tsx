// PROTOTYPE, throwaway (issue #15). Market map: the canvas behind everything, copied from Variant I.
// X = 30d price change, Y = 7d price change, 7d with the longs out, or Net flow 7d (issue #22), symlog per axis, outliers pinned to the edge with a label.
// Pan by drag, zoom by wheel or pinch, reset. Hover (mouse) or tap (touch) shows the tip; click or a second tap opens.
// The marks come from the variant's renderer; everything else is shared.
import { useEffect, useMemo, useRef, useState } from 'react';
import { LONG_HELD_PCT, QUADRANT_LABEL, RED_LABEL, TURN, type MarketRow, type Quadrant, type UpAxis } from '../market';
import type { Pass } from '../types';
import { PLAIN_D, discD, outerR, type Logos, type MarkIn, type MarkRenderer, type MarkState } from './Marks';
import { C, StatusMark, signed } from './Parts';

export type Rect = { l: number; t: number; r: number; b: number };
type View = { k: number; tx: number; ty: number };
type Dot = { row: MarketRow; n: number; wx: number; wy: number; d: number; top: boolean; pin: string; delay: number; u: number; v: number; ghosts: Ghost[] };
type Ghost = { kind: 'long' | 'short'; wx: number; wy: number };
type Box = { x: number; y: number; w: number; h: number };

const CX = 15; // symlog constant for 30d
const CY: Record<UpAxis, number> = { ch7: 5, ch7LongsOut: 5, flow7: 2 }; // symlog constant per up axis; flow is % of pool, tighter than price
const YTICKS: Record<UpAxis, number[]> = { ch7: [-30, -10, -3, 0, 3, 10, 30], ch7LongsOut: [-30, -10, -3, 0, 3, 10, 30], flow7: [-30, -10, -3, -1, 0, 1, 3, 10, 30] };
const UP_NAME: Record<UpAxis, string> = { ch7: '7-day price change', ch7LongsOut: '7-day price change with the longs out', flow7: 'net flow over 7 days' };
// issue #22: a mark held up by buying longs draws a tether to its other spot. On the price axis the tether
// runs to where the Longs-out price puts it; on the Longs-out axis it runs up to where the price shows it.
const TETHER_PCT = LONG_HELD_PCT; // the line and the amber ring mean the same thing
// Shorts: a grey line up to where the price sits with every short bought back. Not a Red signal, so no amber.
const SHORT_TETHER_PCT = 5;
const shortsOut = (x: number, disc: number) => ((1 + x / 100) * (1 + disc / 100) - 1) * 100;
const KMIN = 0.5;
const KMAX = 10;
const TOP_POOL = 12;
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
  pass, rows, refRect: ref, vis, phone, reduced, focusN, selN, isWatched, onOpen, unplotted, up, canFlow, onAxis, marks, logos,
  strip = true, controls = true, zoom = null, labelAll = false,
}: {
  pass: Pass; rows: MarketRow[]; refRect: Rect; vis: Rect; phone: boolean; reduced: boolean;
  focusN: number | null; selN: number | null; isWatched: (n: number) => boolean;
  onOpen: (n: number) => void; unplotted: number; up: UpAxis; canFlow: boolean; onAxis: (a: UpAxis) => void;
  marks: MarkRenderer; logos: Logos;
  // issue #30: phone variants move the up-axis picker into their own bar, and the post view drops every control
  strip?: boolean; controls?: boolean;
  // issue #30: a phone shows one quadrant at a time, zoomed to fill the map, every mark labelled where room allows
  zoom?: Quadrant | null; labelAll?: boolean;
}) {
  // ---------- world ----------
  const hw = w(ref) / 2 - (phone ? 34 : 84);
  const hh = h(ref) / 2 - (phone ? 40 : 54);
  const { dots, dx, dy } = useMemo(() => {
    const plotted = rows.filter((r) => r.quadrant);
    const dx = p96(plotted.map((r) => symlog(r.across!, CX))) * 1.04;
    const dy = p96(plotted.map((r) => symlog(r.up!, CY[up]))) * 1.04;
    const maxPool = Math.max(...plotted.map((r) => r.s.cols.poolTao.v ?? 0), 1);
    const topSet = new Set([...plotted].sort((a, b) => (b.s.cols.poolTao.v ?? 0) - (a.s.cols.poolTao.v ?? 0)).slice(0, TOP_POOL).map((r) => r.s.netuid));
    const dots: Dot[] = plotted.map((row) => {
      const fu = symlog(row.across!, CX) / dx;
      const fv = symlog(row.up!, CY[up]) / dy;
      const u = clamp(fu, -1, 1), v = clamp(fv, -1, 1);
      const pin = Math.abs(fu) > 1 ? signed(row.across) : Math.abs(fv) > 1 ? signed(row.up) : '';
      const c = row.s.cols;
      const at = (kind: Ghost['kind'], x: number | null, y: number | null): Ghost[] =>
        x == null || y == null ? [] : [{ kind, wx: clamp(symlog(x, CX) / dx, -1.06, 1.06) * hw, wy: -clamp(symlog(y, CY[up]) / dy, -1.06, 1.06) * hh }];
      const ghosts: Ghost[] = [];
      if (up !== 'flow7' && (c.longPremium.v ?? 0) >= TETHER_PCT) {
        ghosts.push(...(up === 'ch7' ? at('long', c.ch30LongsOut.v, c.ch7LongsOut.v) : at('long', c.ch30.v, c.ch7.v)));
      }
      const disc = c.shortDiscount.v ?? 0;
      if (up !== 'flow7' && disc >= SHORT_TETHER_PCT && row.across != null && row.up != null) {
        ghosts.push(...at('short', shortsOut(row.across, disc), shortsOut(row.up, disc)));
      }
      const d = discD(row.s.cols.poolTao.v ?? 0, maxPool);
      const dist = Math.hypot(u, v) / Math.SQRT2;
      const delay = Math.round(80 + 560 * Math.pow(dist, 0.8) + (row.s.netuid % 7) * 9);
      return { row, n: row.s.netuid, wx: u * hw, wy: -v * hh, d, top: topSet.has(row.s.netuid), pin, delay, u, v, ghosts };
    }).sort((a, b) => b.d - a.d);
    return { dots, dx, dy };
  }, [rows, hw, hh, up]);
  const byN = useMemo(() => new Map(dots.map((d) => [d.n, d])), [dots]);

  // ---------- view ----------
  // home: the whole cloud, or with zoom one quadrant filling the visible rect (a little past the axes)
  // home: the whole cloud, or with zoom the bounding box of that quadrant's marks, padded for logos and labels
  const home = (): View => {
    const base = homeView(vis, ref);
    const zd = zoom ? dots.filter((d) => d.row.quadrant === zoom) : [];
    if (!zd.length) return base;
    const xs = zd.map((d) => d.wx), ys = zd.map((d) => d.wy);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const padL = 44, padR = 96, padT = 40, padB = 40; // right: labels sit beside marks, and the map controls
    const k = clamp(Math.min((w(vis) - padL - padR) / Math.max(x1 - x0, 1), (h(vis) - padT - padB) / Math.max(y1 - y0, 1)), base.k, KMAX);
    return { k, tx: vis.l + padL + (w(vis) - padL - padR) / 2 - k * (x0 + x1) / 2, ty: vis.t + padT + (h(vis) - padT - padB) / 2 - k * (y0 + y1) / 2 };
  };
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
    const start = home();
    return d ? focusView(d, 1.25, start) : start;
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
  const visKey = `${vis.l},${vis.t},${vis.r},${vis.b},${hw},${hh},${zoom}`;
  const mounted = useRef(false);
  useEffect(() => {
    if (!mounted.current) { mounted.current = true; return; }
    const d = target != null ? byN.get(target) : undefined;
    if (zoom && !d) userView.current = null; // a new quadrant drops the old pan
    if (d) fly(focusView(d, selN != null ? 1.25 : 1.5, userView.current ?? home()));
    else fly(userView.current ?? home());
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

  // ---------- marks ----------
  const { k, tx, ty } = view;
  const sx = (d: Dot) => tx + k * d.wx;
  const sy = (d: Dot) => ty + k * d.wy;
  const stateOf = (n: number): MarkState => (n === selN ? 'sel' : n === focusN || n === tip ? 'hover' : null);
  const changed = new Set(pass.changes.map((c) => c.netuid));
  const markIn = (d: Dot): MarkIn => {
    const watched = isWatched(d.n);
    return {
      n: d.n, d: d.d, logo: logos.src[d.n] ?? null, light: logos.light.has(d.n), reds: d.row.reds.length, watched,
      notable: d.top || watched || changed.has(d.n) || d.row.turns.length > 0 || d.row.reds.length > 0,
    };
  };
  const geo = (d: Dot, state: MarkState) => {
    const m = markIn(d);
    const face = marks.face(m, k, state);
    const r = face ? d.d / 2 : PLAIN_D / 2;
    return { m, face, r, o: outerR(m, r, state) };
  };
  const Mark = marks.Mark;

  // labels: selected, focused, pinned outliers, turning points, watchlist; greedy collision skip
  const labelled = useMemo(() => {
    const pri = (d: Dot) =>
      d.n === selN ? 0 : d.n === focusN ? 1 : d.pin ? 2 : d.row.turns.length ? 3 : isWatched(d.n) ? 4 : labelAll ? 5 + 1 / (1 + d.d) : 9;
    return dots.filter((d) => pri(d) < 9 && (!zoom || d.row.quadrant === zoom || d.n === selN)).sort((a, b) => pri(a) - pri(b));
  }, [dots, selN, focusN, isWatched, labelAll, zoom]);
  // Fixed text is placed first, each claiming a box; map labels then skip any box already taken.
  // Text widths are estimates (IBM Plex Sans averages about 0.55em a character).
  const boxes: Box[] = [];
  const taken = (box: Box) => boxes.some((b) => b.x < box.x + box.w && box.x < b.x + b.w && b.y < box.y + box.h && box.y < b.y + b.h);
  const ctl: Box = { x: vis.r - 50, y: vis.t + 6, w: 46, h: phone ? 74 : 106 };
  boxes.push(ctl);

  // quadrant names sit in the margin outside the cloud, top pair above it, bottom pair below it,
  // and stay inside the visible map: clear of its edges, the controls and the rail
  const counts = rows.reduce<Record<string, number>>((m, r) => { if (r.quadrant) m[r.quadrant] = (m[r.quadrant] ?? 0) + 1; return m; }, {});
  const nameCh = phone ? 7.7 : 9.9, countCh = phone ? 6 : 6.6, nameH = phone ? 16 : 20;
  const quads = ([
    { q: 'turningUp', x: -hw, y: -hh, anchor: 'start', top: true },
    { q: 'strong', x: hw, y: -hh, anchor: 'end', top: true },
    { q: 'turningDown', x: hw, y: hh, anchor: 'end', top: false },
    { q: 'weak', x: -hw, y: hh, anchor: 'start', top: false },
  ] as const).filter(() => !zoom).map(({ q, x, y, anchor, top }) => {
    const tw = QUADRANT_LABEL[q].length * nameCh + `  ${counts[q] ?? 0} subnets`.length * countCh;
    const rMax = (top && anchor === 'end' ? ctl.x : vis.r) - 10;
    const raw = tx + k * x;
    const px = anchor === 'start' ? clamp(raw, vis.l + 12, rMax - tw) : clamp(raw, vis.l + 12 + tw, rMax);
    const rawY = ty + k * y + (top ? -(phone ? 12 : 16) : phone ? 30 : 36);
    const py = top ? clamp(rawY, vis.t + nameH + 2, vis.b - 40) : clamp(rawY, vis.t + 60, vis.b - (phone ? 16 : 18));
    boxes.push({ x: anchor === 'start' ? px : px - tw, y: py - nameH + 4, w: tw, h: nameH });
    return { q, px, py, anchor };
  });

  // logo marks are obstacles too, so no tick or label sits on a subnet's logo
  for (const d of dots) {
    const g = geo(d, stateOf(d.n));
    if (g.face) boxes.push({ x: sx(d) - g.o, y: sy(d) - g.o, w: 2 * g.o, h: 2 * g.o });
  }

  // ticks on the frame: 30d along the bottom edge, the up axis along the left edge; the axis title
  // takes the bottom centre, where the 0 tick would be
  const xticks = [-50, -20, 0, 20, 50, 100, 200].filter((t) => Math.abs(symlog(t, CX)) <= dx);
  const yticks = YTICKS[up].filter((t) => Math.abs(symlog(t, CY[up])) <= dy);
  const wxOf = (t: number) => (symlog(t, CX) / dx) * hw;
  const wyOf = (t: number) => -(symlog(t, CY[up]) / dy) * hh;
  const tickCh = phone ? 6 : 6.6;
  const xTickY = vis.b - (phone ? 4 : 6);
  const xTitle = phone ? '30d change →' : '30d price change →';
  const xTitleX = clamp(tx, vis.l + 90, vis.r - 90);
  const xTitleW = xTitle.length * tickCh;
  boxes.push({ x: xTitleX - xTitleW / 2 - 6, y: xTickY - 11, w: xTitleW + 12, h: 14 });
  const xTickAt = xticks.flatMap((t) => {
    const x = tx + k * wxOf(t), s = signed(t), bw = s.length * tickCh + 8;
    const box = { x: x - bw / 2, y: xTickY - 11, w: bw, h: 14 };
    if (!t || x < vis.l + 16 || x > vis.r - 16 || taken(box)) return [];
    boxes.push(box);
    return [{ t, x, s }];
  });
  const yTickAt = yticks.flatMap((t) => {
    const y = ty + k * wyOf(t) - 3, s = signed(t);
    const box = { x: vis.l + 6, y: y - 11, w: s.length * tickCh + 6, h: 14 };
    if (!t || y < vis.t + 14 || y > vis.b - 20 || taken(box)) return [];
    boxes.push(box);
    return [{ t, y, s }];
  });

  // a label tries the side away from the nearer edge, then the other side; selected, focused and pinned
  // marks also try above and below, so an outlier keeps its value when both sides are taken
  type Slot = 'start' | 'end' | 'above' | 'below';
  const labels: { d: Dot; x: number; y: number; anchor: 'start' | 'end' | 'middle'; text: string }[] = [];
  for (const d of labelled) {
    if (d.n === tip) continue;
    const x = sx(d), y = sy(d);
    if (x < vis.l - 20 || x > vis.r + 20 || y < vis.t - 10 || y > vis.b + 10) continue;
    const text = d.pin ? `${d.row.s.name} ${d.pin}` : d.row.s.name;
    const lw = text.length * (phone ? 6 : 6.6) + 4;
    const rr = geo(d, stateOf(d.n)).o + 4;
    const boxAt = (slot: Slot): Box => ({
      x: slot === 'start' ? x + rr : slot === 'end' ? x - rr - lw : x - lw / 2,
      y: slot === 'above' ? y - rr - 15 : slot === 'below' ? y + rr - 2 : y - 8,
      w: lw, h: 15,
    });
    const fits = (b: Box) => b.x >= vis.l + 2 && b.x + b.w <= vis.r - 2 && b.y >= vis.t && b.y + b.h <= vis.b && !taken(b);
    const slots: Slot[] = d.u > 0.55 ? ['end', 'start'] : ['start', 'end'];
    if (d.n === selN || d.n === focusN || d.pin) slots.push('above', 'below');
    const slot = slots.find((sl) => fits(boxAt(sl)));
    if (!slot) continue;
    boxes.push(boxAt(slot));
    labels.push({
      d, text,
      x: slot === 'start' ? x + rr : slot === 'end' ? x - rr : x,
      y: slot === 'above' ? y - rr - 4 : slot === 'below' ? y + rr + 9 : y + 4,
      anchor: slot === 'start' ? 'start' : slot === 'end' ? 'end' : 'middle',
    });
  }


  const tipDot = tip != null ? byN.get(tip) : undefined;
  // raised copies: selected, focused, tipped; drawn over the cloud, no pointer events, so hits keep draw order
  const raised = [...new Set([focusN, tip, selN].filter((n): n is number => n != null))]
    .map((n) => byN.get(n)).filter((d): d is Dot => !!d);

  return (
    <div className={`mm-map${selN != null ? ' has-sel' : focusN != null ? ' has-focus' : ''}`}>
      <svg
        ref={svgRef}
        className="mm-map-svg"
        role="img"
        aria-label={`Market map: ${dots.length} subnets placed by 30-day price change across and ${UP_NAME[up]} up. ${unplotted} ${up === 'flow7' ? 'without 30d price or 7d flow' : 'too young to plot'}. Use the list ${phone ? 'below' : 'on the right'} to open one.`}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onPointerLeave={(e) => { if (e.pointerType === 'mouse' && !tipTouch) setTip(null); }}
      >
        <defs>
          <clipPath id="mm-disc" clipPathUnits="objectBoundingBox"><circle cx="0.5" cy="0.5" r="0.5" /></clipPath>
        </defs>

        <g transform={`translate(${tx} ${ty}) scale(${k})`}>
          <rect x={-hw * 4} y={0} width={hw * 8} height={hh * 4} className="mm-lower" />
          {xticks.filter(Boolean).map((t) => (
            <line key={`x${t}`} x1={wxOf(t)} x2={wxOf(t)} y1={-hh * 1.08} y2={hh * 1.08} className="mm-grid" vectorEffect="non-scaling-stroke" />
          ))}
          {yticks.filter(Boolean).map((t) => (
            <line key={`y${t}`} y1={wyOf(t)} y2={wyOf(t)} x1={-hw * 1.08} x2={hw * 1.08} className="mm-grid" vectorEffect="non-scaling-stroke" />
          ))}
          <line x1={-hw * 1.1} x2={hw * 1.1} y1={0} y2={0} className="mm-axis" vectorEffect="non-scaling-stroke" />
          <line y1={-hh * 1.1} y2={hh * 1.1} x1={0} x2={0} className="mm-axis" vectorEffect="non-scaling-stroke" />
        </g>

        <g className="mm-ticks" pointerEvents="none">
          {xTickAt.map(({ t, x, s: label }) => <text key={t} x={x} y={xTickY} textAnchor="middle">{label}</text>)}
          {yTickAt.map(({ t, y, s: label }) => <text key={t} x={vis.l + 8} y={y}>{label}</text>)}
          <text x={xTitleX} y={xTickY} textAnchor="middle" className="mm-axis-title">{xTitle}</text>
        </g>

        {quads.map(({ q, px, py, anchor }) => (
          <g key={q} className="mm-quad" transform={`translate(${px} ${py})`} textAnchor={anchor}>
            <text className="mm-quad-name">
              {anchor === 'end' && <tspan className="mm-quad-n">{counts[q] ?? 0} subnets  </tspan>}
              <tspan>{QUADRANT_LABEL[q]}</tspan>
              {anchor === 'start' && <tspan className="mm-quad-n">  {counts[q] ?? 0} subnets</tspan>}
            </text>
          </g>
        ))}

        <g className="mm-tethers" key={`t${up}`} pointerEvents="none">
          {dots.flatMap((d) => d.ghosts.map((g) => ({ d, g }))).map(({ d, g }) => {
            const x = sx(d), y = sy(d);
            const gx = tx + k * g.wx, gy = ty + k * g.wy;
            const len = Math.hypot(gx - x, gy - y);
            const r0 = geo(d, stateOf(d.n)).o;
            if (len < r0 + 4) return null;
            const ex = x + ((gx - x) / len) * r0, ey = y + ((gy - y) / len) * r0;
            const on = d.n === selN || d.n === focusN || d.n === tip;
            return (
              <g key={`${d.n}${g.kind}`} className={`mm-tether is-${g.kind}${on ? ' is-on' : ''}`} style={{ '--d': `${d.delay + 500}ms` } as React.CSSProperties}>
                <line x1={ex.toFixed(1)} y1={ey.toFixed(1)} x2={gx.toFixed(1)} y2={gy.toFixed(1)} />
                <circle cx={gx.toFixed(1)} cy={gy.toFixed(1)} r={on ? 4 : 3} />
              </g>
            );
          })}
        </g>

        <g className="mm-marks" key={up}>
          {dots.map((d) => {
            const x = sx(d), y = sy(d);
            const state = stateOf(d.n);
            const { m, face, o } = geo(d, state);
            return (
              <g key={d.n} transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`} data-n={d.n} className={`mm-dot${zoom && d.row.quadrant !== zoom ? ' is-out' : ''}`}>
                <g className="mm-dot-in" style={{ '--dx': `${(tx - x).toFixed(0)}px`, '--dy': `${(ty - y).toFixed(0)}px`, '--d': `${d.delay}ms` } as React.CSSProperties}>
                  <g className="mm-vis"><Mark m={m} face={face} state={state} /></g>
                  {d.pin && <path d={d.u >= 1 ? `M${o + 3},-4l4,4l-4,4` : d.u <= -1 ? `M${-o - 3},-4l-4,4l4,4` : d.v >= 1 ? `M-4,${-o - 3}l4,-4l4,4` : `M-4,${o + 3}l4,4l4,-4`} className="mm-dot-pin" />}
                  <circle r={Math.max(o, phone ? 14 : 9)} className="mm-hit" />
                </g>
              </g>
            );
          })}
        </g>

        <g className="mm-raised" pointerEvents="none">
          {raised.map((d) => {
            const state = stateOf(d.n);
            const { m, face } = geo(d, state);
            return (
              <g key={d.n} transform={`translate(${sx(d).toFixed(1)} ${sy(d).toFixed(1)})`}>
                <Mark m={m} face={face} state={state} />
              </g>
            );
          })}
        </g>

        <g className="mm-labels" pointerEvents="none">
          {labels.map((l) => (
            <text key={l.d.n} x={l.x} y={l.y} textAnchor={l.anchor} className={`mm-label${l.d.n === selN || l.d.n === focusN ? ' is-on' : ''}`}>
              {l.text}
            </text>
          ))}
        </g>

      </svg>

      {tipDot && (() => {
        const x = clamp(sx(tipDot), vis.l + 120, vis.r - 120);
        const y = sy(tipDot);
        const below = y - vis.t < 150;
        const s = tipDot.row.s;
        const o = geo(tipDot, 'hover').o;
        return (
          <div
            className={`mm-tip${below ? ' is-below' : ''}${tipTouch ? ' is-touch' : ''}`}
            style={{ left: x, top: below ? y + o + 8 : y - o - 8 }}
            role="status"
          >
            <button type="button" className="mm-tip-in" onClick={() => onOpen(s.netuid)} tabIndex={tipTouch ? 0 : -1}>
              <span className="mm-tip-head">
                <span className="mm-sn">SN{s.netuid}</span>
                <b>{s.name}</b>
                {tipDot.row.quadrant && <span className="mm-tip-q">{QUADRANT_LABEL[tipDot.row.quadrant]}</span>}
              </span>
              <span className="mm-tip-ch">
                <span><i>30d</i><b className={s.cols.ch30.v! >= 0 ? 'is-up' : 'is-down'}>{signed(s.cols.ch30.v)}</b><StatusMark fig={s.cols.ch30} pass={pass} label="30d change" /></span>
                <span><i>7d</i><b className={s.cols.ch7.v! >= 0 ? 'is-up' : 'is-down'}>{signed(s.cols.ch7.v)}</b><StatusMark fig={s.cols.ch7} pass={pass} label="7d change" /></span>
                {(up === 'ch7LongsOut' || (s.cols.longPremium.v ?? 0) >= TETHER_PCT) && s.cols.ch7LongsOut.v != null && (
                  <span><i>7d longs out</i><b className={s.cols.ch7LongsOut.v >= 0 ? 'is-up' : 'is-down'}>{signed(s.cols.ch7LongsOut.v)}</b></span>
                )}
                {up === 'flow7' && <span><i>flow 7d</i><b className={s.cols.flow7.v! >= 0 ? 'is-up' : 'is-down'}>{signed(s.cols.flow7.v)}</b><StatusMark fig={s.cols.flow7} pass={pass} label="Net flow 7d" /></span>}
              </span>
              {(s.cols.longPremium.v ?? 0) >= TETHER_PCT && (
                <span className="mm-tip-held">Longs hold the price up {s.cols.longPremium.v!.toFixed(1)}%</span>
              )}
              {(s.cols.shortDiscount.v ?? 0) >= SHORT_TETHER_PCT && (
                <span className="mm-tip-held is-short">Shorts hold the price down {s.cols.shortDiscount.v!.toFixed(1)}%</span>
              )}
              {tipDot.row.turns.map((t) => (
                <span key={t.kind} className={`mm-chip is-${TURN[t.kind].tone}`}>{TURN[t.kind].label}</span>
              ))}
              {tipDot.row.reds.map((r) => (
                <span key={r} className="mm-chip is-red">{RED_LABEL[r]}</span>
              ))}
              {!tipDot.row.turns.length && !tipDot.row.reds.length && <span className="mm-tip-calm">No turn, no red signal</span>}
              <span className="mm-tip-go">{tipTouch ? 'Tap again to open' : 'Click to open'}</span>
            </button>
          </div>
        );
      })()}

      {controls && <div className="mm-map-ctl" style={{ left: vis.r - 46, top: vis.t + 10 }}>
        {!phone && <button type="button" aria-label="Zoom in" onClick={() => zoomAt(1.6, (vis.l + vis.r) / 2, (vis.t + vis.b) / 2, true)}>+</button>}
        {!phone && <button type="button" aria-label="Zoom out" onClick={() => zoomAt(1 / 1.6, (vis.l + vis.r) / 2, (vis.t + vis.b) / 2, true)}>−</button>}
        <button type="button" aria-label="Reset the map" title="Reset" onClick={() => { userView.current = null; fly(home(), 380); }}>
          <svg viewBox="0 0 20 20" width="15" height="15" aria-hidden><path d="M4 8V4h4M16 12v4h-4M4 4l4.5 4.5M16 16l-4.5-4.5" fill="none" stroke="currentColor" strokeWidth="1.4" /></svg>
        </button>
        {phone && (
          <button type="button" aria-label="Map key" aria-expanded={key} className={key ? 'is-on' : ''} onClick={() => setKey(!key)}>
            <svg viewBox="0 0 20 20" width="15" height="15" aria-hidden><circle cx="9" cy="11" r="5.5" fill={C.disc} stroke={C.ring} /><circle cx="13.5" cy="6.5" r="2.6" fill={C.warn} stroke={C.bg} /></svg>
          </button>
        )}
      </div>}
      {controls && phone && key && (
        <div className="mm-map-key" style={{ right: window.innerWidth - vis.r + 52, top: vis.t + 10 }}>
          <Legend unplotted={unplotted} up={up} note={marks.legend} />
        </div>
      )}

      {strip && <div className="mm-map-top" style={{ left: vis.l + (phone ? 10 : 14), top: ref.t - (phone ? 32 : 34) }}>
        <div className="mm-yaxis" role="radiogroup" aria-label="Up axis">
          <span className="mm-yaxis-l">Up ↑</span>
          <button type="button" role="radio" aria-checked={up === 'ch7'} className={up === 'ch7' ? 'is-on' : ''} onClick={() => onAxis('ch7')}>7d price</button>
          <button type="button" role="radio" aria-checked={up === 'ch7LongsOut'} className={up === 'ch7LongsOut' ? 'is-on' : ''}
            title="7-day change of the Longs-out price; 30d across is longs out too" onClick={() => onAxis('ch7LongsOut')}>7d longs out</button>
          <button type="button" role="radio" aria-checked={up === 'flow7'} className={up === 'flow7' ? 'is-on' : ''} disabled={!canFlow}
            title={canFlow ? 'Net flow over 7 days, % of pool' : 'Net flow is blank until the first 7 days of flow are captured'} onClick={() => onAxis('flow7')}>
            Net flow 7d {!canFlow && !phone && <small>from 22 Dec 18:00 UTC</small>}
          </button>
        </div>
      </div>}
      {!phone && (
        <div className="mm-map-legend" style={{ left: vis.l + 14, top: vis.b + 6, maxWidth: w(vis) - 28 }}>
          <Legend unplotted={unplotted} up={up} note={marks.legend} />
        </div>
      )}
    </div>
  );
}

function Legend({ unplotted, up, note }: { unplotted: number; up: UpAxis; note: string }) {
  return (
    <div className="mm-legend">
      <span className="mm-legend-i">
        <svg width="38" height="16" viewBox="0 0 38 16" aria-hidden>
          <circle cx="5" cy="9" r="4" className="mm-lg-disc" /><circle cx="15" cy="9" r="5.5" className="mm-lg-disc" /><circle cx="29" cy="8" r="7.5" className="mm-lg-disc" />
        </svg>
        size is pool TAO
      </span>
      <span className="mm-legend-i">
        <svg width="18" height="16" viewBox="0 0 18 16" aria-hidden>
          <circle cx="8" cy="9" r="6" className="mm-lg-disc is-risk" /><circle cx="12.2" cy="4.8" r="4.5" fill={C.bg} /><circle cx="12.2" cy="4.8" r="3" fill={C.warn} />
        </svg>
        red signals, count on the badge
      </span>
      <span className="mm-legend-i">
        <svg width="18" height="16" viewBox="0 0 18 16" aria-hidden>
          <circle cx="9" cy="8" r="4" className="mm-lg-disc" /><circle cx="9" cy="8" r="7" fill="none" stroke={C.ink} />
        </svg>
        watchlist
      </span>
      {up !== 'flow7' && (
        <span className="mm-legend-i">
          <svg width="26" height="16" viewBox="0 0 26 16" aria-hidden>
            <circle cx="6" cy="5" r="4" className="mm-lg-disc is-risk" /><line x1="9" y1="7.5" x2="20" y2="12" className="mm-lg-tether" /><circle cx="21.5" cy="12.5" r="2.5" className="mm-lg-ghost" />
          </svg>
          {up === 'ch7' ? 'held up by longs: line to its longs-out spot' : 'held up by longs: line to where its price shows it'}
        </span>
      )}
      {up !== 'flow7' && (
        <span className="mm-legend-i">
          <svg width="26" height="16" viewBox="0 0 26 16" aria-hidden>
            <circle cx="6" cy="11" r="4" className="mm-lg-disc" /><line x1="9" y1="8.5" x2="20" y2="4" className="mm-lg-tether is-short" /><circle cx="21.5" cy="3.5" r="2.5" className="mm-lg-ghost is-short" />
          </svg>
          held down by shorts: line to its shorts-out spot
        </span>
      )}
      <span className="mm-legend-i is-note">{note}</span>
      <span className="mm-legend-i is-note">{unplotted} {up === 'flow7' ? 'without 30d price or 7d flow' : 'too young to plot'}</span>
    </div>
  );
}
