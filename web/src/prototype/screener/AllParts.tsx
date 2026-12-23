// PROTOTYPE, throwaway (issue #28). All subnets on the screener design: the 26 columns, their groups,
// sorting and the shared name cell. Used by the All subnets page at ?view=all.
import { fmt, type Fmt } from '../columns';
import { RED_LABEL, type MarketRow } from '../market';
import type { Fig, Pass, Subnet } from '../types';
import type { Logos } from './Marks';
import { RiskPips, Spark, StatusMark, Star } from './Parts';

// Data for the two owner columns and the Owner free alpha high flag is out of scope here (issue #26 decided
// them; the pass does not carry them yet). They show blank with a reason, never an invented value.
const NO_DATA: Fig = { v: null, s: 'blank', note: 'Not in this prototype pass yet' };

export type ACol = {
  key: string; label: string; short: string; group: string; help: string;
  fmt: Fmt | 'yes'; signed?: boolean;
  fig: (s: Subnet) => Fig;
};

const c = (s: Subnet, k: keyof Subnet['cols']) => s.cols[k] as Fig;
const col = (key: keyof Subnet['cols'], label: string, short: string, group: string, f: Fmt, help: string): ACol =>
  ({ key, label, short, group, fmt: f, help, signed: f === 'signedPct', fig: (s) => c(s, key) });

// 26 columns in 9 groups (issues #18, #24, #26)
export const ACOLS: ACol[] = [
  col('poolTao', 'Pool TAO', 'Pool', 'Price', 'tao', 'TAO in the pool'),
  col('price', 'Alpha price', 'Price', 'Price', 'price', 'TAO per alpha'),
  col('ch7', '7d change', '7d', 'Price', 'signedPct', 'Price change over 7 days'),
  col('ch30', '30d change', '30d', 'Price', 'signedPct', 'Price change over 30 days'),
  col('vsMed7', '7d against median', 'vs median', 'Price', 'signedPct', '7d change less the median 7d change'),
  col('dd90', '90d drawdown', 'Drawdown 90d', 'Price', 'pct', 'Below the highest daily price of 90 days'),
  col('longPremium', 'Long-held premium', 'Long premium', 'Leverage', 'pct', 'How much of the price buying longs hold up'),
  col('shortDiscount', 'Short-held discount', 'Short discount', 'Leverage', 'pct', 'How much open shorts hold the price down'),
  col('ch7LongsOut', '7d change, longs out', '7d longs out', 'Leverage', 'signedPct', '7d change of the Longs-out price'),
  col('flow7', 'Net flow 7d', 'Flow 7d', 'Flow', 'signedPct', 'Net flow over 7 days, % of pool'),
  col('flow30', 'Net flow 30d', 'Flow 30d', 'Flow', 'signedPct', 'Net flow over 30 days, % of pool'),
  col('flowRank', 'Flow rank', 'Flow rank', 'Flow', 'rank', 'Credited flow against pool size; 1 is best'),
  col('rev30', 'Revenue 30d', 'Revenue 30d', 'Flow', 'tao', 'TAO paid for gamma, 30 days'),
  col('sellSupplyPct', 'Sell supply', 'Sell supply', 'Sell pressure', 'pct', 'Alpha free to sell each day, % of pool'),
  col('chainBuysPct', 'Chain buys', 'Chain buys', 'Sell pressure', 'pct', 'TAO the chain buys each day, % of pool'),
  col('gateMult', 'Gate multiplier', 'Gate', 'Gate', 'mult', 'Share of price weight kept after the gates, 0 to 1'),
  col('pruneRank', 'Prune rank', 'Prune rank', 'Deregistration', 'rank', 'Deregistration queue; 1 goes first'),
  { key: 'immune', label: 'Immune', short: 'Immune', group: 'Deregistration', fmt: 'yes', help: 'Too new to be deregistered',
    fig: (s) => ({ v: s.cols.immune ? 1 : 0, s: 'ok' }) },
  col('liqRatio', 'Liquidation ratio', 'Liq. ratio', 'Deregistration', 'ratio', 'Dissolution payout per alpha against price'),
  col('lockedPct', 'Locked', 'Locked', 'Locks', 'pct', 'Circulating alpha under lock'),
  col('unlock30Pct', '30d unlock', 'Unlock 30d', 'Locks', 'pct', 'Locked alpha freed in 30 days, % of circulating'),
  col('shortCapUsedPct', 'Short cap used', 'Short cap', 'Lending', 'pct', 'Short lending cap taken'),
  col('longCapUsedPct', 'Long cap used', 'Long cap', 'Lending', 'pct', 'Long lending cap taken'),
  col('openShortsPct', 'Open shorts', 'Open shorts', 'Lending', 'pct', 'TAO open shorts took out, % of pool'),
  { key: 'ownerExitDrop', label: 'Owner exit drop', short: 'Exit drop', group: 'Owner', fmt: 'pct',
    help: 'Price fall if the owner sold all its free alpha now', fig: () => NO_DATA },
  { key: 'ownerLockedShare', label: 'Owner locked share', short: 'Locked share', group: 'Owner', fmt: 'pct',
    help: "Locked over the owner's total on its own subnet", fig: () => NO_DATA },
];

