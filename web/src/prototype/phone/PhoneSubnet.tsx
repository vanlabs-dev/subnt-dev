// PROTOTYPE, throwaway (issue #30). One subnet on a phone, shared by A, B and C; only how it opens differs.
// Name, price and chart sit in the first 300 px. Each period button carries its own change (research #29).
// A compact bar with name, price and change slides in once the price scrolls away.
import { useEffect, useRef, useState } from 'react';
import { COLUMNS, FLAGS, GROUPS, fmt } from '../columns';
import { QUADRANT_LABEL, RED_LABEL, RED_RULES, RISK_FLAGS, TURN, type MarketRow, type RedKind } from '../market';
import type { Pass, Point, Subnet } from '../types';
import { Star, StatusMark, priceText, signed } from '../screener/Parts';
import { IconBack, IconShare, Logo } from './shared';

export type Period = '1D' | '7D' | '30D' | '90D';
export const PERIODS: Period[] = ['1D', '7D', '30D', '90D'];
const PAST: Record<Period, string> = { '1D': 'past 24 hours', '7D': 'past 7 days', '30D': 'past 30 days', '90D': 'past 90 days' };

export function periodPoints(s: Subnet, p: Period): Point[] {
  const h = s.history.hourly, d = s.history.daily;
  return p === '1D' ? h.slice(-25) : p === '7D' ? h : p === '30D' ? d.slice(-31) : d;
}

export function change(pts: Point[], i = pts.length - 1): number | null {
  const a = pts[0]?.price, b = pts[i]?.price;
  return a && b != null ? ((b - a) / a) * 100 : null;
}

