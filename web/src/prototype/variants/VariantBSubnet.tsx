// PROTOTYPE, throwaway (issue #15). Variant B (Lens): the Subnet view as a full page.
import { useEffect, useState } from 'react';

function usePhone() {
  const q = '(max-width: 899px)';
  const [m, setM] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const mq = window.matchMedia(q);
    const on = () => setM(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return m;
}
import type { Pass, Point, Subnet } from '../types';
import { FLAGS, STATUS_TEXT, fmt } from '../columns';
import { COL, FIG_GROUPS, ChangeItem, FigValue, MarkShape, Star, noteFor, num } from './VariantBParts';

const fmtTime = (t: string, hourly: boolean) => {
  const d = new Date(t);
  const md = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  return hourly ? `${md} ${String(d.getUTCHours()).padStart(2, '0')}:00` : md;
};

function Chart({ points, field, height, hourly, label, format, compact }: {
  compact?: boolean; points: Point[]; field: 'price' | 'poolTao'; height: number; hourly: boolean; label: string; format: (v: number) => string;
}) {
  const [hi, setHi] = useState<number | null>(null);
  const vs = points.map((p) => p[field]);
  const n = vs.length;
  // Plot area in a fixed 1000-wide viewBox stretched to the box; labels are HTML so they never stretch.
  const W = 1000, pt = 10, pb = 24, ih = height - pt - pb;
  const min = Math.min(...vs), max = Math.max(...vs);
  const span = max - min || max || 1;
  const lo = min - span * 0.06, hiV = max + span * 0.06;
  const x = (i: number) => (i / Math.max(1, n - 1)) * W;
  const y = (v: number) => pt + (1 - (v - lo) / (hiV - lo)) * ih;
  const line = vs.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join('');
  const area = `${line}L${W} ${pt + ih}L0 ${pt + ih}Z`;
  const up = vs[n - 1] >= vs[0];
  const ticks = [0, 1, 2, 3].map((i) => lo + ((hiV - lo) * (i + 0.5)) / 4);
  const xt = compact ? [0, Math.round((n - 1) / 2), n - 1] : [0, Math.round((n - 1) / 3), Math.round((2 * (n - 1)) / 3), n - 1];
  const at = hi ?? n - 1;
  const chg = ((vs[at] - vs[0]) / vs[0]) * 100;
  const gid = `vb-g-${field}`;
  const pct = (i: number) => `${(i / Math.max(1, n - 1)) * 100}%`;
  return (
    <div className="vb-chart">
      <div className="vb-chart-read">
        <span className="vb-chart-v">{format(vs[at])}</span>
        <span className={chg > 0 ? 'is-up' : chg < 0 ? 'is-down' : ''}>{fmt(chg, 'signedPct')}</span>
        <span className="vb-chart-t">{hi == null ? 'now' : fmtTime(points[at].t, hourly)}</span>
      </div>
      <div className="vb-chart-frame">
        <div className="vb-chart-box" style={{ height }}
          onPointerMove={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            setHi(Math.max(0, Math.min(n - 1, Math.round(((e.clientX - r.left) / r.width) * (n - 1)))));
          }}
          onPointerLeave={() => setHi(null)}>
          <svg viewBox={`0 0 ${W} ${height}`} preserveAspectRatio="none" width="100%" height={height} role="img"
            aria-label={`${label}, ${n} points, from ${format(vs[0])} to ${format(vs[n - 1])}`}>
            <defs>
              <linearGradient id={gid} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0" stopColor={up ? 'var(--up)' : 'var(--down)'} stopOpacity=".22" />
                <stop offset="1" stopColor={up ? 'var(--up)' : 'var(--down)'} stopOpacity="0" />
              </linearGradient>
            </defs>
            {ticks.map((t) => <line key={t} x1="0" x2={W} y1={y(t)} y2={y(t)} className="vb-grid" vectorEffect="non-scaling-stroke" />)}
            <path d={area} fill={`url(#${gid})`} />
            <path d={line} fill="none" stroke={up ? 'var(--up)' : 'var(--down)'} strokeWidth="1.6" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
            {hi != null && <line x1={x(hi)} x2={x(hi)} y1={pt} y2={pt + ih} className="vb-cross" vectorEffect="non-scaling-stroke" />}
          </svg>
          {hi != null && <i className="vb-chart-dot" style={{ left: pct(hi), top: y(vs[hi]), background: up ? 'var(--up)' : 'var(--down)' }} />}
          {xt.map((i, k) => (
            <span key={k} className={`vb-axis-x is-${k === 0 ? 'start' : k === xt.length - 1 ? 'end' : 'mid'}`} style={{ left: pct(i) }}>{fmtTime(points[i].t, hourly && !compact)}</span>
          ))}
        </div>
        <div className="vb-axis-y" style={{ height }} aria-hidden>
          {ticks.map((t) => <span key={t} style={{ top: y(t) }}>{format(t)}</span>)}
        </div>
      </div>
    </div>
  );
}

