// PROTOTYPE, throwaway (issue #15). Variant E (Briefing) building blocks: charts, pills, statement card.
import { useId, useState } from 'react';
import { RULES, TIER_LABEL, type Mark, type Statement, type Tier } from '../signals';
import { fmt, STATUS_TEXT, statusNote } from '../columns';
import type { Change, Fig, Pass, Point } from '../types';

const WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];
export const word = (n: number) => WORDS[n] ?? String(n);
export const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

export const MARK_LABEL: Record<Mark, string> = { held: 'Held', watching: 'Watching' };

export const CHANGE_KIND: Record<Change['kind'], string> = {
  flagSet: 'Flag set', flagCleared: 'Flag cleared', ownerShareRose: 'Owner share rose', ownerChanged: 'Owner changed',
  registered: 'Registered', renamed: 'Renamed', parameterChanged: 'Parameter change',
};

// Change over a series, in percent.
export function seriesChange(pts: Point[]): number | null {
  if (pts.length < 2 || !pts[0].price) return null;
  return ((pts[pts.length - 1].price - pts[0].price) / pts[0].price) * 100;
}

export function Pill({ v, big }: { v: number | null; big?: boolean }) {
  if (v == null) return <span className="ve-pill is-flat">n/a</span>;
  const tone = v > 0.05 ? 'is-up' : v < -0.05 ? 'is-down' : 'is-flat';
  return <span className={`ve-pill ${tone}${big ? ' is-big' : ''}`}>{fmt(v, 'signedPct')}</span>;
}

