// PROTOTYPE, throwaway (issue #15). Variant D shared bits: sparkline, change pill, statement, Why.
import { useId, useState } from 'react';
import { fmt } from '../columns';
import { RULES, TIER_LABEL, type Statement, type Tier } from '../signals';
import type { Pass, Point } from '../types';

export const TIER_TONE: Record<Tier, string> = { risk: 'red', exit: 'orange', network: 'blue', buy: 'green', candidate: 'green' };

export function stripLine(pass: Pass): string[] {
  const st = pass.strip;
  const on = [st.flowGateOn && 'flow', st.priceGateOn && 'price'].filter(Boolean) as string[];
  const gates = on.length === 0 ? 'Gates off' : on.length === 2 ? 'Flow and price gates on' : `${on[0][0].toUpperCase()}${on[0].slice(1)} gate on`;
  const tao = st.taoUsd.v != null ? `TAO $${st.taoUsd.v.toFixed(2)}` : 'TAO price unknown';
  const spec = st.unreviewedCount ? `Spec ${pass.spec}, ${st.unreviewedCount} unreviewed` : `Spec ${pass.spec}, reviewed`;
  return [tao, gates, spec];
}

export function Strip({ pass }: { pass: Pass }) {
  return (
    <p className="vd-strip" aria-label="Strip">{stripLine(pass).join('\u00a0· ')}</p>
  );
}

// Path through points scaled into a w by h box. Returns '' for fewer than 2 usable points.
export function linePath(vals: number[], w: number, h: number, pad = 2): { d: string; min: number; max: number } {
  const ok = vals.filter((v) => Number.isFinite(v));
  if (ok.length < 2) return { d: '', min: ok[0] ?? 0, max: ok[0] ?? 0 };
  const min = Math.min(...ok);
  const max = Math.max(...ok);
  const span = max - min || 1;
  const step = w / (vals.length - 1);
  let d = '';
  vals.forEach((v, i) => {
    if (!Number.isFinite(v)) return;
    const x = i * step;
    const y = pad + (h - pad * 2) * (1 - (v - min) / span);
    d += `${d ? 'L' : 'M'}${x.toFixed(2)} ${y.toFixed(2)}`;
  });
  return { d, min, max };
}

// Colored by the 7d change, so the line and the pill never disagree.
export function Sparkline({ pts, change }: { pts: Point[]; change: number | null }) {
  const vals = pts.map((p) => p.price);
  const { d, min, max } = linePath(vals, 64, 28);
  if (!d) return <span className="vd-spark vd-spark-empty" aria-hidden="true" />;
  const up = change != null ? change >= 0 : vals[vals.length - 1] >= vals[0];
  const span = max - min || 1;
  const base = 2 + 24 * (1 - (vals[0] - min) / span);
  return (
    <svg className={`vd-spark ${up ? 'up' : 'down'}`} viewBox="0 0 64 28" preserveAspectRatio="none" aria-hidden="true">
      <line x1="0" x2="64" y1={base} y2={base} className="vd-spark-base" vectorEffect="non-scaling-stroke" />
      <path d={d} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export function Pill({ v, big }: { v: number | null; big?: boolean }) {
  const tone = v == null ? 'flat' : v > 0 ? 'up' : v < 0 ? 'down' : 'flat';
  return (
    <span className={`vd-pill ${tone}${big ? ' big' : ''}`} aria-label={v == null ? '7 day change unknown' : `7 day change ${fmt(v, 'signedPct')}`}>
      {v == null ? '–' : fmt(v, 'signedPct')}
    </span>
  );
}

// Which rule in RULES fired for a statement; -1 means all of them hold (buy rule).
function firedRule(st: Statement): number {
  if (st.tier === 'buy' || st.tier === 'candidate') return -1;
  if (st.tier === 'network') return 0;
  if (st.tier === 'exit') return st.id.endsWith('-flow') ? 1 : st.id.endsWith('-shorts') ? 2 : 0;
  return st.id.endsWith('-prune') ? 1 : st.id.endsWith('-owner') ? 2 : 0;
}

export function Why({ st }: { st: Statement }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const key = st.tier === 'candidate' ? 'buy' : st.tier;
  const rules = RULES[key];
  const fired = firedRule(st);
  return (
    <>
      <button className="vd-why" aria-expanded={open} aria-controls={id} onClick={(e) => { e.stopPropagation(); setOpen((o) => !o); }}>
        {open ? 'Hide rule' : 'Why?'}
      </button>
      {open && (
        <div className="vd-rules" id={id}>
          <p>{fired < 0 ? 'Shown because all of these hold:' : 'Shown when any one of these holds:'}</p>
          <ul>
            {rules.map((r, i) => (
              <li key={i} className={fired < 0 || fired === i ? 'hit' : ''}>
                {(fired < 0 || fired === i) && <span className="vd-sr">Matched: </span>}{r}
              </li>
            ))}
          </ul>
          <p className="vd-rules-foot">Verdicts come from these rules only, never a score.</p>
        </div>
      )}
    </>
  );
}

export function Evidence({ st }: { st: Statement }) {
  if (!st.evidence.length) return null;
  return (
    <p className="vd-ev">
      {st.evidence.map((e, i) => (
        <span key={i}>
          {e.label} <b>{e.value || '–'}</b>
          {e.quality && <small className="vd-q"> ({e.quality})</small>}
        </span>
      ))}
    </p>
  );
}

type ItemProps = { st: Statement; onOpen?: (netuid: number, el: HTMLElement) => void; showSubnet?: boolean };

export function StatementItem({ st, onOpen, showSubnet = true }: ItemProps) {
  const tone = TIER_TONE[st.tier];
  const openable = onOpen && st.netuid != null;
  const who = st.netuid == null ? 'Network' : st.name ? `${st.name} · SN${st.netuid}` : `SN${st.netuid}`;
  return (
    <li className={`vd-st tone-${tone}${openable ? ' openable' : ''}`}>
      <p className="vd-st-tier"><i aria-hidden="true" />{TIER_LABEL[st.tier]}</p>
      {openable ? (
        <button className="vd-st-head" onClick={(e) => onOpen!(st.netuid!, e.currentTarget)}>
          {st.headline}
        </button>
      ) : (
        <p className="vd-st-head">{st.headline}</p>
      )}
      {showSubnet && <p className="vd-st-who">{who}</p>}
      <div className="vd-st-foot">
        <Evidence st={st} />
        <Why st={st} />
      </div>
    </li>
  );
}

export function plural(n: number, one: string, many: string) {
  return new Intl.PluralRules('en-US').select(n) === 'one' ? one : many;
}