const SHARES: { k: keyof Subnet['shares']; label: string }[] = [
  { k: 'owner', label: 'Owner' }, { k: 'validator', label: 'Validators' }, { k: 'miner', label: 'Miners' },
  { k: 'burn', label: 'Burn' }, { k: 'recycle', label: 'Recycle' }, { k: 'gamma', label: 'Gamma' },
];

function Shares({ s }: { s: Subnet }) {
  const sh = s.shares;
  const pct = (v: number) => `${(v * 100).toFixed(v * 100 < 10 && v > 0 ? 1 : 0)}%`;
  return (
    <div className="vb-card">
      <h3>Emission shares</h3>
      <div className="vb-stack" role="img" aria-label={SHARES.map((x) => `${x.label} ${pct(sh[x.k])}`).join(', ') + `; ${pct(sh.minerBurned)} of the miner share burned`}>
        {SHARES.filter((x) => sh[x.k] > 0).map((x) => (
          <i key={x.k} className={`sh-${x.k}`} style={{ flexGrow: sh[x.k] }}>
            {x.k === 'miner' && sh.minerBurned > 0 && <b className="vb-burned" style={{ width: `${sh.minerBurned * 100}%` }} />}
          </i>
        ))}
      </div>
      <ul className="vb-legend">
        {SHARES.map((x) => (
          <li key={x.k} className={sh[x.k] === 0 ? 'is-zero' : ''}><i className={`sh-${x.k}`} />{x.label}<b>{pct(sh[x.k])}</b></li>
        ))}
        <li className={sh.minerBurned === 0 ? 'is-zero' : ''}><i className="sh-burned" />Miner share burned<b>{pct(sh.minerBurned)}</b></li>
      </ul>
    </div>
  );
}

function Depth({ s }: { s: Subnet }) {
  const { buyTao, sellTao } = s.depth;
  const m = Math.max(buyTao, sellTao) || 1;
  const pool = s.cols.poolTao.v;
  return (
    <div className="vb-card">
      <h3>Depth <span>TAO to move price 0.5%</span></h3>
      <div className="vb-depth">
        <div><span>Buy</span><div className="vb-dbar is-up"><i style={{ width: `${(buyTao / m) * 100}%` }} /></div><b>{fmt(buyTao, 'tao')} τ</b></div>
        <div><span>Sell</span><div className="vb-dbar is-down"><i style={{ width: `${(sellTao / m) * 100}%` }} /></div><b>{fmt(sellTao, 'tao')} τ</b></div>
      </div>
      {pool != null && <p className="vb-muted">Buy depth is {((buyTao / pool) * 100).toFixed(2)}% of the {fmt(pool, 'tao')} τ pool.</p>}
    </div>
  );
}

