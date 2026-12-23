// PROTOTYPE, throwaway (issue #15). Variant A helpers: URL state, figure cells, flag icons.
import type { ColKey, Fig, FlagKey, Subnet } from '../types';
import type { Col } from '../columns';
import { COLUMNS, GROUPS, FLAGS, fmt, statusNote, STATUS_TEXT } from '../columns';

export const slug = (g: string) => g.toLowerCase().replace(/\s+/g, '-');
const GROUP_BY_SLUG: Record<string, string> = Object.fromEntries(GROUPS.map((g) => [slug(g), g]));
export const COL = Object.fromEntries(COLUMNS.map((c) => [c.key, c])) as Record<ColKey, Col>;
export const COLS_BY_GROUP = GROUPS.map((g) => ({ group: g, cols: COLUMNS.filter((c) => c.group === g) }));

// The figure a closed group keeps: the one that most often settles a buy, hold or exit.
export const SUMMARY: Record<string, ColKey> = {
  Price: 'ch7', Flow: 'flowRank', 'Sell pressure': 'sellSupplyPct', Gate: 'gateMult',
  Deregistration: 'pruneRank', Locks: 'unlock30Pct', Lending: 'openShortsPct',
};

export const FLAG_KEYS = Object.keys(FLAGS) as FlagKey[];
export const MARKED: Fig['s'][] = ['stale', 'mismatch', 'unreviewed', 'break'];

export type SortKey = ColKey | 'netuid' | 'name';
export type Range = { min?: number; max?: number };
export type UState = {
  sort: SortKey; desc: boolean; q: string;
  flags: Partial<Record<FlagKey, 'in' | 'out'>>;
  rng: Partial<Record<ColKey, Range>>;
  open: string[]; pg: string;
  sl: boolean; mk: boolean; ur: boolean; chg: boolean; sn: number | null;
};

export const DEFAULT_OPEN = ['Price', 'Flow'];
const OWN_KEYS = ['sort', 'q', 'fl', 'f', 'g', 'pg', 'sl', 'mk', 'ur', 'chg', 'sn'];

const num = (s: string | undefined) => (s == null || s.trim() === '' || Number.isNaN(Number(s)) ? undefined : Number(s));

export function parse(search: string): UState {
  const p = new URLSearchParams(search);
  const rawSort = p.get('sort') ?? 'netuid';
  const desc = rawSort.startsWith('-');
  const sk = rawSort.replace(/^-/, '');
  const sort: SortKey = sk === 'netuid' || sk === 'name' || sk in COL ? (sk as SortKey) : 'netuid';
  const flags: UState['flags'] = {};
  for (const t of (p.get('fl') ?? '').split(',').filter(Boolean)) {
    const k = t.slice(1) as FlagKey;
    if (k in FLAGS) flags[k] = t[0] === '-' ? 'out' : 'in';
  }
  const rng: UState['rng'] = {};
  for (const t of (p.get('f') ?? '').split(',').filter(Boolean)) {
    const [k, a, b] = t.split(':');
    if (k in COL) {
      const r = { min: num(a), max: num(b) };
      if (r.min != null || r.max != null) rng[k as ColKey] = r;
    }
  }
  const g = p.get('g');
  const open = g == null ? DEFAULT_OPEN : g.split(',').map((s) => GROUP_BY_SLUG[s]).filter(Boolean);
  const sn = num(p.get('sn') ?? undefined);
  return {
    sort, desc, q: p.get('q') ?? '', flags, rng, open,
    pg: GROUP_BY_SLUG[p.get('pg') ?? ''] ?? 'Price',
    sl: p.get('sl') === '1', mk: p.get('mk') === '1', ur: p.get('ur') === '1', chg: p.get('chg') === '1',
    sn: sn ?? null,
  };
}

export function toQuery(s: UState, base: string): string {
  const p = new URLSearchParams(base);
  for (const k of OWN_KEYS) p.delete(k);
  if (!p.get('variant')) p.set('variant', 'A');
  if (!(s.sort === 'netuid' && !s.desc)) p.set('sort', (s.desc ? '-' : '') + s.sort);
  if (s.q) p.set('q', s.q);
  const fl = Object.entries(s.flags).map(([k, v]) => (v === 'out' ? '-' : '+') + k);
  if (fl.length) p.set('fl', fl.join(','));
  const f = Object.entries(s.rng)
    .filter(([, r]) => r && (r.min != null || r.max != null))
    .map(([k, r]) => `${k}:${r!.min ?? ''}:${r!.max ?? ''}`);
  if (f.length) p.set('f', f.join(','));
  const same = s.open.length === DEFAULT_OPEN.length && DEFAULT_OPEN.every((g) => s.open.includes(g));
  if (!same) p.set('g', GROUPS.filter((g) => s.open.includes(g)).map(slug).join(','));
  if (s.pg !== 'Price') p.set('pg', slug(s.pg));
  if (s.sl) p.set('sl', '1');
  if (s.mk) p.set('mk', '1');
  if (s.ur) p.set('ur', '1');
  if (s.chg) p.set('chg', '1');
  if (s.sn != null) p.set('sn', String(s.sn));
  return p.toString().replace(/%2C/g, ',').replace(/%3A/g, ':');
}

