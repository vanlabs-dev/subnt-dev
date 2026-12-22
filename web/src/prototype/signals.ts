// PROTOTYPE, throwaway (issue #15). Turns a Pass plus the owner's Held/Watching marks into
// plain-words statements, from visible rules only (no score). Shared by variants D, E and F.
import { FLAGS, fmt, statusNote } from './columns';
import type { ColKey, Fig, FlagKey, Pass, Subnet } from './types';

export type Mark = 'held' | 'watching';
export type Marks = Record<number, Mark>;

// Q11 order: held exit and held risk first, then network, then watching buy candidates.
export type Tier = 'risk' | 'exit' | 'network' | 'buy' | 'candidate';
export const TIER_ORDER: Tier[] = ['risk', 'exit', 'network', 'buy', 'candidate'];
export const TIER_LABEL: Record<Tier, string> = {
  risk: 'Risk on a held subnet',
  exit: 'Consider exit',
  network: 'Network change',
  buy: 'Buy candidate',
  candidate: 'Worth a look',
};

export type Evidence = { label: string; value: string; quality?: string };

export type Statement = {
  id: string;
  tier: Tier;
  netuid: number | null;
  name: string | null;
  headline: string; // one line, plain words
  evidence: Evidence[]; // at most two figures
};

export const RISK_FLAGS: FlagKey[] = ['ownerShareHigh', 'gammaDiverted', 'emissionBurnHigh', 'emissionOff', 'transfersOff', 'contested'];

// Rules, written out so the page can show them.
export const RULES = {
  exit: [
    'Gate multiplier below 0.90',
    'Flow rank worse by 20 or more in 24h',
    'Open shorts up more than 1 point of pool in 24h',
  ],
  risk: [
    'A risk flag is set: ' + RISK_FLAGS.map((f) => FLAGS[f].label.toLowerCase()).join(', '),
    'Prune rank 10 or lower',
    'Owner changed',
  ],
  buy: ['Flow rank 40 or better', 'Gate multiplier 0.95 or more', 'Sell supply 3.5% a day or less', 'No risk flag'],
  network: ['Any parameter change', 'A gate switched on or off'],
};

function ev(pass: Pass, label: string, fig: Fig, key: ColKey | null, text?: string): Evidence {
  const col = key ? text ?? fmtKey(key, fig.v) : text ?? String(fig.v ?? '');
  const quality = fig.s === 'ok' ? undefined : fig.s === 'blank' ? 'no value' : `${fig.s}: ${statusNote(fig, pass.spec, pass.reviewedSpec)}`;
  return { label, value: col, quality };
}

function fmtKey(key: ColKey, v: number | null): string {
  const f = { gateMult: 'mult', flowRank: 'rank', pruneRank: 'rank', openShortsPct: 'pct', sellSupplyPct: 'pct', ch7: 'signedPct' } as const;
  return fmt(v, (f as Record<string, Parameters<typeof fmt>[1]>)[key] ?? 'pct');
}

export function meetsBuy(s: Subnet): boolean {
  const c = s.cols;
  const ok = (f: Fig, test: (v: number) => boolean) => f.v != null && test(f.v);
  return (
    ok(c.flowRank, (v) => v <= 40) &&
    ok(c.gateMult, (v) => v >= 0.95) &&
    ok(c.sellSupplyPct, (v) => v <= 3.5) &&
    !s.flags.some((f) => RISK_FLAGS.includes(f))
  );
}