export function SubnetView({ pass, s, idx, total, prev, next, onBack, onGo, starred, onStar, range, onRange }: {
  pass: Pass; s: Subnet; idx: number; total: number; prev: Subnet | null; next: Subnet | null;
  onBack: () => void; onGo: (n: number) => void; starred: boolean; onStar: () => void;
  range: '7d' | '90d'; onRange: (r: '7d' | '90d') => void;
}) {
  const hourly = range === '7d';
  const phone = usePhone();
  const pts = hourly ? s.history.hourly : s.history.daily;
  const changes = pass.changes.filter((c) => c.netuid === s.netuid);
  const ch7 = s.cols.ch7, ch30 = s.cols.ch30;
  return (
    <article className="vb-sv" aria-label={`Subnet view, ${s.netuid} ${s.name}`}>
      <nav className="vb-sv-bar" aria-label="Subnet navigation">
        <button type="button" className="vb-back" onClick={onBack} data-autofocus>
          <svg viewBox="0 0 16 16" aria-hidden><path d="M10 3 5 8l5 5" fill="none" stroke="currentColor" strokeWidth="1.8" /></svg>
          Screener <kbd>Esc</kbd>
        </button>
        <div className="vb-walk">
          <button type="button" disabled={!prev} onClick={() => prev && onGo(prev.netuid)} aria-label={prev ? `Previous subnet, ${prev.netuid} ${prev.name}` : 'No previous subnet'}>
            <svg viewBox="0 0 16 16" aria-hidden><path d="M4 10l4-4 4 4" fill="none" stroke="currentColor" strokeWidth="1.8" /></svg>
            <span className="vb-walk-n">{prev ? <>{prev.netuid} {prev.name}</> : 'Start'}</span><kbd>k</kbd>
          </button>
          <button type="button" disabled={!next} onClick={() => next && onGo(next.netuid)} aria-label={next ? `Next subnet, ${next.netuid} ${next.name}` : 'No next subnet'}>
            <svg viewBox="0 0 16 16" aria-hidden><path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.8" /></svg>
            <span className="vb-walk-n">{next ? <>{next.netuid} {next.name}</> : 'End'}</span><kbd>j</kbd>
          </button>
        </div>
        <span className="vb-sv-pos">{idx + 1} <small>of {total}</small></span>
      </nav>

      <header className="vb-sv-hero">
        <div className="vb-sv-id">
          <div className="vb-sv-uid">SN{s.netuid}{s.symbol ? <span> · {s.symbol}</span> : null}</div>
          <h1>{s.name}<Star on={starred} onToggle={onStar} label={`${s.netuid} ${s.name}`} /></h1>
          <div className="vb-sv-meta">
            Registered at block #{num(s.registeredAt)} · {s.ageDays} days old{s.cols.immune ? ' · Immune' : ''}
          </div>
          <div className="vb-sv-flags">
            {s.flags.length === 0 && <span className="vb-none">No flags</span>}
            {s.flags.map((f) => <span key={f} className={`vb-flag is-${FLAGS[f].tone}`}>{FLAGS[f].label}</span>)}
          </div>
        </div>
        <div className="vb-sv-px">
          <div className="vb-sv-price"><FigValue fig={s.cols.price} col={COL.price} pass={pass} /><small>τ per alpha</small></div>
          <div className="vb-sv-chg">
            <span>7d <FigValue fig={ch7} col={COL.ch7} pass={pass} signed /></span>
            <span>30d <FigValue fig={ch30} col={COL.ch30} pass={pass} signed /></span>
            <span>Pool <FigValue fig={s.cols.poolTao} col={COL.poolTao} pass={pass} /> τ</span>
          </div>
        </div>
      </header>

      <div className="vb-sv-grid">
        <div className="vb-sv-main">
          <section className="vb-card vb-card--chart">
            <div className="vb-card-h">
              <h3>Alpha price</h3>
              <div className="vb-seg" role="radiogroup" aria-label="Price range">
                {(['7d', '90d'] as const).map((r) => (
                  <button key={r} type="button" role="radio" aria-checked={range === r} className={range === r ? 'is-on' : ''} onClick={() => onRange(r)}>
                    {r === '7d' ? '7d hourly' : '90d daily'}
                  </button>
                ))}
              </div>
            </div>
            <Chart key={`p${range}${s.netuid}`} points={pts} field="price" compact={phone} height={phone ? 210 : 300} hourly={hourly} label="Alpha price" format={(v) => fmt(v, 'price')} />
          </section>
          <section className="vb-card vb-card--chart">
            <div className="vb-card-h"><h3>Pool TAO</h3><span className="vb-muted">{hourly ? '7d hourly' : '90d daily'}</span></div>
            <Chart key={`t${range}${s.netuid}`} points={pts} field="poolTao" compact={phone} height={phone ? 120 : 150} hourly={hourly} label="Pool TAO" format={(v) => fmt(v, 'tao')} />
          </section>

          <section className="vb-figs" aria-label="Every figure">
            {FIG_GROUPS.map((g) => (
              <div key={g.label} className="vb-figgroup">
                <h3>{g.label}</h3>
                <dl>
                  {g.keys.map((k) => {
                    const fig = s.cols[k];
                    const col = COL[k];
                    const immune = k === 'pruneRank' && s.cols.immune;
                    return (
                      <div key={k} className={`vb-figcard s-${fig.s}`}>
                        <dt>{col.label}</dt>
                        <dd>
                          <div className="vb-figval">
                            {immune ? <span className="vb-immune">Immune</span> : <FigValue fig={fig} col={col} pass={pass} signed={col.fmt === 'signedPct'} />}
                          </div>
                          {fig.s !== 'ok' && !immune && (
                            <div className={`vb-fignote s-${fig.s}`}>
                              {fig.s !== 'blank' && <span className="vb-mark"><MarkShape s={fig.s} /></span>}
                              <b>{STATUS_TEXT[fig.s]}</b>{noteFor(fig, pass) !== STATUS_TEXT[fig.s] ? <> · {noteFor(fig, pass)}</> : null}
                            </div>
                          )}
                          {immune && <div className="vb-fignote">Young enough that it cannot be deregistered; no Prune rank</div>}
                          <div className="vb-fighelp">{col.help}</div>
                        </dd>
                      </div>
                    );
                  })}
                </dl>
              </div>
            ))}
          </section>
        </div>

        <aside className="vb-sv-side">
          <Depth s={s} />
          <Shares s={s} />
          <div className="vb-card">
            <h3>Changes <span>since the Pass about 24h ago</span></h3>
            {changes.length === 0
              ? <p className="vb-muted">No changes on this subnet.</p>
              : <ul className="vb-chglist">{changes.map((c, i) => <ChangeItem key={i} c={c} />)}</ul>}
          </div>
          <div className="vb-card">
            <h3>Flags</h3>
            <ul className="vb-flaglist">
              {(Object.keys(FLAGS) as (keyof typeof FLAGS)[]).map((f) => {
                const on = s.flags.includes(f);
                return <li key={f} className={on ? `is-on is-${FLAGS[f].tone}` : ''}><i aria-hidden />{FLAGS[f].label}<b>{on ? 'Set' : 'Clear'}</b></li>;
              })}
            </ul>
          </div>
        </aside>
      </div>
    </article>
  );
}
