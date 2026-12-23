// PROTOTYPE, throwaway (issue #15). Round 3: market-wide judgement from visible rules, no score.
// Turning points (Q8), red signals counted not weighted (Q9), the map quadrant (Q7), the network band (Q6).
import { FLAGS } from './columns';
import type { FlagKey, Pass, Subnet } from './types';

export const MIN_AGE_DAYS = 14;
// Owner share high is left out: it fires on about a third of subnets, so it would drown the signal (owner, 2026-12-22).
// It stays a flag in the Subnet view.
export const RISK_FLAGS: FlagKey[] = ['gammaDiverted', 'emissionBurnHigh', 'emissionOff', 'transfersOff', 'contested'];

// ---------- Turning points ----------
export type TurnKind = 'turningUp' | 'turningDown' | 'flowTurning' | 'gateOpening';
// issue #24: price turns read the Longs-out price on both sides; squeeze setup is dropped
export const TURN: Record<TurnKind, { label: string; rule: string; tone: 'up' | 'down' }> = {
  turningUp: { label: 'Turning up', rule: 'Longs-out price: 30d −20% or worse, 7d +5% or better', tone: 'up' },
  turningDown: { label: 'Turning down', rule: 'Longs-out price: 30d +20% or better, 7d −10% or worse', tone: 'down' },
  flowTurning: { label: 'Flow turning', rule: 'Flow rank better by 20 or more places in 24h', tone: 'up' },
  gateOpening: { label: 'Gate opening', rule: 'Gate multiplier up 0.2 or more in 24h', tone: 'up' },
};

export type Turn = { kind: TurnKind; detail: string };

const v = (s: Subnet, k: keyof Subnet['cols']) => {
  const f = s.cols[k];
  return typeof f === 'object' ? f.v : null;
};
const pct = (x: number) => `${x > 0 ? '+' : x < 0 ? '−' : ''}${Math.abs(x).toFixed(Math.abs(x) < 10 ? 1 : 0)}%`;

export function turns(s: Subnet): Turn[] {
  if (s.ageDays < MIN_AGE_DAYS) return [];
  const out: Turn[] = [];
  const ch7 = v(s, 'ch7LongsOut'), ch30 = v(s, 'ch30LongsOut');
  const lo = (v(s, 'longPremium') ?? 0) > 0 ? ', longs out' : '';
  if (ch7 != null && ch30 != null) {
    if (ch30 <= -20 && ch7 >= 5) out.push({ kind: 'turningUp', detail: `${pct(ch30)} over 30d, ${pct(ch7)} over 7d${lo}` });
    if (ch30 >= 20 && ch7 <= -10) out.push({ kind: 'turningDown', detail: `${pct(ch30)} over 30d, ${pct(ch7)} over 7d${lo}` });
  }
  const fr = v(s, 'flowRank'), frPrev = s.prev24h?.flowRank;
  if (fr != null && frPrev != null && frPrev - fr >= 20) out.push({ kind: 'flowTurning', detail: `Flow rank ${frPrev} → ${fr} in 24h` });
  const g = v(s, 'gateMult'), gPrev = s.prev24h?.gateMult;
  if (g != null && gPrev != null && g - gPrev >= 0.2) out.push({ kind: 'gateOpening', detail: `Gate ${gPrev.toFixed(2)} → ${g.toFixed(2)} in 24h` });
  return out;
}

// ---------- Red signals (a count, each one visible) ----------
export type RedKind = FlagKey | 'shortsAtCap' | 'longHeld' | 'pruneDanger' | 'gateCrossed';
export const LONG_HELD_PCT = 5;
export const RED_LABEL: Record<RedKind, string> = {
  ...(Object.fromEntries(Object.entries(FLAGS).map(([k, f]) => [k, f.label])) as Record<FlagKey, string>),
  shortsAtCap: 'Shorts at the cap',
  longHeld: 'Held up by longs',
  pruneDanger: 'Near deregistration',
  gateCrossed: 'Gate fell below 0.9',
};
export const RED_RULES = [
  'Each risk flag: ' + RISK_FLAGS.map((f) => FLAGS[f].label.toLowerCase()).join(', '),
  'Shorts at the cap: short cap used 90% or more',
  `Held up by longs: long-held premium ${LONG_HELD_PCT}% or more`,
  'Near deregistration: prune rank 10 or lower',
  'Gate fell below 0.9 in the last 24h',
  'Ordered by how many apply. A count, not a score.',
];

export function reds(s: Subnet): RedKind[] {
  const out: RedKind[] = s.flags.filter((f) => RISK_FLAGS.includes(f));
  const cap = v(s, 'shortCapUsedPct');
  if (cap != null && cap >= 90) out.push('shortsAtCap');
  const prem = v(s, 'longPremium');
  if (prem != null && prem >= LONG_HELD_PCT) out.push('longHeld');
  const pr = v(s, 'pruneRank');
  if (pr != null && pr <= 10) out.push('pruneDanger');
  const g = v(s, 'gateMult'), gPrev = s.prev24h?.gateMult;
  if (g != null && gPrev != null && g < 0.9 && gPrev >= 0.9) out.push('gateCrossed');
  return out;
}

