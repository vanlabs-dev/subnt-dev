// PROTOTYPE, throwaway (issue #15). Variant C data layer: lane presets, URL codec, filters.
import type { ColKey, FlagKey, Pass, Subnet } from '../types';
import { COLUMNS, FLAGS, fmt } from '../columns';

export type LaneId = 'buy' | 'exit' | 'avoid';
export type Crit =
  | { id: string; kind: 'col'; key: ColKey; op: 'le' | 'ge'; v: number; on: boolean }
  | { id: string; kind: 'risk'; on: boolean }
  | { id: string; kind: 'noRisk'; on: boolean }
  | { id: string; kind: 'contested'; on: boolean };
// need: 0 means "all of", n means "at least n of"
export type Lane = { id: LaneId; name: string; letter: string; blurb: string; need: number; crits: Crit[] };

export const RISK_FLAGS = (Object.keys(FLAGS) as FlagKey[]).filter((k) => FLAGS[k].tone === 'risk');

export const DEFAULT_LANES: Lane[] = [
  {
    id: 'buy', name: 'Buy', letter: 'b', need: 0,
    blurb: 'Strong flow, full gate weight, light sell supply, clean flags. Anything in Avoid is left out.',
    crits: [
      { id: 'b1', kind: 'col', key: 'flowRank', op: 'le', v: 40, on: true },
      { id: 'b2', kind: 'col', key: 'gateMult', op: 'ge', v: 0.95, on: true },
      { id: 'b3', kind: 'col', key: 'sellSupplyPct', op: 'le', v: 3.5, on: true },
      { id: 'b4', kind: 'noRisk', on: true },
      { id: 'b5', kind: 'col', key: 'flow7', op: 'ge', v: 0, on: false },
    ],
  },
  {
    id: 'exit', name: 'Exit', letter: 'e', need: 2,
    blurb: 'Weak flow rank, heavy sell supply, gate weight cut, shorts building. Levels at this Pass, not trends.',
    crits: [
      { id: 'e1', kind: 'col', key: 'flowRank', op: 'ge', v: 100, on: true },
      { id: 'e2', kind: 'col', key: 'sellSupplyPct', op: 'ge', v: 4.5, on: true },
      { id: 'e3', kind: 'col', key: 'gateMult', op: 'le', v: 0.9, on: true },
      { id: 'e4', kind: 'col', key: 'openShortsPct', op: 'ge', v: 1, on: true },
      { id: 'e5', kind: 'col', key: 'ch7', op: 'le', v: -10, on: true },
    ],
  },
  {
    id: 'avoid', name: 'Avoid', letter: 'a', need: 1,
    blurb: 'Near the front of the prune queue, risk flags, contested, or a weak payout on dissolution.',
    crits: [
      { id: 'a1', kind: 'col', key: 'pruneRank', op: 'le', v: 15, on: true },
      { id: 'a2', kind: 'risk', on: true },
      { id: 'a3', kind: 'contested', on: true },
      { id: 'a4', kind: 'col', key: 'liqRatio', op: 'le', v: 0.7, on: true },
    ],
  },
];

export const colOf = (k: ColKey) => COLUMNS.find((c) => c.key === k)!;

function unit(k: ColKey) {
  const f = colOf(k).fmt;
  return f === 'pct' || f === 'signedPct' ? '%' : f === 'ratio' ? '×' : '';
}

export function critText(c: Crit): string {
  if (c.kind === 'risk') return 'Risk flag (not Contested)';
  if (c.kind === 'noRisk') return 'No risk flag';
  if (c.kind === 'contested') return 'Contested';
  return `${colOf(c.key).label} ${c.op === 'le' ? '≤' : '≥'} ${c.v}${unit(c.key)}`;
}

export function critUnit(c: Crit) { return c.kind === 'col' ? unit(c.key) : ''; }

const PHRASE: Partial<Record<ColKey, (v: string) => string>> = {
  flowRank: (v) => `Flow rank ${v}`,
  gateMult: (v) => `gate ${v}`,
  sellSupplyPct: (v) => `sell supply ${v}/day`,
  openShortsPct: (v) => `shorts ${v} of pool`,
  ch7: (v) => `${v} in 7d`,
  pruneRank: (v) => `Prune rank ${v}`,
  liqRatio: (v) => `liquidation ratio ${v}`,
  flow7: (v) => `net flow ${v} 7d`,
};

export type Verdict = { ok: boolean; hits: string[]; unknown: string[]; matched: number; total: number };