function when(t: string, p: Period) {
  const d = new Date(t);
  return p === '1D' || p === '7D'
    ? d.toLocaleString(undefined, { weekday: 'short', hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

function ruleFor(k: RedKind): string {
  if ((RISK_FLAGS as string[]).includes(k)) return RED_RULES[0];
  return k === 'shortsAtCap' ? RED_RULES[1] : k === 'longHeld' ? RED_RULES[2] : k === 'pruneDanger' ? RED_RULES[3] : RED_RULES[4];
}

// Price line with a drag-to-read crosshair. The whole plot is the hit target; vertical drags still scroll.
export function PriceChart({ pts, hi, setHi, height = 176, water = true }: {
  pts: Point[]; hi: number | null; setHi: (i: number | null) => void; height?: number; water?: boolean;
}) {
  const n = pts.length;
  if (n < 2) return <p className="mm-quiet ph-chart-empty" style={{ height }}>No history yet.</p>;
  const W = 600, H = height;
  const vs = pts.map((p) => p.price);
  const min = Math.min(...vs), max = Math.max(...vs), span = max - min || 1;
  const x = (i: number) => (i / (n - 1)) * W;
  const foot = water ? 16 : 0; // the watermark's own strip under the line
  const y = (v: number) => 10 + (1 - (v - min) / span) * (H - 20 - foot);
  const d = vs.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
  const up = vs[n - 1] >= vs[0];
  const read = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setHi(Math.round(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * (n - 1)));
  };
  return (
    <div className={`ph-chart ${up ? 'is-up' : 'is-down'}`} style={{ height: H }}
      onPointerDown={read} onPointerMove={(e) => { if (e.pointerType === 'mouse' || e.buttons) read(e); }}
      onPointerUp={(e) => { if (e.pointerType !== 'mouse') setHi(null); }} onPointerLeave={() => setHi(null)} onPointerCancel={() => setHi(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`Alpha price from ${priceText(vs[0])} to ${priceText(vs[n - 1])} TAO`}>
        <line x1="0" x2={W} y1={y(vs[0])} y2={y(vs[0])} className="mm-area-base" vectorEffect="non-scaling-stroke" />
        <path d={d} className="ph-chart-line" vectorEffect="non-scaling-stroke" />
      </svg>
      {hi != null && hi < n && (
        <>
          <span className="mm-cross" style={{ left: `${(x(hi) / W) * 100}%` }} />
          <span className="mm-cross-dot" style={{ left: `${(x(hi) / W) * 100}%`, top: `${(y(vs[hi]) / H) * 100}%` }} />
        </>
      )}
      {water && <span className="ph-water is-chart" aria-hidden>subnt.dev</span>}
    </div>
  );
}

export function PeriodBar({ s, period, setPeriod }: { s: Subnet; period: Period; setPeriod: (p: Period) => void }) {
  return (
    <div className="ph-periods" role="radiogroup" aria-label="Chart period">
      {PERIODS.map((p) => {
        const c = change(periodPoints(s, p));
        return (
          <button key={p} type="button" role="radio" aria-checked={period === p} className={period === p ? 'is-on' : ''} onClick={() => setPeriod(p)}>
            <span>{p}</span>
            <b className={c == null ? '' : c >= 0 ? 'is-up' : 'is-down'}>{c == null ? '–' : signed(c)}</b>
          </button>
        );
      })}
    </div>
  );
}

export function PhoneSubnet({ row, pass, logo, starred, onStar, onBack, backLabel, onPost, period, setPeriod }: {
  row: MarketRow; pass: Pass; logo: string | null; starred: boolean; onStar: () => void;
  onBack: () => void; backLabel: string; onPost: () => void; period: Period; setPeriod: (p: Period) => void;
}) {
  const s = row.s;
  const [hi, setHi] = useState<number | null>(null);
  const [why, setWhy] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const [compact, setCompact] = useState(false);
  const priceRef = useRef<HTMLDivElement>(null);
  const pts = periodPoints(s, period);
  const at = hi ?? pts.length - 1;
  const chg = change(pts, at);
  const changes = pass.changes.filter((c) => c.netuid === s.netuid);

  useEffect(() => {
    const el = priceRef.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setCompact(!e.isIntersecting && e.boundingClientRect.top < 60), { threshold: 0, rootMargin: '-56px 0px 0px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const key: [string, string, number | null][] = [
    ['Pool TAO', `${fmt(s.cols.poolTao.v, 'tao')} τ`, null],
    ['30d', fmt(s.cols.ch30.v, 'signedPct') || '–', s.cols.ch30.v],
    ['Net flow 7d', fmt(s.cols.flow7.v, 'signedPct') || '–', s.cols.flow7.v],
    ['7d longs out', fmt(s.cols.ch7LongsOut.v, 'signedPct') || '–', s.cols.ch7LongsOut.v],
    ['Long-held premium', s.cols.longPremium.v == null ? '–' : `${s.cols.longPremium.v.toFixed(1)}%`, null],
    ['Short-held discount', s.cols.shortDiscount.v == null ? '–' : `${s.cols.shortDiscount.v.toFixed(1)}%`, null],
  ];

  return (
    <article className="ph-sub" aria-labelledby="ph-sub-title">
      <div className="ph-sub-head" data-drag>
        <button type="button" className="ph-back" onClick={onBack}><IconBack />{backLabel}</button>
        <span className={`ph-sub-compact${compact ? ' is-on' : ''}`} aria-hidden={!compact}>
          <b>{s.name}</b>
          <span>{priceText(s.cols.price.v)} τ</span>
          <span className={(s.cols.ch7.v ?? 0) >= 0 ? 'is-up' : 'is-down'}>{signed(s.cols.ch7.v)}</span>
        </span>
        <button type="button" className="ph-icon" aria-label={`Post view of ${s.name}`} onClick={onPost}><IconShare /></button>
        <Star on={starred} onToggle={onStar} name={s.name} big />
      </div>

      <div className="ph-sub-title">
        <Logo n={s.netuid} src={logo} big />
        <h2 id="ph-sub-title">{s.name}</h2>
        <span className="ph-row-sn">SN{s.netuid}</span>
      </div>

      <div className="ph-sub-price" ref={priceRef} aria-live="polite">
        <span className="ph-price">{priceText(hi == null ? s.cols.price.v : pts[at]?.price ?? null)}<small> τ</small></span>
        {hi == null && <StatusMark fig={s.cols.price} pass={pass} label="Alpha price" />}
        <span className={`ph-badge is-lg ${chg == null ? '' : chg >= 0 ? 'is-up' : 'is-down'}`}>{signed(chg)}</span>
        <span className="ph-when">{hi == null ? PAST[period] : when(pts[at].t, period)}</span>
      </div>

      <PriceChart pts={pts} hi={hi} setHi={setHi} />
      <PeriodBar s={s} period={period} setPeriod={(p) => { setPeriod(p); setHi(null); }} />

      <section className="ph-sec">
        <h3>Why it is here</h3>
        {!row.turns.length && !row.reds.length && <p className="mm-quiet">No turn and no red signal in this pass.</p>}
        <ul className="ph-reasons">
          {row.turns.map((t) => (
            <li key={t.kind}>
              <button type="button" className={`ph-reason is-${TURN[t.kind].tone}`} aria-expanded={why === t.kind} onClick={() => setWhy(why === t.kind ? null : t.kind)}>
                <span className={`mm-chip is-${TURN[t.kind].tone}`}>{TURN[t.kind].label}</span>
                <span>{t.detail}</span>
              </button>
              {why === t.kind && <p className="ph-rule">Rule: {TURN[t.kind].rule}.</p>}
            </li>
          ))}
          {row.reds.map((r) => (
            <li key={r}>
              <button type="button" className="ph-reason is-red" aria-expanded={why === r} onClick={() => setWhy(why === r ? null : r)}>
                <span className="mm-chip is-red">{RED_LABEL[r]}</span>
                <span>Red signal {row.reds.indexOf(r) + 1} of {row.reds.length}</span>
              </button>
              {why === r && <p className="ph-rule">Rule: {ruleFor(r)}.</p>}
            </li>
          ))}
        </ul>
      </section>

      <section className="ph-sec">
        <h3>Key figures</h3>
        <dl className="ph-keys">
          {key.map(([k, v, tone]) => (
            <div key={k}><dt>{k}</dt><dd className={tone == null || tone === 0 ? '' : tone > 0 ? 'is-up' : 'is-down'}>{v}</dd></div>
          ))}
        </dl>
        <p className="mm-quiet ph-q">{row.quadrant ? `On the map: ${QUADRANT_LABEL[row.quadrant]}` : 'Too young to place on the map.'}</p>
      </section>

      <section className="ph-sec">
        <button type="button" className="ph-disclose" aria-expanded={all} onClick={() => setAll(!all)}>
          All figures <span>{all ? '−' : '+'}</span>
        </button>
        {all && GROUPS.map((g) => (
          <div key={g} className="ph-group">
            <h4>{g}</h4>
            <dl>
              {COLUMNS.filter((c) => c.group === g).map((c) => {
                const fig = s.cols[c.key];
                const imm = c.key === 'pruneRank' && s.cols.immune;
                return (
                  <div key={c.key}>
                    <dt>{c.label}</dt>
                    <dd>{imm ? 'Immune' : fmt(fig.v, c.fmt) || '–'}<StatusMark fig={fig} pass={pass} label={c.label} /></dd>
                  </div>
                );
              })}
            </dl>
          </div>
        ))}
      </section>

      {s.flags.length > 0 && (
        <section className="ph-sec">
          <h3>Flags</h3>
          <div className="ph-flags">
            {s.flags.map((f) => <span key={f} className={`mm-chip ${(RISK_FLAGS as string[]).includes(f) ? 'is-red' : 'is-info'}`}>{FLAGS[f].label}</span>)}
          </div>
        </section>
      )}

      <section className="ph-sec">
        <h3>Changes, last 24h</h3>
        {changes.length
          ? <ul className="ph-changes">{changes.map((c, i) => <li key={i}>{c.detail}{c.old != null || c.new != null ? <span className="mm-quiet"> {c.old ?? '–'} → {c.new ?? '–'}</span> : null}</li>)}</ul>
          : <p className="mm-quiet">No changes since the pass 24h ago.</p>}
      </section>
    </article>
  );
}
