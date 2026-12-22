// PROTOTYPE, throwaway (issue #15). Variant F Subnet view: opens in place under its row.
// Chart and statements first; the 21 figures, flags, shares, depth and change list sit behind "Show detail".
import { useId, useState } from 'react';
import { COLUMNS, FLAGS, GROUPS, fmt, statusNote, STATUS_TEXT } from '../columns';
import { RULES, type Mark, type Statement } from '../signals';
import type { Fig, Pass, Point, Subnet } from '../types';
import { MarkControl, NoteText, priceText } from './VariantFParts';

const STATUS_GLYPH: Record<Fig['s'], string> = { blank: '–', stale: '◷', mismatch: '≠', unreviewed: '?', break: '⌇', ok: '' };

function rulesFor(st: Statement): string[] {
  const key = st.tier === 'candidate' ? 'buy' : st.tier;
  return RULES[key];
}

function shortDate(t: string, hourly: boolean): string {
  const d = new Date(t);
  return hourly
    ? d.toLocaleString(undefined, { weekday: 'short', hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

function Chart({ points, hourly, now }: { points: Point[]; hourly: boolean; now: number | null }) {
  const gid = useId();
  const [hi, setHi] = useState<number | null>(null);
  const n = points.length;
  if (n < 2) return <p className="vf-quiet">No price history.</p>;
  const W = 600;
  const H = 220;
  const prices = points.map((p) => p.price);
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  const span = max - min || 1;
  const x = (i: number) => (i / (n - 1)) * W;
  const y = (v: number) => 12 + (1 - (v - min) / span) * (H - 24);
  const line = prices.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p).toFixed(1)}`).join('');
  const area = `${line}L${W},${H}L0,${H}Z`;
  const first = prices[0];
  const at = hi ?? n - 1;
  const cur = hi == null && now != null ? now : prices[at];
  const change = ((prices[at] - first) / first) * 100; // same basis as the row's pill
  const up = prices[n - 1] >= first;

  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const f = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    setHi(Math.round(f * (n - 1)));
  };

  return (
    <div className="vf-chartbox">
      <div className="vf-chart-head" aria-live="polite">
        <span className="vf-chart-price">{priceText(cur)}<span className="vf-unit"> τ</span></span>
        <span className={`vf-chart-ch ${change >= 0 ? 'is-up' : 'is-down'}`}>{fmt(change, 'signedPct')}</span>
        <span className="vf-chart-when">{hi == null ? (hourly ? 'past 7 days' : 'past 90 days') : shortDate(points[at].t, hourly)}</span>
      </div>
      <div className={`vf-chart ${up ? 'is-up' : 'is-down'}`} onPointerMove={onMove} onPointerLeave={() => setHi(null)}>
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img"
          aria-label={`Alpha price over the ${hourly ? 'past 7 days' : 'past 90 days'}, from ${priceText(first)} to ${priceText(prices[n - 1])} TAO`}>
          <defs>
            <linearGradient id={gid} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor="currentColor" stopOpacity="0.28" />
              <stop offset="0.6" stopColor="currentColor" stopOpacity="0.06" />
              <stop offset="1" stopColor="currentColor" stopOpacity="0" />
            </linearGradient>
          </defs>
          <line x1="0" x2={W} y1={y(first)} y2={y(first)} className="vf-chart-base" vectorEffect="non-scaling-stroke" />
          <path d={area} fill={`url(#${gid})`} />
          <path d={line} className="vf-chart-line" vectorEffect="non-scaling-stroke" />
        </svg>
        <span className="vf-chart-hi">{priceText(max)}</span>
        <span className="vf-chart-lo">{priceText(min)}</span>
        {hi != null && (
          <>
            <span className="vf-cross" style={{ left: `${(x(hi) / W) * 100}%` }} />
            <span className="vf-cross-dot" style={{ left: `${(x(hi) / W) * 100}%`, top: `${(y(prices[at]) / H) * 100}%` }} />
          </>
        )}
      </div>
    </div>
  );
}

function Statements({ list }: { list: Statement[] }) {
  const [why, setWhy] = useState<string | null>(null);
  if (!list.length) return <p className="vf-quiet">Nothing to say about this subnet in this pass.</p>;
  return (
    <ul className="vf-says">
      {list.map((st) => (
        <li key={st.id} className="vf-note" data-tier={st.tier}>
          <NoteText st={st} />
          <button type="button" className="vf-link vf-why" aria-expanded={why === st.id} onClick={() => setWhy(why === st.id ? null : st.id)}>
            Why?
          </button>
          {why === st.id && (
            <div className="vf-rules">
              <span>{st.tier === 'buy' || st.tier === 'candidate' ? 'Rule, all of:' : 'Rule, any one of:'}</span>
              <ul>{rulesFor(st).map((r) => <li key={r}>{r}</li>)}</ul>
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

function StatusMark({ fig, pass, label }: { fig: Fig; pass: Pass; label: string }) {
  const [open, setOpen] = useState(false);
  if (fig.s === 'ok') return null;
  const note = statusNote(fig, pass.spec, pass.reviewedSpec);
  return (
    <>
      <button type="button" className={`vf-st is-${fig.s}`} title={note} aria-expanded={open}
        aria-label={`${label}: ${STATUS_TEXT[fig.s]}. ${note}`} onClick={() => setOpen(!open)}>
        {STATUS_GLYPH[fig.s]}
      </button>
      {open && <span className="vf-st-note">{STATUS_TEXT[fig.s]}: {note}</span>}
    </>
  );
}

function Detail({ s, pass }: { s: Subnet; pass: Pass }) {
  const sh = s.shares;
  const split: [string, number][] = [['Owner', sh.owner], ['Validators', sh.validator], ['Miners', sh.miner]];
  const more: [string, number][] = [['Burn', sh.burn], ['Recycle', sh.recycle], ['Gamma', sh.gamma], ['Miner emission burned', sh.minerBurned]];
  const changes = pass.changes.filter((c) => c.netuid === s.netuid);
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  return (
    <div className="vf-detail">
      {GROUPS.map((g) => (
        <section key={g} className="vf-fig-group">
          <h4>{g}</h4>
          <dl>
            {COLUMNS.filter((c) => c.group === g).map((c) => {
              const fig = s.cols[c.key];
              const blankPrune = c.key === 'pruneRank' && s.cols.immune;
              return (
                <div key={c.key} className="vf-fig">
                  <dt title={c.help}>{c.label}</dt>
                  <dd>
                    <span className="vf-fig-v">{blankPrune ? 'Immune' : fmt(fig.v, c.fmt)}</span>
                    <StatusMark fig={fig} pass={pass} label={c.label} />
                  </dd>
                </div>
              );
            })}
            {g === 'Deregistration' && (
              <div className="vf-fig">
                <dt title="Young enough that it cannot be deregistered">Immune</dt>
                <dd><span className="vf-fig-v">{s.cols.immune ? 'Yes' : 'No'}</span></dd>
              </div>
            )}
          </dl>
        </section>
      ))}

      <section className="vf-fig-group">
        <h4>Flags</h4>
        {s.flags.length ? (
          <div className="vf-flags">
            {s.flags.map((f) => <span key={f} className={`vf-flag is-${FLAGS[f].tone}`}>{FLAGS[f].label}</span>)}
          </div>
        ) : <p className="vf-quiet">No flags.</p>}
      </section>

      <section className="vf-fig-group">
        <h4>Emission shares</h4>
        <div className="vf-share-bar" aria-hidden>
          {split.map(([k, v]) => <span key={k} className={`is-${k.toLowerCase()}`} style={{ flexGrow: v }} />)}
        </div>
        <dl>
          {[...split, ...more].map(([k, v]) => (
            <div key={k} className="vf-fig"><dt>{k}</dt><dd><span className="vf-fig-v">{pct(v)}</span></dd></div>
          ))}
        </dl>
      </section>

      <section className="vf-fig-group">
        <h4>Depth</h4>
        <p className="vf-depth">TAO to move price 0.5%: buy <b>{fmt(s.depth.buyTao, 'tao')} τ</b>, sell <b>{fmt(s.depth.sellTao, 'tao')} τ</b></p>
      </section>

      <section className="vf-fig-group">
        <h4>Change list, last 24h</h4>
        {changes.length ? (
          <ul className="vf-changes">
            {changes.map((c, i) => (
              <li key={i}>{c.detail}{c.old != null || c.new != null ? <span className="vf-quiet"> {c.old ?? '–'} → {c.new ?? '–'}</span> : null}</li>
            ))}
          </ul>
        ) : <p className="vf-quiet">No changes since the pass 24h ago.</p>}
      </section>
    </div>
  );
}

export function SubnetPanel({ s, pass, says, mark, onMark, animate }: {
  s: Subnet; pass: Pass; says: Statement[]; mark: Mark | null; onMark: (m: Mark | null) => void; animate: boolean;
}) {
  const [range, setRange] = useState<'7d' | '90d'>('7d');
  const [detail, setDetail] = useState(false);
  const hourly = range === '7d';
  return (
    <div id={`vf-panel-${s.netuid}`} className={`vf-panel${animate ? ' is-anim' : ''}`} role="region" aria-label={`${s.name}, Subnet view`}>
      <div className="vf-panel-in">
        <div className="vf-panel-body">
          <div className="vf-range" role="radiogroup" aria-label="Chart range">
            {(['7d', '90d'] as const).map((r) => (
              <button key={r} type="button" role="radio" aria-checked={range === r} className={range === r ? 'is-on' : ''} onClick={() => setRange(r)}>
                {r === '7d' ? '7D' : '90D'}
              </button>
            ))}
          </div>
          <Chart key={range} points={hourly ? s.history.hourly : s.history.daily} hourly={hourly} now={s.cols.price.v} />
          <Statements list={says} />
          <div className="vf-panel-mark">
            <MarkControl mark={mark} onChange={onMark} name={s.name} />
          </div>
          <button type="button" className="vf-disclose" aria-expanded={detail} onClick={() => setDetail(!detail)}>
            {detail ? 'Hide detail' : 'Show detail'}
            <span className="vf-disclose-hint">21 figures, flags, shares, depth, changes</span>
          </button>
          {detail && <Detail s={s} pass={pass} />}
        </div>
      </div>
    </div>
  );
}