export function Sparkline({ pts }: { pts: Point[] }) {
  if (pts.length < 2) return <svg className="ve-spark" aria-hidden="true" />;
  const W = 100, H = 32;
  const v = pts.map((p) => p.price);
  let lo = Math.min(...v), hi = Math.max(...v);
  if (hi === lo) { hi += 1; lo -= 1; }
  const y = (n: number) => 2 + (1 - (n - lo) / (hi - lo)) * (H - 4);
  const d = v.map((n, i) => `${i ? 'L' : 'M'}${((i / (v.length - 1)) * W).toFixed(1)} ${y(n).toFixed(1)}`).join('');
  const up = v[v.length - 1] >= v[0];
  return (
    <svg className={`ve-spark ${up ? 'is-up' : 'is-down'}`} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
      <line x1="0" x2={W} y1={y(v[0])} y2={y(v[0])} className="ve-spark-base" vectorEffect="non-scaling-stroke" />
      <path d={d} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

// Large price chart for the Subnet view. Scrub with pointer or finger; the reading goes to onRead.
export function BigChart({ pts, fmtt, onRead }: { pts: Point[]; fmtt: (t: string) => string; onRead: (p: Point | null) => void }) {
  const id = useId();
  const [hover, setHover] = useState<number | null>(null);
  if (pts.length < 2) return <div className="ve-chart-empty">No price history</div>;
  const W = 600, H = 240, top = 12, bot = H - 12;
  const v = pts.map((p) => p.price);
  const hi0 = Math.max(...v), lo0 = Math.min(...v);
  let lo = lo0, hi = hi0;
  if (hi === lo) { hi += 1; lo -= 1; }
  const pad = (hi - lo) * 0.06; lo -= pad; hi += pad;
  const x = (i: number) => (i / (v.length - 1)) * W;
  const y = (n: number) => top + (1 - (n - lo) / (hi - lo)) * (bot - top);
  const d = v.map((n, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(n).toFixed(1)}`).join('');
  const up = v[v.length - 1] >= v[0];

  const pick = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const i = Math.max(0, Math.min(v.length - 1, Math.round(((e.clientX - r.left) / r.width) * (v.length - 1))));
    setHover(i);
    onRead(pts[i]);
  };
  const leave = () => { setHover(null); onRead(null); };

  return (
    <figure className={`ve-chart ${up ? 'is-up' : 'is-down'}`}>
      <div className="ve-chart-plot" onPointerMove={pick} onPointerDown={pick} onPointerLeave={leave} onPointerCancel={leave}>
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img"
          aria-label={`Price from ${fmt(v[0], 'price')} to ${fmt(v[v.length - 1], 'price')} TAO, high ${fmt(hi0, 'price')}, low ${fmt(lo0, 'price')}`}>
          <defs>
            <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="currentColor" stopOpacity=".28" />
              <stop offset="1" stopColor="currentColor" stopOpacity="0" />
            </linearGradient>
          </defs>
          <line x1="0" x2={W} y1={y(v[0])} y2={y(v[0])} className="ve-chart-base" vectorEffect="non-scaling-stroke" />
          <path d={`${d}L${W} ${bot}L0 ${bot}Z`} fill={`url(#${id})`} />
          <path d={d} className="ve-chart-line" vectorEffect="non-scaling-stroke" />
          {hover != null && <line x1={x(hover)} x2={x(hover)} y1={0} y2={H} className="ve-chart-cross" vectorEffect="non-scaling-stroke" />}
        </svg>
        {hover != null && <span className="ve-chart-dot" style={{ left: `${(x(hover) / W) * 100}%`, top: `${(y(v[hover]) / H) * 100}%` }} />}
        <span className="ve-chart-hi">{fmt(hi0, 'price')}</span>
        <span className="ve-chart-lo">{fmt(lo0, 'price')}</span>
      </div>
      <figcaption className="ve-chart-axis">
        <span>{fmtt(pts[0].t)}</span>
        <span>{fmtt(pts[pts.length - 1].t)}</span>
      </figcaption>
    </figure>
  );
}

// Which rule fired, from the statement id that signals.ts writes (e.g. exit-42-gate).
const RULE_KEY: Record<Tier, keyof typeof RULES> = { risk: 'risk', exit: 'exit', network: 'network', buy: 'buy', candidate: 'buy' };
function firedRule(st: Statement): number | 'all' {
  if (st.tier === 'buy' || st.tier === 'candidate') return 'all';
  if (st.tier === 'network') return 0;
  const tail = st.id.split('-').pop();
  if (st.tier === 'exit') return tail === 'gate' ? 0 : tail === 'flow' ? 1 : 2;
  return tail === 'prune' ? 1 : tail === 'owner' ? 2 : 0;
}

export function RuleList({ st }: { st: Statement }) {
  const key = RULE_KEY[st.tier];
  const hit = firedRule(st);
  return (
    <div className="ve-why">
      <p className="ve-why-lead">
        {hit === 'all' ? 'Shown because all of these hold:' : `Shown because one of the ${TIER_LABEL[st.tier].toLowerCase()} rules matched:`}
      </p>
      <ul>
        {RULES[key].map((r, i) => (
          <li key={r} className={hit === 'all' || hit === i ? 'is-hit' : ''}>{r}</li>
        ))}
      </ul>
    </div>
  );
}

export function EvidenceLine({ st }: { st: Statement }) {
  if (!st.evidence.length) return null;
  const net = st.tier === 'network' && st.evidence.length === 2 && st.evidence[0].label === 'Was';
  if (net) return <p className="ve-ev"><span>{st.evidence[0].value}</span> to <b>{st.evidence[1].value}</b></p>;
  return (
    <p className="ve-ev">
      {st.evidence.map((e, i) => (
        <span key={i} className="ve-ev-item">
          {e.label} <b>{e.value || 'no value'}</b>
          {e.quality && <small className="ve-ev-q">{e.quality}</small>}
        </span>
      ))}
    </p>
  );
}

type CardProps = { st: Statement; title: string | null; onOpen?: () => void; action?: React.ReactNode; item?: boolean };

// One statement, as a calm card: tier, subnet, plain sentence, small evidence, "Why?".
export function StatementCard({ st, title, onOpen, action, item = true }: CardProps) {
  const [why, setWhy] = useState(false);
  const body = (
    <>
      <span className={`ve-tier t-${st.tier}`}>{TIER_LABEL[st.tier]}</span>
      {title && <span className="ve-card-name">{title}{st.netuid != null && <small> SN{st.netuid}</small>}</span>}
      <span className="ve-card-line">{st.headline}</span>
    </>
  );
  return (
    <article className={`ve-card t-${st.tier}`}>
      {onOpen ? (
        <button className="ve-card-open" onClick={onOpen} data-ve-item={item ? '' : undefined} data-sn={st.netuid ?? undefined}>
          {body}
          <Chevron />
        </button>
      ) : (
        <div className="ve-card-open is-static" tabIndex={item ? 0 : undefined} data-ve-item={item ? '' : undefined}>{body}</div>
      )}
      <div className="ve-card-foot">
        <EvidenceLine st={st} />
        <span className="ve-card-acts">
          {action}
          <button className="ve-link" aria-expanded={why} onClick={() => setWhy((w) => !w)}>{why ? 'Hide' : 'Why?'}</button>
        </span>
      </div>
      {why && <RuleList st={st} />}
    </article>
  );
}

export function Chevron() {
  return (
    <svg className="ve-chev" viewBox="0 0 8 14" aria-hidden="true">
      <path d="M1 1l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

// Held / Watching / none as one segmented control.
export function MarkControl({ value, onChange, label, compact }: { value: Mark | undefined; onChange: (m: Mark | null) => void; label: string; compact?: boolean }) {
  const opts: { m: Mark | null; t: string }[] = [{ m: 'held', t: 'Held' }, { m: 'watching', t: compact ? 'Watch' : 'Watching' }, { m: null, t: 'None' }];
  return (
    <div className="ve-seg" role="radiogroup" aria-label={label}>
      {opts.map((o) => {
        const on = (value ?? null) === o.m;
        return (
          <button key={o.t} role="radio" aria-checked={on} aria-label={o.m === 'watching' ? 'Watching' : undefined} className={on ? 'is-on' : ''} onClick={() => onChange(o.m)}>{o.t}</button>
        );
      })}
    </div>
  );
}

const STATUS_GLYPH: Record<Exclude<Fig['s'], 'ok'>, string> = { blank: '–', stale: '◔', mismatch: '≠', unreviewed: '?', break: '⌇' };

// One mark per figure; the status word is in the accessible name, the reason opens on tap.
export function StatusMark({ fig, pass, open, onToggle }: { fig: Fig; pass: Pass; open: boolean; onToggle: () => void }) {
  if (fig.s === 'ok') return <span className="ve-smark is-none" aria-hidden="true" />;
  const note = statusNote(fig, pass.spec, pass.reviewedSpec);
  return (
    <button className={`ve-smark s-${fig.s}`} aria-label={`${STATUS_TEXT[fig.s]}: ${note}`} aria-expanded={open} title={note} onClick={onToggle}>
      {STATUS_GLYPH[fig.s]}
    </button>
  );
}
