// PROTOTYPE, throwaway (issue #15). Subnet view: replaces the rail content, chart first,
// then why it is on the page, its quadrant, and the grouped figures with status marks.
import { useEffect, useRef, useState } from 'react';
import { COLUMNS, FLAGS, GROUPS, fmt } from '../columns';
import { QUADRANT_LABEL, RED_LABEL, RED_RULES, RISK_FLAGS, TURN, type MarketRow, type Quadrant, type RedKind } from '../market';
import type { Change, Pass, Point } from '../types';
import { C, Star, StatusMark, priceText, signed } from './Parts';

function ruleFor(k: RedKind): string {
  if ((RISK_FLAGS as string[]).includes(k)) return RED_RULES[0];
  return k === 'shortsAtCap' ? RED_RULES[1] : k === 'longHeld' ? RED_RULES[2] : k === 'pruneDanger' ? RED_RULES[3] : RED_RULES[4];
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
  const n = points.length;
  if (n < 2) return <p className="mm-quiet">No history yet.</p>;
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
    <div className={`mm-area ${up ? 'is-up' : 'is-down'}`} style={{ height: H }} onPointerMove={onMove} onPointerDown={onMove}
      onPointerLeave={() => setHi(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img"
        aria-label={`${label}, from ${format(vs[0])} to ${format(vs[n - 1])} ${unit}`}>
        <line x1="0" x2={W} y1={y(vs[0])} y2={y(vs[0])} className="mm-area-base" vectorEffect="non-scaling-stroke" />
        <path d={line} className="mm-area-line" vectorEffect="non-scaling-stroke" />
      </svg>
      {hi != null && hi < n && (
        <>
          <span className="mm-cross" style={{ left: `${(x(hi) / W) * 100}%` }} />
          <span className="mm-cross-dot" style={{ left: `${(x(hi) / W) * 100}%`, top: `${(y(vs[hi]) / H) * 100}%` }} />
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

const QCELL: [Quadrant, number, number][] = [['turningUp', 0, 0], ['strong', 50, 0], ['turningDown', 50, 50], ['weak', 0, 50]];

function QuadMini({ row }: { row: MarketRow }) {
  const q = row.quadrant;
  const c30 = row.across, c7 = row.up;
  if (!q || c30 == null || c7 == null) return <p className="mm-quiet">Too young to place: it needs 30 days of price.</p>;
  const px = 50 + Math.tanh(c30 / 40) * 42;
  const py = 50 - Math.tanh(c7 / (row.upKey === 'flow7' ? 3 : 12)) * 42;
  const risk = row.reds.length > 0;
  return (
    <div className="mm-qmini">
      <svg viewBox="0 0 100 100" width="92" height="92" aria-hidden>
        {QCELL.map(([k, x, y]) => (
          <rect key={k} x={x + 0.5} y={y + 0.5} width="49" height="49" fill={k === q ? C.discEmpty : y ? C.bgLow : C.bg} stroke={C.disc} />
        ))}
        <circle cx={px} cy={py} r="6.5" fill={C.bg} />
        <circle cx={px} cy={py} r="4" fill={C.disc} stroke={risk ? C.warn : C.ink} strokeWidth={risk ? 1.5 : 1} />
      </svg>
      <div>
        <p className="mm-qmini-q">{QUADRANT_LABEL[q]}</p>
        <p className="mm-quiet">30d{row.upKey === 'ch7LongsOut' ? ' longs out' : ''} <b className={c30 >= 0 ? 'is-up' : 'is-down'}>{signed(c30)}</b> · {row.upKey === 'flow7' ? 'net flow 7d' : row.upKey === 'ch7LongsOut' ? '7d longs out' : '7d'} <b className={c7 >= 0 ? 'is-up' : 'is-down'}>{signed(c7)}</b></p>
        <p className="mm-quiet">Across is 30 days, up is 7 days. Turning up means down over 30 days but up this week.</p>
      </div>
    </div>
  );
}

export function SubnetView({ row, pass, logo, starred, onStar, onClose, backLabel, focusBack }: {
  row: MarketRow; pass: Pass; logo: string | null; starred: boolean; onStar: () => void; onClose: () => void; backLabel: string; focusBack: boolean;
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
  const split: [string, number, string][] = [['Owner', sh.owner, C.ink], ['Validators', sh.validator, C.mute], ['Miners', sh.miner, C.ring]];
  const more: [string, number][] = [['Burn', sh.burn], ['Recycle', sh.recycle], ['Gamma', sh.gamma], ['Miner emission burned', sh.minerBurned]];
  const changes = pass.changes.filter((c) => c.netuid === s.netuid);
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  const backRef = useRef<HTMLButtonElement>(null);
  // focus moves to Back only when the viewer opened this view; a page loaded on ?sn= keeps focus where it is
  useEffect(() => { if (focusBack) backRef.current?.focus({ preventScroll: true }); }, []);

  return (
    <article className="mm-sub" aria-labelledby="mm-sub-title">
      <div className="mm-sub-head" data-drag>
        <button ref={backRef} type="button" className="mm-back" onClick={onClose} aria-label={`Back to ${backLabel} (Esc)`}>
          <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden><path d="M12.5 4.5L7 10l5.5 5.5" fill="none" stroke="currentColor" strokeWidth="1.5" /></svg>
          {backLabel}
        </button>
        <Star on={starred} onToggle={onStar} name={s.name} big />
      </div>

      <div className="mm-sub-title">
        <span className="mm-sub-logo" aria-hidden>{logo ? <img src={logo} alt="" /> : <span>{s.netuid}</span>}</span>
        <span className="mm-sn is-big">SN{s.netuid}</span>
        <h2 id="mm-sub-title">{s.name}</h2>
        {s.symbol && <span className="mm-sym">{s.symbol}</span>}
      </div>

      <div className="mm-sub-price" aria-live="polite">
        <span className="mm-sub-p">{priceText(hi == null ? s.cols.price.v : pAt)}<small> τ</small></span>
        {hi == null && <StatusMark fig={s.cols.price} pass={pass} label="Alpha price" />}
        <span className={`mm-pill ${chg == null ? '' : chg >= 0 ? 'is-up' : 'is-down'}`}>{signed(chg)}</span>
        <span className="mm-quiet">{hi == null ? (hourly ? 'past 7 days' : 'past 90 days') : when(pts[at].t, hourly)}</span>
        <span className="mm-range" role="radiogroup" aria-label="Chart range">
          {(['7d', '90d'] as const).map((r) => (
            <button key={r} type="button" role="radio" aria-checked={range === r} className={range === r ? 'is-on' : ''} onClick={() => { setRange(r); setHi(null); }}>
              {r === '7d' ? '7D' : '90D'}
            </button>
          ))}
        </span>
      </div>

      <Area points={pts} field="price" height={190} hi={hi} setHi={setHi} label="Alpha price" unit="TAO" format={priceText} />
      <div className="mm-pool-h">
        <span>Pool TAO</span>
        <b>{fmt(hi == null ? s.cols.poolTao.v : pts[at]?.poolTao ?? null, 'tao')} τ</b>
        {hi == null && <StatusMark fig={s.cols.poolTao} pass={pass} label="Pool TAO" />}
      </div>
      <Area points={pts} field="poolTao" height={64} hi={hi} setHi={setHi} label="Pool TAO" unit="TAO" format={(v) => fmt(v, 'tao')} />

      <section className="mm-sec">
        <h3>Why it is here</h3>
        {!row.turns.length && !row.reds.length && <p className="mm-quiet">No turn and no red signal in this pass.</p>}
        <ul className="mm-reasons">
          {row.turns.map((t) => (
            <li key={t.kind} className={`mm-reason is-${TURN[t.kind].tone}`}>
              <span className="mm-reason-ico" aria-hidden>{TURN[t.kind].tone === 'up' ? '↗' : '↘'}</span>
              <span className="mm-reason-body"><b>{TURN[t.kind].label}</b><span>{t.detail}</span>
                {why === t.kind && <span className="mm-reason-rule">Rule: {TURN[t.kind].rule}.</span>}
              </span>
              <button type="button" className="mm-why" aria-expanded={why === t.kind} onClick={() => setWhy(why === t.kind ? null : t.kind)}>Why?</button>
            </li>
          ))}
          {row.reds.map((r) => (
            <li key={r} className="mm-reason is-red">
              <span className="mm-reason-ico" aria-hidden>!</span>
              <span className="mm-reason-body"><b>{RED_LABEL[r]}</b><span>Red signal {row.reds.indexOf(r) + 1} of {row.reds.length}</span>
                {why === r && <span className="mm-reason-rule">Rule: {ruleFor(r)}.</span>}
              </span>
              <button type="button" className="mm-why" aria-expanded={why === r} onClick={() => setWhy(why === r ? null : r)}>Why?</button>
            </li>
          ))}
        </ul>
      </section>

      <section className="mm-sec">
        <h3>On the map</h3>
        <QuadMini row={row} />
      </section>

      <section className="mm-sec">
        <h3>Figures</h3>
        <div className="mm-figs">
          {GROUPS.map((g) => (
            <div key={g} className="mm-fig-group">
              <h4>{g}</h4>
              <dl>
                {COLUMNS.filter((c) => c.group === g).map((c) => {
                  const fig = s.cols[c.key];
                  const imm = c.key === 'pruneRank' && s.cols.immune;
                  return (
                    <div key={c.key} className={`mm-fig${fig.s !== 'ok' ? ` is-${fig.s}` : ''}`}>
                      <dt title={c.help}>{c.label}</dt>
                      <dd>
                        <span className="mm-fig-v">{imm ? 'Immune' : fmt(fig.v, c.fmt) || '–'}</span>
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

      <section className="mm-sec">
        <h3>Flags</h3>
        {s.flags.length ? (
          <div className="mm-flags">
            {s.flags.map((f) => <span key={f} className={`mm-chip ${FLAGS[f].tone === 'risk' ? 'is-red' : 'is-info'}`}>{FLAGS[f].label}</span>)}
          </div>
        ) : <p className="mm-quiet">No flags.</p>}
      </section>

      <section className="mm-sec">
        <h3>Emission shares</h3>
        <div className="mm-share" aria-hidden>
          {split.map(([k, v, c]) => <span key={k} style={{ flexGrow: v, background: c }} />)}
        </div>
        <dl className="mm-share-l">
          {split.map(([k, v, c]) => <div key={k}><dt><i style={{ background: c }} />{k}</dt><dd>{pct(v)}</dd></div>)}
          {more.filter(([, v]) => v > 0).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{pct(v)}</dd></div>)}
        </dl>
      </section>

      <section className="mm-sec">
        <h3>Depth</h3>
        <p className="mm-depth">TAO to move price 0.5%</p>
        <div className="mm-depth-bars">
          {(['buyTao', 'sellTao'] as const).map((k) => {
            const v = s.depth[k];
            const mx = Math.max(s.depth.buyTao, s.depth.sellTao, 1);
            return (
              <div key={k} className={`mm-depth-row ${k === 'buyTao' ? 'is-up' : 'is-down'}`}>
                <span>{k === 'buyTao' ? 'Buy' : 'Sell'}</span>
                <span className="mm-depth-bar"><i style={{ width: `${(v / mx) * 100}%` }} /></span>
                <b>{fmt(v, 'tao')} τ</b>
              </div>
            );
          })}
        </div>
      </section>

      <section className="mm-sec">
        <h3>Changes, last 24h</h3>
        {changes.length ? (
          <ul className="mm-changes">
            {changes.map((c, i) => (
              <li key={i}>{changeText(c)}{c.old != null || c.new != null ? <span className="mm-quiet"> {c.old ?? '–'} → {c.new ?? '–'}</span> : null}</li>
            ))}
          </ul>
        ) : <p className="mm-quiet">No changes since the pass 24h ago.</p>}
      </section>
    </article>
  );
}