export const AGROUPS = [...new Set(ACOLS.map((x) => x.group))].map((g) => ({ group: g, cols: ACOLS.filter((x) => x.group === g) }));
export const ACOL = Object.fromEntries(ACOLS.map((x) => [x.key, x])) as Record<string, ACol>;

export function text(col: ACol, s: Subnet): string {
  const f = col.fig(s);
  if (col.fmt === 'yes') return f.v ? 'Immune' : '';
  return fmt(f.v, col.fmt);
}

export function toneOf(col: ACol, s: Subnet): string {
  const v = col.fig(s).v;
  if (!col.signed || v == null || v === 0) return '';
  return v > 0 ? 'is-up' : 'is-down';
}

// ---------- owner flags: negative, never amber (DESIGN.md › Color, issue #26) ----------
// Owner share high reads the pass's flag (still the old 18% rule there). Owner free alpha high has no data yet.
export const OWNER_FLAGS = [
  { key: 'ownerShareHigh', label: 'Owner share high', short: 'Owner share', rule: 'Owner emission share 30% or more' },
  { key: 'ownerFreeAlphaHigh', label: 'Owner free alpha high', short: 'Owner free alpha', rule: "Over 30% of the owner's alpha free and Owner exit drop 20% or more" },
] as const;
export const ownerFlags = (s: Subnet) => OWNER_FLAGS.filter((f) => (s.flags as string[]).includes(f.key));

// ---------- sorting ----------
export type Sort = { key: string; desc: boolean };
export function sortRows(rows: MarketRow[], sort: Sort): MarketRow[] {
  const val = (r: MarketRow) => (sort.key === 'name' ? null : ACOL[sort.key].fig(r.s).v);
  return [...rows].sort((a, b) => {
    if (sort.key === 'name') return (sort.desc ? -1 : 1) * a.s.name.localeCompare(b.s.name);
    const va = val(a), vb = val(b);
    if (va == null && vb == null) return a.s.netuid - b.s.netuid;
    if (va == null) return 1;
    if (vb == null) return -1;
    return (sort.desc ? vb - va : va - vb) || a.s.netuid - b.s.netuid;
  });
}
// ranks and ratios where low is notable sort up first; everything else largest first
export const firstDesc = (key: string) => !['flowRank', 'pruneRank', 'name'].includes(key);

export function SortGlyph({ on, desc }: { on: boolean; desc: boolean }) {
  return <span className={`as-sort${on ? ' is-on' : ''}`} aria-hidden>{on ? (desc ? '↓' : '↑') : '↕'}</span>;
}

// ---------- cells ----------
export function Value({ col, s, pass }: { col: ACol; s: Subnet; pass: Pass }) {
  const f = col.fig(s);
  return (
    <span className={`as-v ${toneOf(col, s)}`}>
      {f.s === 'ok' ? null : <StatusMark fig={f} pass={pass} label={col.label} />}
      {text(col, s)}
    </span>
  );
}

export function Logo({ s, logos }: { s: Subnet; logos: Logos }) {
  const src = logos.src[s.netuid];
  return <span className="as-logo" aria-hidden>{src ? <img src={src} alt="" loading="lazy" /> : <span>{s.netuid}</span>}</span>;
}

export type Watch = { has: (n: number) => boolean; toggle: (n: number) => void };

// name, SN, red-signal pips and owner flags; the star sits beside it where there is room
export function NameCell({ row, logos, watch, onOpen, star = true }: {
  row: MarketRow; logos: Logos; watch: Watch; onOpen: (n: number, el: HTMLElement) => void; star?: boolean;
}) {
  const s = row.s;
  const flags = ownerFlags(s);
  return (
    <span className="as-name">
      {star && <Star on={watch.has(s.netuid)} onToggle={() => watch.toggle(s.netuid)} name={s.name} />}
      <Logo s={s} logos={logos} />
      <span className="as-name-txt">
        <button type="button" className="as-name-n" onClick={(e) => { e.stopPropagation(); onOpen(s.netuid, e.currentTarget); }}>{s.name}</button>
        <span className="as-name-sub">
          <span>SN{s.netuid}</span>
          {flags.length > 0 && <OwnerTag flags={flags} />}
          {row.reds.length > 0 && (
            <span className="as-reds" title={row.reds.map((k) => RED_LABEL[k]).join(', ')}>
              <RiskPips n={Math.min(3, row.reds.length)} /><span className="as-reds-t">{row.reds.length > 1 ? row.reds.length : RED_LABEL[row.reds[0]]}</span>
            </span>
          )}
        </span>
      </span>
    </span>
  );
}

// Owner flags as one grey tag that fits any width: the flag's short name, or "Owner" with a count when both apply.
// Below 1024 px only "Owner" shows; the full rule is in the title.
export function OwnerTag({ flags }: { flags: ReturnType<typeof ownerFlags> }) {
  const text = flags.length === 1 ? flags[0].short : `Owner ×${flags.length}`;
  return (
    <span className="as-flag" title={flags.map((f) => `${f.label}: ${f.rule}`).join('\n')}>
      <span className="as-flag-l">{text}</span><span className="as-flag-s">{flags.length === 1 ? 'Owner' : `Owner ×${flags.length}`}</span>
    </span>
  );
}

export const spark30 = (s: Subnet) => s.history.daily.slice(-31);
export function Chart30({ s, w, h }: { s: Subnet; w: number; h: number }) {
  return <Spark points={spark30(s)} tail={7} w={w} h={h} />;
}