// ---------- Map quadrant (Q7): 30d change across, the up axis from issue #22 ----------
// ch7: raw 7d price. ch7LongsOut: 7d with the longs out, and 30d with the longs out across. flow7: Net flow 7d.
export type UpAxis = 'ch7' | 'ch7LongsOut' | 'flow7';
export const acrossKey = (up: UpAxis) => (up === 'ch7LongsOut' ? 'ch30LongsOut' : 'ch30') as 'ch30' | 'ch30LongsOut';
export type Quadrant = 'turningUp' | 'strong' | 'turningDown' | 'weak';
export const QUADRANT_LABEL: Record<Quadrant, string> = {
  turningUp: 'Turning up', strong: 'Strong', turningDown: 'Turning down', weak: 'Weak',
};
export function quadrant(s: Subnet, up: UpAxis = 'ch7'): Quadrant | null {
  const ch7 = v(s, up), ch30 = v(s, acrossKey(up));
  if (ch7 == null || ch30 == null) return null;
  if (ch30 < 0) return ch7 >= 0 ? 'turningUp' : 'weak';
  return ch7 >= 0 ? 'strong' : 'turningDown';
}

// ---------- Whole market ----------
export type MarketRow = { s: Subnet; turns: Turn[]; reds: RedKind[]; quadrant: Quadrant | null; up: number | null; across: number | null; upKey: UpAxis };
export type Market = {
  rows: MarketRow[];
  turning: MarketRow[]; // subnets with at least one turn, strongest first by number of turns then |7d|
  redList: MarketRow[]; // subnets with at least one red signal, most signals first
  network: Network;
};

export type Network = {
  spec: number; reviewedSpec: number; unreviewedCount: number; reviewed: boolean;
  flowGateOn: boolean; priceGateOn: boolean;
  shortCapPct: number; longCapPct: number; shortingOn: boolean; plainLongsOn: boolean; buyLongsOn: boolean;
  taoUsd: number | null; median7dPct: number | null;
  subnetCount: number; subnetLimit: number;
  block: number; time: string;
  lastChange: { text: string; old?: string; new?: string } | null;
  paramChanges: string[]; // every parameter change in the last 24h, plain words
};

export function market(pass: Pass, up: UpAxis = 'ch7'): Market {
  const rows = pass.subnets.map((s) => ({ s, turns: turns(s), reds: reds(s), quadrant: quadrant(s, up), up: v(s, up), across: v(s, acrossKey(up)), upKey: up }));
  const turning = rows
    .filter((r) => r.turns.length)
    .sort((a, b) => b.turns.length - a.turns.length || Math.abs(b.s.cols.ch7.v ?? 0) - Math.abs(a.s.cols.ch7.v ?? 0));
  const redList = rows
    .filter((r) => r.reds.length)
    .sort((a, b) => b.reds.length - a.reds.length || (b.s.cols.poolTao.v ?? 0) - (a.s.cols.poolTao.v ?? 0));
  const st = pass.strip;
  const params = pass.changes.filter((c) => c.kind === 'parameterChanged');
  const param = params[0];
  return {
    rows, turning, redList,
    network: {
      spec: pass.spec, reviewedSpec: pass.reviewedSpec, unreviewedCount: st.unreviewedCount, reviewed: pass.reviewedSpec >= pass.spec,
      flowGateOn: st.flowGateOn, priceGateOn: st.priceGateOn,
      shortCapPct: st.shortCapBps / 100, longCapPct: st.longCapBps / 100,
      shortingOn: st.shortingOn, plainLongsOn: st.plainLongsOn, buyLongsOn: st.buyLongsOn,
      taoUsd: st.taoUsd.v, median7dPct: st.median7dPct.v,
      subnetCount: st.subnetCount, subnetLimit: st.subnetLimit,
      block: pass.block, time: pass.time,
      lastChange: param ? { text: plainChange(param.detail, param.old, param.new) } : null,
      paramChanges: params.map((c) => plainChange(c.detail, c.old, c.new)),
    },
  };
}

// "short cap (max_short_share_bps) changed on 2026-12-21 23:14 UTC ..." 1000 -> 2000
// becomes "Short lending cap raised from 10% to 20% of pool, 2026-12-21".
export function plainChange(detail: string, old?: string, now?: string): string {
  const name = detail.split(/\s*\(|\s+changed/)[0].trim().replace(/^short cap/i, 'Short lending cap').replace(/^long cap/i, 'Long lending cap');
  const when = /on (\d{4}-\d{2}-\d{2})/.exec(detail)?.[1] ?? /\((\d{4}-\d{2}-\d{2})\)/.exec(detail)?.[1];
  const bps = /bps/.test(detail) || /bps/.test(old ?? '');
  const num = (x?: string) => (x == null ? NaN : parseFloat(x.replace(/[^\d.-]/g, '')));
  const o = num(old), n = num(now);
  const show = (x: number, raw?: string) => (bps && !Number.isNaN(x) ? `${+(x / 100).toFixed(2)}%` : raw ?? '');
  const nice = name.charAt(0).toUpperCase() + name.slice(1);
  const verb = !Number.isNaN(o) && !Number.isNaN(n) ? (n > o ? 'raised' : n < o ? 'lowered' : 'set') : 'changed';
  const body = verb === 'changed' ? `${nice} changed` : `${nice} ${verb} from ${show(o, old)} to ${show(n, now)}${bps ? ' of pool' : ''}`;
  return when ? `${body}, ${when}` : body;
}
