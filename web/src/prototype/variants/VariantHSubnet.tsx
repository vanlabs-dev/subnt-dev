// PROTOTYPE, throwaway (issue #15). Variant H Subnet view: a large overlay that grows out of the
// map tile. Price chart and "why it's here" first, then pool TAO, figures, flags, shares, depth, changes.
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { COLUMNS, FLAGS, GROUPS, fmt } from '../columns';
import { QUADRANT_LABEL, RED_LABEL, RED_RULES, TURN, type MarketRow, type RedKind } from '../market';
import type { Change, FlagKey, Pass, Point } from '../types';
import { RedIcon, Star, StatusMark, heat, priceText, sp } from './VariantHParts';

type Range = '7d' | '90d';

function changeText(c: Change): string {
  const flag = FLAGS[c.detail as FlagKey];
  if (c.kind === 'flagSet') return `${flag?.label ?? c.detail} set`;
  if (c.kind === 'flagCleared') return `${flag?.label ?? c.detail} cleared`;
  const d = c.detail.charAt(0).toUpperCase() + c.detail.slice(1);
  return c.old != null ? `${d}: ${c.old} → ${c.new}` : d;
}

function when(t: string, hourly: boolean) {
  const d = new Date(t);
  return hourly
    ? d.toLocaleString(undefined, { weekday: 'short', hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

function Chart({ pts, k, hi, setHi, height, label, fmtV, big }: {
  pts: Point[]; k: 'price' | 'poolTao'; hi: number | null; setHi: (i: number | null) => void; height: number;
  label: string; fmtV: (v: number) => string; big?: boolean;
}) {
  const gid = useId();
  const n = pts.length;
  if (n < 2) return <div className="vh-chart is-empty" style={{ height }}>Not enough history yet.</div>;
  const W = 800, H = height;
  const v = pts.map((p) => p[k]);
  const min = Math.min(...v), max = Math.max(...v), span = max - min || 1;
  const x = (i: number) => (i / (n - 1)) * W;
  const y = (p: number) => 10 + (1 - (p - min) / span) * (H - 20);
  const line = v.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p).toFixed(1)}`).join('');
  const up = v[n - 1] >= v[0];
  const at = hi != null && hi < n ? hi : null;
  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setHi(Math.round(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * (n - 1)));
  };
  return (
    <div className={`vh-chart ${up ? 'is-up' : 'is-down'} ${big ? 'is-big' : ''}`} style={{ height }}
      onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={() => setHi(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`${label}, from ${fmtV(v[0])} to ${fmtV(v[n - 1])}`}>
        <defs>
          <linearGradient id={gid} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="currentColor" stopOpacity={big ? 0.32 : 0.2} />
            <stop offset="0.7" stopColor="currentColor" stopOpacity="0.04" />
            <stop offset="1" stopColor="currentColor" stopOpacity="0" />
          </linearGradient>
        </defs>
        <line className="vh-chart-base" x1="0" x2={W} y1={y(v[0])} y2={y(v[0])} vectorEffect="non-scaling-stroke" />
        <path d={`${line}L${W},${H}L0,${H}Z`} fill={`url(#${gid})`} />
        <path className="vh-chart-line" d={line} vectorEffect="non-scaling-stroke" />
      </svg>
      <span className="vh-chart-hi">{fmtV(max)}</span>
      <span className="vh-chart-lo">{fmtV(min)}</span>
      {at != null && (
        <>
          <span className="vh-cross" style={{ left: `${(x(at) / W) * 100}%` }} />
          <span className="vh-cross-dot" style={{ left: `${(x(at) / W) * 100}%`, top: `${(y(v[at]) / H) * 100}%` }} />
        </>
      )}
    </div>
  );
}

function Why({ r }: { r: MarketRow }) {
  const [open, setOpen] = useState<string | null>(null);
  const redRule = (k: RedKind) =>
    k === 'shortsAtCap' ? RED_RULES[1] : k === 'pruneDanger' ? RED_RULES[2] : k === 'gateCrossed' ? RED_RULES[3] : `Risk flag set on chain: ${RED_LABEL[k].toLowerCase()}`;
  if (!r.turns.length && !r.reds.length) {
    return <p className="vh-quiet">No turning point or red signal in this pass.</p>;
  }
  return (
    <ul className="vh-why-list">
      {r.turns.map((t) => (
        <li key={t.kind} className={`vh-why-item is-${TURN[t.kind].tone}`}>
          <span className="vh-why-k">
            <svg viewBox="0 0 10 10" width="10" height="10" aria-hidden><path d={TURN[t.kind].tone === 'up' ? 'M1.5 7.5 5 3l3.5 4.5' : 'M1.5 2.5 5 7l3.5-4.5'} /></svg>
            {TURN[t.kind].label}
          </span>
          <span className="vh-why-d">{t.detail}</span>
          <button type="button" className="vh-link" aria-expanded={open === t.kind} onClick={() => setOpen(open === t.kind ? null : t.kind)}>Why?</button>
          {open === t.kind && <span className="vh-why-rule">Rule: {TURN[t.kind].rule}</span>}
        </li>
      ))}
      {r.reds.map((k) => (
        <li key={k} className="vh-why-item is-red" style={{ '--h': heat(r.reds.length) } as React.CSSProperties}>
          <span className="vh-why-k"><RedIcon k={k} />{RED_LABEL[k]}</span>
          <span className="vh-why-d">Red signal</span>
          <button type="button" className="vh-link" aria-expanded={open === k} onClick={() => setOpen(open === k ? null : k)}>Why?</button>
          {open === k && <span className="vh-why-rule">Rule: {redRule(k)}</span>}
        </li>
      ))}
    </ul>
  );
}

function QuadMini({ r }: { r: MarketRow }) {
  return (
    <div className="vh-qmini" aria-label={r.quadrant ? `Quadrant: ${QUADRANT_LABEL[r.quadrant]}` : 'Too young for the map'}>
      {(['turningUp', 'strong', 'weak', 'turningDown'] as const).map((q) => (
        <span key={q} className={`is-${q} ${r.quadrant === q ? 'is-on' : ''}`}>{QUADRANT_LABEL[q]}</span>
      ))}
    </div>
  );
}

export function SubnetView({ r, pass, starred, onStar, onClose, fromRect }: {
  r: MarketRow; pass: Pass; starred: boolean; onStar: () => void; onClose: () => void; fromRect: DOMRect | null;
}) {
  const s = r.s;
  const ref = useRef<HTMLDivElement>(null);
  const closeBtn = useRef<HTMLButtonElement>(null);
  const [range, setRange] = useState<Range>('7d');
  const [hi, setHi] = useState<number | null>(null);
  const pts = range === '7d' ? s.history.hourly : s.history.daily;
  const hourly = range === '7d';

  // Grow out of the map tile, once per open.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    closeBtn.current?.focus({ preventScroll: true });
    if (!fromRect) return; // opened from the URL: just be there
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, easing: 'ease-out' });
      return;
    }
    const b = el.getBoundingClientRect();
    const t = Math.max(0, fromRect.top - b.top), l = Math.max(0, fromRect.left - b.left);
    const rr = Math.max(0, b.right - fromRect.right), bb = Math.max(0, b.bottom - fromRect.bottom);
    el.animate(
      [{ clipPath: `inset(${t}px ${rr}px ${bb}px ${l}px round 24px)`, opacity: 0.6 }, { clipPath: 'inset(0px 0px 0px 0px round 24px)', opacity: 1 }],
      { duration: 420, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' },
    );
  }, [s.netuid, fromRect]);

  useEffect(() => setHi(null), [range]);

  const at = hi != null && hi < pts.length ? hi : null;
  const last = pts.length ? pts[pts.length - 1] : null;
  const cur = at != null ? pts[at] : last;
  const chg = cur && pts.length > 1 ? ((cur.price - pts[0].price) / pts[0].price) * 100 : null;
  const changes = pass.changes.filter((c) => c.netuid === s.netuid);
  const sh = s.shares;
  const split: [string, number, string][] = [['Owner', sh.owner, 'owner'], ['Validators', sh.validator, 'val'], ['Miners', sh.miner, 'miner']];
  const pct = (v: number) => `${Math.round(v * 100)}%`;

  return (
    <div className="vh-sub" ref={ref} role="dialog" aria-modal="true" aria-label={`Subnet ${s.netuid} ${s.name}`}>
      <header className="vh-sub-head">
        <button type="button" className="vh-backbtn" ref={closeBtn} onClick={onClose} aria-label="Back to the market (Esc)">
          <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden><path d="M7.5 2 3.5 6l4 4" /></svg>Market
        </button>
        <div className="vh-sub-title">
          <span className="vh-sub-n">{s.netuid}</span>
          <h2>{s.name}</h2>
          {s.symbol && <span className="vh-sub-sym">{s.symbol}</span>}
          {r.quadrant && <span className={`vh-qpill is-${r.quadrant}`}>{QUADRANT_LABEL[r.quadrant]}</span>}
          <Star on={starred} onToggle={onStar} name={s.name} className="vh-sub-star" />
        </div>
        <div className="vh-sub-meta">
          <span><b>{fmt(s.cols.poolTao.v, 'tao')}</b> τ pool</span>
          <span><b>{Math.floor(s.ageDays)}</b> days old</span>
        </div>
      </header>

      <div className="vh-sub-body">
        <div className="vh-sub-charts">
          <div className="vh-readout" aria-live="polite">
            <span className="vh-readout-p">{priceText(cur?.price ?? null)}<small> τ</small></span>
            {chg != null && <span className={`vh-readout-c ${chg >= 0 ? 'is-up' : 'is-down'}`}>{sp(chg)}</span>}
            <span className="vh-readout-w">{at != null && cur ? when(cur.t, hourly) : hourly ? 'past 7 days, hourly' : `past ${pts.length} days`}</span>
            <div className="vh-seg" role="group" aria-label="Range">
              {(['7d', '90d'] as Range[]).map((k) => (
                <button key={k} type="button" aria-pressed={range === k} onClick={() => setRange(k)}>{k.toUpperCase()}</button>
              ))}
            </div>
          </div>
          <Chart pts={pts} k="price" hi={hi} setHi={setHi} height={250} big label="Alpha price" fmtV={(v) => priceText(v)} />
          <div className="vh-pool-head">
            <span>Pool TAO</span>
            <b>{fmt(cur?.poolTao ?? null, 'tao')} τ</b>
          </div>
          <Chart pts={pts} k="poolTao" hi={hi} setHi={setHi} height={90} label="Pool TAO" fmtV={(v) => fmt(v, 'tao')} />
        </div>

        <aside className="vh-sub-why">
          <h3>Why it is on the page</h3>
          <Why r={r} />
          <h3>Where it sits</h3>
          <div className="vh-sits">
            <QuadMini r={r} />
            <div className="vh-sits-figs">
              <span><b className={(s.cols.ch30.v ?? 0) >= 0 ? 'is-up' : 'is-down'}>{sp(s.cols.ch30.v)}</b> 30d<StatusMark fig={s.cols.ch30} pass={pass} label="30d change" /></span>
              <span><b className={(s.cols.ch7.v ?? 0) >= 0 ? 'is-up' : 'is-down'}>{sp(s.cols.ch7.v)}</b> 7d<StatusMark fig={s.cols.ch7} pass={pass} label="7d change" /></span>
            </div>
          </div>
          <h3>Depth</h3>
          <p className="vh-depth">TAO to move price 0.5%: <b>{fmt(s.depth.buyTao, 'tao')}</b> up, <b>{fmt(s.depth.sellTao, 'tao')}</b> down</p>
          <h3>Emission shares</h3>
          <div className="vh-share-bar" aria-hidden>{split.map(([k, v, c]) => <span key={k} className={`is-${c}`} style={{ flexGrow: v }} />)}</div>
          <div className="vh-share-key">
            {split.map(([k, v, c]) => <span key={k}><i className={`is-${c}`} />{k} {pct(v)}</span>)}
            {([['Burn', sh.burn], ['Recycle', sh.recycle], ['Gamma', sh.gamma], ['Miner burned', sh.minerBurned]] as [string, number][])
              .filter(([, v]) => v > 0).map(([k, v]) => <span key={k}>{k} {pct(v)}</span>)}
          </div>
          <h3>Flags</h3>
          {s.flags.length ? (
            <div className="vh-flags">{s.flags.map((f) => <span key={f} className={`vh-flag is-${FLAGS[f].tone}`}>{FLAGS[f].label}</span>)}</div>
          ) : <p className="vh-quiet">No flags.</p>}
          <h3>Changes this pass</h3>
          {changes.length ? (
            <ul className="vh-changes">{changes.map((c, i) => <li key={i}>{changeText(c)}</li>)}</ul>
          ) : <p className="vh-quiet">No changes in this pass.</p>}
        </aside>

        <div className="vh-figs">
          {GROUPS.map((g) => (
            <section key={g} className="vh-fig-group">
              <h4>{g}</h4>
              <dl>
                {COLUMNS.filter((c) => c.group === g).map((c) => {
                  const fig = s.cols[c.key];
                  const immune = c.key === 'pruneRank' && s.cols.immune;
                  return (
                    <div key={c.key} className="vh-fig">
                      <dt title={c.help}>{c.label}</dt>
                      <dd>{immune ? 'Immune' : fmt(fig.v, c.fmt)}<StatusMark fig={fig} pass={pass} label={c.label} /></dd>
                    </div>
                  );
                })}
                {g === 'Deregistration' && <div className="vh-fig"><dt>Immune</dt><dd>{s.cols.immune ? 'Yes' : 'No'}</dd></div>}
              </dl>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