// Presets are plain named URLs over the same state.
export const PRESETS: { name: string; hint: string; q: string }[] = [
  { name: 'Inflow leaders', hint: 'Flow rank 30 or better, beating the median', q: 'sort=flowRank&f=flowRank::30,vsMed7:0:&fl=-transfersOff,-emissionOff' },
  { name: 'Gate squeezed', hint: 'Gate multiplier under 0.9', q: 'sort=gateMult&f=gateMult::0.9&g=price,gate' },
  { name: 'Prune queue', hint: 'Prune rank 1 to 12', q: 'sort=pruneRank&f=pruneRank::12&g=price,deregistration' },
  { name: 'Heavy shorts', hint: 'Open shorts 2% of pool or more', q: 'sort=-openShortsPct&f=openShortsPct:2:&g=price,lending' },
  { name: 'Marked figures', hint: 'Any stale, mismatched, unreviewed or break figure', q: 'mk=1&g=price,flow,sell-pressure,gate,deregistration,locks,lending' },
];

export function noteFor(fig: Fig, spec: number, reviewedSpec: number): string {
  const word = STATUS_TEXT[fig.s];
  const note = statusNote(fig, spec, reviewedSpec);
  if (!word) return '';
  return note === word ? word : `${word}: ${note}`;
}

export const toneOf = (c: Col, v: number | null) =>
  c.fmt === 'signedPct' && v != null && v !== 0 ? (v > 0 ? 'va-up' : 'va-dn') : '';

export function Mark({ s }: { s: Fig['s'] }) {
  if (s === 'mismatch') return <svg className="va-mark va-mark-mis" viewBox="0 0 8 8" aria-hidden><path d="M1 0h7v7z" /></svg>;
  if (s === 'unreviewed') return <svg className="va-mark va-mark-unr" viewBox="0 0 8 8" aria-hidden><circle cx="4" cy="4" r="2.6" /></svg>;
  if (s === 'break') return <svg className="va-mark va-mark-brk" viewBox="0 0 8 8" aria-hidden><path d="M2.2 7.4 4.4.6M4.6 7.4 6.8.6" /></svg>;
  return null;
}

type FigProps = { fig: Fig; col: Col; spec: number; rs: number; immune?: boolean; big?: boolean };

// One figure with its one status mark. The status word and reason live in hidden text for screen readers
// and in data-note for the shared tooltip (hover, focus or tap).
export function FigView({ fig, col, spec, rs, immune }: FigProps) {
  if (col.key === 'pruneRank' && immune) {
    return (
      <span className="va-fig va-immune" data-note="Immune: young enough that it cannot be deregistered, so it has no Prune rank">
        Immune<span className="va-sr">, no Prune rank</span>
      </span>
    );
  }
  const note = noteFor(fig, spec, rs);
  const text = fmt(fig.v, col.fmt);
  return (
    <span className={`va-fig va-s-${fig.s} ${toneOf(col, fig.v)}`} data-note={note || undefined}>
      {fig.s === 'blank' || !text ? <span className="va-blank" aria-hidden>–</span> : text}
      <Mark s={fig.s} />
      {note && <span className="va-sr">, {note}</span>}
    </span>
  );
}

export function sortVal(s: Subnet, k: SortKey): number | string | null {
  if (k === 'netuid') return s.netuid;
  if (k === 'name') return s.name.toLowerCase();
  return s.cols[k].v;
}

// Best-first direction for a first click on a header.
export const firstDesc = (k: SortKey) => k !== 'netuid' && k !== 'name' && COL[k].good !== 'down';

const P: Record<FlagKey, string> = {
  ownerShareHigh: 'M2 9.5h8M2.5 8 2 3.5l2.5 2L6 2.5l1.5 3 2.5-2L9.5 8z',
  ownerFreeAlphaHigh: 'M2 9.5h8M2.5 8 2 3.5l2.5 2L6 2.5l1.5 3 2.5-2L9.5 8z',
  gammaDiverted: 'M2 6h6M6 3.5 8.5 6 6 8.5M9.8 2v8',
  emissionBurnHigh: 'M6 1.5c.4 2 2.8 3 2.8 5.4A2.8 2.8 0 0 1 3.2 7c0-1.2.6-2 1.4-2.6.1 1 .6 1.5 1.1 1.6C5.4 4.6 5.6 3 6 1.5z',
  emissionOff: 'M6 1.8v3.6M3.6 3.4a3.6 3.6 0 1 0 4.8 0',
  registrationOff: 'M3 5.5V4a3 3 0 0 1 6 0v1.5M2.5 5.5h7v4.5h-7z',
  transfersOff: 'M2 4h7l-1.8-1.8M10 8H3l1.8 1.8M2 10.5 10 1.5',
  nullConsensus: 'M6 2.2a3.8 3.8 0 1 0 0 7.6 3.8 3.8 0 1 0 0-7.6M2.6 9.4l6.8-6.8',
  newSubnet: 'M6 1.5 7 5l3.5 1L7 7l-1 3.5L5 7 1.5 6 5 5z',
  contested: 'M2 2l8 8M10 2 2 10M2 4.5V2h2.5M10 4.5V2H7.5',
};

export function FlagIcon({ k, size = 12 }: { k: FlagKey; size?: number }) {
  return (
    <svg className={`va-ficon va-ficon-${FLAGS[k].tone}`} width={size} height={size} viewBox="0 0 12 12" aria-hidden>
      <path d={P[k]} />
    </svg>
  );
}

export const fmtInt = (n: number) => n.toLocaleString('en-US');

export function ago(iso: string, now = Date.now()): string {
  const m = Math.max(0, Math.round((now - Date.parse(iso)) / 60000));
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h}h ago`;
  return new Date(iso).toISOString().slice(0, 10);
}