function evalCrit(s: Subnet, c: Crit): boolean | null {
  const risk = s.flags.filter((f) => FLAGS[f].tone === 'risk');
  if (c.kind === 'noRisk') return risk.length === 0;
  if (c.kind === 'risk') return risk.some((f) => f !== 'contested');
  if (c.kind === 'contested') return s.flags.includes('contested');
  if (c.key === 'pruneRank' && s.cols.immune) return false;
  const v = s.cols[c.key].v;
  if (v == null) return null;
  return c.op === 'le' ? v <= c.v : v >= c.v;
}

function hitText(s: Subnet, c: Crit): string {
  if (c.kind === 'noRisk') return 'no risk flag';
  if (c.kind === 'contested') return 'Contested';
  if (c.kind === 'risk') return s.flags.filter((f) => FLAGS[f].tone === 'risk' && f !== 'contested').map((f) => FLAGS[f].label).join(', ');
  const p = PHRASE[c.key] ?? ((v: string) => `${colOf(c.key).label} ${v}`);
  return p(fmt(s.cols[c.key].v, colOf(c.key).fmt));
}

// A blank figure never qualifies a subnet and never disqualifies it.
export function judge(s: Subnet, lane: Lane): Verdict {
  const on = lane.crits.filter((c) => c.on);
  const hits: string[] = []; const unknown: string[] = [];
  let failed = 0; let matched = 0;
  for (const c of on) {
    const r = evalCrit(s, c);
    if (r === null) unknown.push(`${c.kind === 'col' ? colOf(c.key).label : critText(c)}: no value`);
    else if (r) { if (c.kind !== 'noRisk') hits.push(hitText(s, c)); matched++; }
    else failed++;
  }
  const ok = on.length > 0 && (lane.need === 0 ? failed === 0 && matched > 0 : matched >= lane.need);
  return { ok, hits, unknown, matched, total: on.length };
}

export type LaneResult = { lane: Lane; rows: { s: Subnet; v: Verdict }[] };

const rankKey = (s: Subnet, k: ColKey, missing: number) => s.cols[k].v ?? missing;

export function runLanes(subnets: Subnet[], lanes: Lane[]): Record<LaneId, LaneResult> {
  const [buy, exit, avoid] = lanes;
  const avoidRows = subnets.map((s) => ({ s, v: judge(s, avoid) })).filter((r) => r.v.ok);
  const avoidSet = new Set(avoidRows.map((r) => r.s.netuid));
  const buyRows = subnets.filter((s) => !avoidSet.has(s.netuid)).map((s) => ({ s, v: judge(s, buy) })).filter((r) => r.v.ok);
  const exitRows = subnets.map((s) => ({ s, v: judge(s, exit) })).filter((r) => r.v.ok);
  buyRows.sort((a, b) => rankKey(a.s, 'flowRank', 1e9) - rankKey(b.s, 'flowRank', 1e9));
  exitRows.sort((a, b) => b.v.matched - a.v.matched || rankKey(b.s, 'flowRank', -1) - rankKey(a.s, 'flowRank', -1));
  avoidRows.sort((a, b) => b.v.matched - a.v.matched || (a.s.cols.immune ? 1e9 : rankKey(a.s, 'pruneRank', 1e9)) - (b.s.cols.immune ? 1e9 : rankKey(b.s, 'pruneRank', 1e9)));
  return { buy: { lane: buy, rows: buyRows }, exit: { lane: exit, rows: exitRows }, avoid: { lane: avoid, rows: avoidRows } };
}

export const LANE_TIEBREAK: Record<LaneId, string> = {
  buy: 'Ranked by Flow rank, best first.',
  exit: 'Ranked by criteria met, then worst Flow rank.',
  avoid: 'Ranked by criteria met, then Prune rank, front of queue first.',
};

// ---------- URL state ----------
export type SortKey = ColKey | 'netuid' | 'name';
export type Tab = 'overview' | 'figures' | 'changes';
export type UrlState = {
  sort: SortKey; dir: 'asc' | 'desc'; q: string;
  rng: Partial<Record<ColKey, [number | null, number | null]>>;
  fi: FlagKey[]; fx: FlagKey[];
  lane: LaneId | null; mk: boolean; star: boolean;
  r: string; sn: number | null; tab: Tab; cl: boolean;
};

const COLKEYS = new Set<string>(COLUMNS.map((c) => c.key));
const FLAGKEYS = new Set<string>(Object.keys(FLAGS));
const num = (x: string) => (x === '' ? null : Number.isFinite(Number(x)) ? Number(x) : null);

