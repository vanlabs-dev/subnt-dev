// PROTOTYPE, throwaway (issue #15). Variant I Subnet view: replaces the rail content, chart first,
// then why it is on the page, its quadrant, and the grouped figures with status marks.
import { useEffect, useId, useRef, useState } from 'react';
import { COLUMNS, FLAGS, GROUPS, fmt } from '../columns';
import { QUADRANT_LABEL, RED_LABEL, RED_RULES, RISK_FLAGS, TURN, type MarketRow, type RedKind } from '../market';
import type { Change, Pass, Point } from '../types';
import { HEAT, QUAD_TONE, Star, StatusMark, heat, priceText, signed } from './VariantIParts';

function ruleFor(k: RedKind): string {
  if ((RISK_FLAGS as string[]).includes(k)) return RED_RULES[0];
  return k === 'shortsAtCap' ? RED_RULES[1] : k === 'pruneDanger' ? RED_RULES[2] : RED_RULES[3];
}

function when(t: string, hourly: boolean) {
  const d = new Date(t);
  return hourly
    ? d.toLocaleString(undefined, { weekday: 'short', hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

function Area({ points, field, height, hi, setHi, label, unit, format }: {
  points: Point[]; field: 'price' | 'poolTao'; height: number; hi: number | null; setHi: (i: number | null) => void;
  label: string; unit: string; format: (v: number) => string;
}) {
  const gid = useId();
  const n = points.length;
  if (n < 2) return <p className="vi-quiet">No history yet.</p>;
  const W = 600, H = height;
  const vs = points.map((p) => p[field]);
  const min = Math.min(...vs), max = Math.max(...vs), span = max - min || 1;
  const x = (i: number) => (i / (n - 1)) * W;
  const y = (v: number) => 8 + (1 - (v - min) / span) * (H - 16);
  const line = vs.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
  const up = vs[n - 1] >= vs[0];
  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setHi(Math.round(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * (n - 1)));
  };
  return (
    <div className={`vi-area ${up ? 'is-up' : 'is-down'}`} style={{ height: H }} onPointerMove={onMove} onPointerDown={onMove}
      onPointerLeave={() => setHi(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img"
        aria-label={`${label}, from ${format(vs[0])} to ${format(vs[n - 1])} ${unit}`}>
        <defs>
          <linearGradient id={gid} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="currentColor" stopOpacity="0.32" />
            <stop offset="0.7" stopColor="currentColor" stopOpacity="0.05" />
            <stop offset="1" stopColor="currentColor" stopOpacity="0" />
          </linearGradient>
        </defs>
        <line x1="0" x2={W} y1={y(vs[0])} y2={y(vs[0])} className="vi-area-base" vectorEffect="non-scaling-stroke" />
        <path d={`${line}L${W},${H}L0,${H}Z`} fill={`url(#${gid})`} />
        <path d={line} className="vi-area-line" vectorEffect="non-scaling-stroke" />
      </svg>
      {hi != null && hi < n && (
        <>
          <span className="vi-cross" style={{ left: `${(x(hi) / W) * 100}%` }} />
          <span className="vi-cross-dot" style={{ left: `${(x(hi) / W) * 100}%`, top: `${(y(vs[hi]) / H) * 100}%` }} />
        </>
      )}
    </div>
  );
}

function changeText(c: Change): string {
  if (c.kind === 'flagSet') return `Flag set: ${FLAGS[c.detail as keyof typeof FLAGS]?.label ?? c.detail}`;
  if (c.kind === 'flagCleared') return `Flag cleared: ${FLAGS[c.detail as keyof typeof FLAGS]?.label ?? c.detail}`;
  return c.detail.charAt(0).toUpperCase() + c.detail.slice(1);
}

function QuadMini({ row }: { row: MarketRow }) {
  const q = row.quadrant;
  const c30 = row.s.cols.ch30.v, c7 = row.s.cols.ch7.v;
  if (!q || c30 == null || c7 == null) return <p className="vi-quiet">Too young to place: it needs 30 days of price.</p>;
  const px = 50 + Math.tanh(c30 / 40) * 42;
  const py = 50 - Math.tanh(c7 / 12) * 42;
  return (
    <div className="vi-qmini">
      <svg viewBox="0 0 100 100" width="92" height="92" aria-hidden>
        <rect x="0" y="0" width="50" height="50" fill={QUAD_TONE.turningUp} opacity={q === 'turningUp' ? 0.34 : 0.1} rx="6" />
        <rect x="50" y="0" width="50" height="50" fill={QUAD_TONE.strong} opacity={q === 'strong' ? 0.34 : 0.1} rx="6" />
        <rect x="50" y="50" width="50" height="50" fill={QUAD_TONE.turningDown} opacity={q === 'turningDown' ? 0.34 : 0.1} rx="6" />
        <rect x="0" y="50" width="50" height="50" fill={QUAD_TONE.weak} opacity={q === 'weak' ? 0.34 : 0.1} rx="6" />
        <circle cx={px} cy={py} r="5" fill={HEAT[heat(row.reds.length)]} stroke="#fff" strokeWidth="1.5" />
      </svg>
      <div>
        <p className="vi-qmini-q" style={{ color: QUAD_TONE[q] }}>{QUADRANT_LABEL[q]}</p>
        <p className="vi-quiet">30d <b className={c30 >= 0 ? 'is-up' : 'is-down'}>{signed(c30)}</b> · 7d <b className={c7 >= 0 ? 'is-up' : 'is-down'}>{signed(c7)}</b></p>
        <p className="vi-quiet">Across is 30 days, up is 7 days. Turning up means down over 30 days but up this week.</p>
      </div>
    </div>
  );
}

export function SubnetView({ row, pass, starred, onStar, onClose, backLabel }: {
  row: MarketRow; pass: Pass; starred: boolean; onStar: () => void; onClose: () => void; backLabel: string;
}) {
  const s = row.s;
  const [range, setRange] = useState<'7d' | '90d'>('7d');
  const [hi, setHi] = useState<number | null>(null);
  const [why, setWhy] = useState<string | null>(null);
  const hourly = range === '7d';
  const pts = hourly ? s.history.hourly : s.history.daily;
  const at = hi ?? pts.length - 1;
  const p0 = pts[0]?.price, pAt = pts[at]?.price;
  const chg = p0 && pAt != null ? ((pAt - p0) / p0) * 100 : null;
  const sh = s.shares;
  const split: [string, number, string][] = [['Owner', sh.owner, '#ff8a3d'], ['Validators', sh.validator, '#7aa2ff'], ['Miners', sh.miner, '#2ee6d6']];
  const more: [string, number][] = [['Burn', sh.burn], ['Recycle', sh.recycle], ['Gamma', sh.gamma], ['Miner emission burned', sh.minerBurned]];
  const changes = pass.changes.filter((c) => c.netuid === s.netuid);
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  const hn = heat(row.reds.length);
  const backRef = useRef<HTMLButtonElement>(null);
  useEffect(() => { backRef.current?.focus({ preventScroll: true }); }, []);

  return (
    <article className="vi-sub" aria-labelledby="vi-sub-title">
      <div className="vi-sub-head" data-drag>
        <button ref={backRef} type="button" className="vi-back" onClick={onClose} aria-label={`Back to ${backLabel} (Esc)`}>
          <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden><path d="M12.5 4.5L7 10l5.5 5.5" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" /></svg>
          {backLabel}
        </button>
        <Star on={starred} onToggle={onStar} name={s.name} big />
      </div>

      <div className="vi-sub-title">
        <span className="vi-sn is-big">SN{s.netuid}</span>
        <h2 id="vi-sub-title">{s.name}</h2>
        {s.symbol && <span className="vi-sym">{s.symbol}</span>}
      </div>

      <div className="vi-sub-price" aria-live="polite">
        <span className="vi-sub-p">{priceText(hi == null ? s.cols.price.v : pAt)}<small> τ</small></span>
        {hi == null && <StatusMark fig={s.cols.price} pass={pass} label="Alpha price" />}
        <span className={`vi-pill ${chg == null ? '' : chg >= 0 ? 'is-up' : 'is-down'}`}>{signed(chg)}</span>
        <span className="vi-quiet">{hi == null ? (hourly ? 'past 7 days' : 'past 90 days') : when(pts[at].t, hourly)}</span>
        <span className="vi-range" role="radiogroup" aria-label="Chart range">
          {(['7d', '90d'] as const).map((r) => (
            <button key={r} type="button" role="radio" aria-checked={range === r} className={range === r ? 'is-on' : ''} onClick={() => { setRange(r); setHi(null); }}>
              {r === '7d' ? '7D' : '90D'}
            </button>
          ))}
        </span>
      </div>

      <Area points={pts} field="price" height={190} hi={hi} setHi={setHi} label="Alpha price" unit="TAO" format={priceText} />
      <div className="vi-pool-h">
        <span>Pool TAO</span>
        <b>{fmt(hi == null ? s.cols.poolTao.v : pts[at]?.poolTao ?? null, 'tao')} τ</b>
        {hi == null && <StatusMark fig={s.cols.poolTao} pass={pass} label="Pool TAO" />}
      </div>
      <Area points={pts} field="poolTao" height={64} hi={hi} setHi={setHi} label="Pool TAO" unit="TAO" format={(v) => fmt(v, 'tao')} />

      <section className="vi-sec">
        <h3>Why it is here</h3>
        {!row.turns.length && !row.reds.length && <p className="vi-quiet">No turn and no red signal in this pass.</p>}
        <ul className="vi-reasons">
          {row.turns.map((t) => (
            <li key={t.kind} className={`vi-reason is-${TURN[t.kind].tone}`}>
              <span className="vi-reason-ico" aria-hidden>{TURN[t.kind].tone === 'up' ? '↗' : '↘'}</span>
              <span className="vi-reason-body"><b>{TURN[t.kind].label}</b><span>{t.detail}</span>
                {why === t.kind && <span className="vi-reason-rule">Rule: {TURN[t.kind].rule}.</span>}
              </span>
              <button type="button" className="vi-why" aria-expanded={why === t.kind} onClick={() => setWhy(why === t.kind ? null : t.kind)}>Why?</button>
            </li>
          ))}
          {row.reds.map((r) => (
            <li key={r} className="vi-reason is-red" style={{ '--c': HEAT[hn] } as React.CSSProperties}>
              <span className="vi-reason-ico" aria-hidden>!</span>
              <span className="vi-reason-body"><b>{RED_LABEL[r]}</b><span>Red signal {row.reds.indexOf(r) + 1} of {row.reds.length}</span>
                {why === r && <span className="vi-reason-rule">Rule: {ruleFor(r)}.</span>}
              </span>
              <button type="button" className="vi-why" aria-expanded={why === r} onClick={() => setWhy(why === r ? null : r)}>Why?</button>
            </li>
          ))}
        </ul>
      </section>

      <section className="vi-sec">
        <h3>On the map</h3>
        <QuadMini row={row} />
      </section>

      <section className="vi-sec">
        <h3>Figures</h3>
        <div className="vi-figs">
          {GROUPS.map((g) => (
            <div key={g} className="vi-fig-group">
              <h4>{g}</h4>
              <dl>
                {COLUMNS.filter((c) => c.group === g).map((c) => {
                  const fig = s.cols[c.key];
                  const imm = c.key === 'pruneRank' && s.cols.immune;
                  return (
                    <div key={c.key} className={`vi-fig${fig.s !== 'ok' ? ` is-${fig.s}` : ''}`}>
                      <dt title={c.help}>{c.label}</dt>
                      <dd>
                        <span className="vi-fig-v">{imm ? 'Immune' : fmt(fig.v, c.fmt) || '–'}</span>
                        <StatusMark fig={fig} pass={pass} label={c.label} />
                      </dd>
                    </div>
                  );
                })}
              </dl>
            </div>
          ))}
        </div>
      </section>

      <section className="vi-sec">
        <h3>Flags</h3>
        {s.flags.length ? (
          <div className="vi-flags">
            {s.flags.map((f) => <span key={f} className={`vi-chip ${FLAGS[f].tone === 'risk' ? 'is-red' : 'is-info'}`} style={{ '--c': HEAT[2] } as React.CSSProperties}>{FLAGS[f].label}</span>)}
          </div>
        ) : <p className="vi-quiet">No flags.</p>}
      </section>

      <section className="vi-sec">
        <h3>Emission shares</h3>
        <div className="vi-share" aria-hidden>
          {split.map(([k, v, c]) => <span key={k} style={{ flexGrow: v, background: c }} />)}
        </div>
        <dl className="vi-share-l">
          {split.map(([k, v, c]) => <div key={k}><dt><i style={{ background: c }} />{k}</dt><dd>{pct(v)}</dd></div>)}
          {more.filter(([, v]) => v > 0).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{pct(v)}</dd></div>)}
        </dl>
      </section>

      <section className="vi-sec">
        <h3>Depth</h3>
        <p className="vi-depth">TAO to move price 0.5%</p>
        <div className="vi-depth-bars">
          {(['buyTao', 'sellTao'] as const).map((k) => {
            const v = s.depth[k];
            const mx = Math.max(s.depth.buyTao, s.depth.sellTao, 1);
            return (
              <div key={k} className={`vi-depth-row ${k === 'buyTao' ? 'is-up' : 'is-down'}`}>
                <span>{k === 'buyTao' ? 'Buy' : 'Sell'}</span>
                <span className="vi-depth-bar"><i style={{ width: `${(v / mx) * 100}%` }} /></span>
                <b>{fmt(v, 'tao')} τ</b>
              </div>
            );
          })}
        </div>
      </section>

      <section className="vi-sec">
        <h3>Changes, last 24h</h3>
        {changes.length ? (
          <ul className="vi-changes">
            {changes.map((c, i) => (
              <li key={i}>{changeText(c)}{c.old != null || c.new != null ? <span className="vi-quiet"> {c.old ?? '–'} → {c.new ?? '–'}</span> : null}</li>
            ))}
          </ul>
        ) : <p className="vi-quiet">No changes since the pass 24h ago.</p>}
      </section>
    </article>
  );
}