function heldStatements(pass: Pass, s: Subnet): Statement[] {
  const out: Statement[] = [];
  const c = s.cols;
  const p = s.prev24h;
  const base = { netuid: s.netuid, name: s.name };

  for (const f of s.flags.filter((f) => RISK_FLAGS.includes(f))) {
    const isNew = p ? !p.flags.includes(f) : false;
    out.push({ ...base, id: `risk-${s.netuid}-${f}`, tier: 'risk',
      headline: `${FLAGS[f].label}${isNew ? ', set in the last 24h' : ''}`, evidence: [] });
  }
  if (c.pruneRank.v != null && c.pruneRank.v <= 10) {
    out.push({ ...base, id: `risk-${s.netuid}-prune`, tier: 'risk',
      headline: `Near the front of the deregistration queue`, evidence: [ev(pass, 'Prune rank', c.pruneRank, 'pruneRank')] });
  }
  if (pass.changes.some((ch) => ch.netuid === s.netuid && ch.kind === 'ownerChanged')) {
    out.push({ ...base, id: `risk-${s.netuid}-owner`, tier: 'risk', headline: 'The owner changed in the last 24h', evidence: [] });
  }
  if (c.gateMult.v != null && c.gateMult.v < 0.9) {
    const was = p?.gateMult;
    out.push({ ...base, id: `exit-${s.netuid}-gate`, tier: 'exit',
      headline: `Gate is cutting emission${was != null && was >= 0.9 ? ' since the last 24h' : ''}`,
      evidence: [ev(pass, 'Gate multiplier', c.gateMult, 'gateMult'), ...(was != null ? [{ label: '24h ago', value: fmt(was, 'mult') }] : [])] });
  }
  if (c.flowRank.v != null && p?.flowRank != null && c.flowRank.v - p.flowRank >= 20) {
    out.push({ ...base, id: `exit-${s.netuid}-flow`, tier: 'exit',
      headline: `Flow rank fell ${Math.round(c.flowRank.v - p.flowRank)} places in 24h`,
      evidence: [ev(pass, 'Flow rank', c.flowRank, 'flowRank'), { label: '24h ago', value: fmt(p.flowRank, 'rank') }] });
  }
  if (c.openShortsPct.v != null && p?.openShortsPct != null && c.openShortsPct.v - p.openShortsPct > 1) {
    out.push({ ...base, id: `exit-${s.netuid}-shorts`, tier: 'exit',
      headline: `Shorts are piling in`,
      evidence: [ev(pass, 'Open shorts', c.openShortsPct, 'openShortsPct'), { label: '24h ago', value: fmt(p.openShortsPct, 'pct') }] });
  }
  return out;
}

function buyStatement(pass: Pass, s: Subnet, tier: 'buy' | 'candidate'): Statement {
  const c = s.cols;
  return {
    id: `${tier}-${s.netuid}`, tier, netuid: s.netuid, name: s.name,
    headline: `Strong flow, gate open, light sell supply`,
    evidence: [ev(pass, 'Flow rank', c.flowRank, 'flowRank'), ev(pass, 'Sell supply', c.sellSupplyPct, 'sellSupplyPct')],
  };
}

function networkStatements(pass: Pass): Statement[] {
  return pass.changes
    .filter((ch) => ch.kind === 'parameterChanged')
    .map((ch, i) => ({
      id: `net-${i}`, tier: 'network' as const, netuid: ch.netuid, name: null,
      headline: ch.detail,
      evidence: ch.old != null || ch.new != null ? [{ label: 'Was', value: ch.old ?? '' }, { label: 'Now', value: ch.new ?? '' }] : [],
    }));
}

export type Attention = {
  statements: Statement[]; // ranked, risk/exit/network/buy (not candidates)
  candidates: Statement[]; // up to 3 unmarked subnets meeting the buy rule
  bySubnet: Map<number, Statement[]>;
};

export function attention(pass: Pass, marks: Marks): Attention {
  const statements: Statement[] = [];
  for (const s of pass.subnets) {
    const m = marks[s.netuid];
    if (m === 'held') statements.push(...heldStatements(pass, s));
    if (m === 'watching' && meetsBuy(s)) statements.push(buyStatement(pass, s, 'buy'));
  }
  statements.push(...networkStatements(pass));
  statements.sort((a, b) => TIER_ORDER.indexOf(a.tier) - TIER_ORDER.indexOf(b.tier));

  const candidates = pass.subnets
    .filter((s) => !marks[s.netuid] && meetsBuy(s))
    .sort((a, b) => (a.cols.flowRank.v ?? 999) - (b.cols.flowRank.v ?? 999))
    .slice(0, 3)
    .map((s) => buyStatement(pass, s, 'candidate'));

  const bySubnet = new Map<number, Statement[]>();
  for (const st of [...statements, ...candidates]) {
    if (st.netuid == null) continue;
    bySubnet.set(st.netuid, [...(bySubnet.get(st.netuid) ?? []), st]);
  }
  return { statements, candidates, bySubnet };
}

// One line for the calm state (Q8).
export function passAge(pass: Pass, now = Date.now()): string {
  const min = Math.max(0, Math.round((now - Date.parse(pass.time)) / 60000));
  return min < 60 ? `${min} min ago` : `${Math.round(min / 60)} h ago`;
}