export function parseUrl(search: string): UrlState {
  const p = new URLSearchParams(search);
  const sortRaw = p.get('sort') ?? 'netuid';
  const rng: UrlState['rng'] = {};
  for (const part of (p.get('f') ?? '').split(',').filter(Boolean)) {
    const [k, r = ''] = part.split(':');
    const [lo = '', hi = ''] = r.split('..');
    if (COLKEYS.has(k)) rng[k as ColKey] = [num(lo), num(hi)];
  }
  const flags = (name: string) => (p.get(name) ?? '').split(',').filter((f) => FLAGKEYS.has(f)) as FlagKey[];
  const lane = p.get('lane');
  const tab = p.get('tab');
  const sn = p.get('sn');
  return {
    sort: sortRaw === 'netuid' || sortRaw === 'name' || COLKEYS.has(sortRaw) ? (sortRaw as SortKey) : 'netuid',
    dir: p.get('dir') === 'desc' ? 'desc' : 'asc',
    q: p.get('q') ?? '', rng, fi: flags('fi'), fx: flags('fx'),
    lane: lane === 'buy' || lane === 'exit' || lane === 'avoid' ? lane : null,
    mk: p.get('mk') === '1', star: p.get('star') === '1',
    r: p.get('r') ?? '',
    sn: sn != null && sn !== '' && Number.isFinite(Number(sn)) ? Number(sn) : null,
    tab: tab === 'figures' || tab === 'changes' ? tab : 'overview',
    cl: p.get('cl') === '1',
  };
}

export function toSearch(st: UrlState, base: string): string {
  const p = new URLSearchParams(base);
  for (const k of ['sort', 'dir', 'q', 'f', 'fi', 'fx', 'lane', 'mk', 'star', 'r', 'sn', 'tab', 'cl']) p.delete(k);
  if (st.sort !== 'netuid') p.set('sort', st.sort);
  if (st.dir !== 'asc') p.set('dir', st.dir);
  if (st.q) p.set('q', st.q);
  const f = Object.entries(st.rng)
    .filter(([, r]) => r && (r[0] != null || r[1] != null))
    .map(([k, r]) => `${k}:${r![0] ?? ''}..${r![1] ?? ''}`);
  if (f.length) p.set('f', f.join(','));
  if (st.fi.length) p.set('fi', st.fi.join(','));
  if (st.fx.length) p.set('fx', st.fx.join(','));
  if (st.lane) p.set('lane', st.lane);
  if (st.mk) p.set('mk', '1');
  if (st.star) p.set('star', '1');
  if (st.r) p.set('r', st.r);
  if (st.sn != null) { p.set('sn', String(st.sn)); if (st.tab !== 'overview') p.set('tab', st.tab); }
  if (st.cl) p.set('cl', '1');
  const s = p.toString().replace(/%2C/g, ',').replace(/%3A/g, ':');
  return s ? `?${s}` : '';
}

// Rule tweaks are a diff against the defaults: r=b1:30,b5:on,e3:off,ek:3
export function applyRules(r: string): Lane[] {
  const map = new Map(r.split(',').filter(Boolean).map((x) => x.split(':') as [string, string]));
  return DEFAULT_LANES.map((l) => ({
    ...l,
    need: map.has(`${l.letter}k`) && l.need > 0 ? Math.max(1, Number(map.get(`${l.letter}k`)) || l.need) : l.need,
    crits: l.crits.map((c) => {
      const o = map.get(c.id);
      if (o == null) return c;
      if (o === 'off') return { ...c, on: false };
      if (o === 'on') return { ...c, on: true };
      return c.kind === 'col' && Number.isFinite(Number(o)) ? { ...c, v: Number(o), on: true } : c;
    }),
  }));
}

export function rulesToString(lanes: Lane[]): string {
  const out: string[] = [];
  lanes.forEach((l, i) => {
    const d = DEFAULT_LANES[i];
    if (l.need !== d.need) out.push(`${l.letter}k:${l.need}`);
    l.crits.forEach((c, j) => {
      const dc = d.crits[j];
      if (c.kind === 'col' && dc.kind === 'col' && c.v !== dc.v) out.push(`${c.id}:${c.on ? c.v : 'off'}`);
      else if (c.on !== dc.on) out.push(`${c.id}:${c.on ? 'on' : 'off'}`);
    });
  });
  return out.join(',');
}

export const FILTER_COLS: ColKey[] = ['poolTao', 'ch7', 'flowRank', 'gateMult', 'sellSupplyPct', 'pruneRank', 'liqRatio', 'openShortsPct'];

export const MARKED = new Set(['stale', 'mismatch', 'unreviewed', 'break']);
export const isMarked = (s: Subnet) => COLUMNS.some((c) => MARKED.has(s.cols[c.key].s));

export function ago(iso: string): string {
  const ms = Date.now() - new Date(iso).getTime();
  const m = Math.round(ms / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h}h ago`;
  const d = Math.round(h / 24);
  if (d <= 7) return `${d}d ago`;
  return new Date(iso).toISOString().slice(0, 10);
}

export const changesFor = (pass: Pass, netuid: number) => pass.changes.filter((c) => c.netuid === netuid);
