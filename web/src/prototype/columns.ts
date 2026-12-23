// PROTOTYPE, throwaway (issue #15). Column metadata shared by every variant: labels, groups, formats.
import type { ColKey, FlagKey, Fig, Subnet } from './types';

export type Fmt = 'tao' | 'price' | 'pct' | 'signedPct' | 'rank' | 'ratio' | 'mult';
export type Col = {
  key: ColKey; label: string; short: string; group: string; fmt: Fmt;
  // which direction reads as good for the buyer: 'up', 'down' or none
  good?: 'up' | 'down';
  help: string;
};

export const COLUMNS: Col[] = [
  { key: 'poolTao', label: 'Pool TAO', short: 'Pool', group: 'Price', fmt: 'tao', good: 'up', help: 'TAO in the pool' },
  { key: 'price', label: 'Alpha price', short: 'Price', group: 'Price', fmt: 'price', help: 'TAO per alpha' },
  { key: 'ch7', label: '7d change', short: '7d', group: 'Price', fmt: 'signedPct', good: 'up', help: 'Price change over 7 days' },
  { key: 'ch30', label: '30d change', short: '30d', group: 'Price', fmt: 'signedPct', good: 'up', help: 'Price change over 30 days' },
  { key: 'vsMed7', label: '7d against median', short: 'vs med', group: 'Price', fmt: 'signedPct', good: 'up', help: '7d change less the median 7d change' },
  { key: 'dd90', label: '90d drawdown', short: 'DD 90d', group: 'Price', fmt: 'pct', good: 'down', help: 'Below the highest daily price of 90 days' },
  { key: 'flow7', label: 'Net flow 7d', short: 'Flow 7d', group: 'Flow', fmt: 'signedPct', good: 'up', help: 'Net flow over 7 days, % of pool' },
  { key: 'flow30', label: 'Net flow 30d', short: 'Flow 30d', group: 'Flow', fmt: 'signedPct', good: 'up', help: 'Net flow over 30 days, % of pool' },
  { key: 'flowRank', label: 'Flow rank', short: 'F rank', group: 'Flow', fmt: 'rank', good: 'down', help: 'Credited flow against pool size; 1 is best' },
  { key: 'rev30', label: 'Revenue 30d', short: 'Rev 30d', group: 'Flow', fmt: 'tao', good: 'up', help: 'TAO paid for gamma, 30 days' },
  { key: 'sellSupplyPct', label: 'Sell supply', short: 'Sell sup', group: 'Sell pressure', fmt: 'pct', good: 'down', help: 'Alpha free to sell each day, % of pool' },
  { key: 'chainBuysPct', label: 'Chain buys', short: 'Chain buys', group: 'Sell pressure', fmt: 'pct', good: 'up', help: 'TAO the chain buys each day, % of pool' },
  { key: 'gateMult', label: 'Gate multiplier', short: 'Gate', group: 'Gate', fmt: 'mult', good: 'up', help: 'Share of price weight kept after the gates, 0 to 1' },
  { key: 'pruneRank', label: 'Prune rank', short: 'Prune', group: 'Deregistration', fmt: 'rank', good: 'up', help: 'Deregistration queue; 1 goes first' },
  { key: 'liqRatio', label: 'Liquidation ratio', short: 'Liq', group: 'Deregistration', fmt: 'ratio', good: 'up', help: 'Dissolution payout per alpha against price' },
  { key: 'lockedPct', label: 'Locked', short: 'Locked', group: 'Locks', fmt: 'pct', good: 'up', help: 'Circulating alpha under lock' },
  { key: 'unlock30Pct', label: '30d unlock', short: 'Unlock 30d', group: 'Locks', fmt: 'pct', good: 'down', help: 'Locked alpha freed in 30 days, % of circulating' },
  { key: 'shortCapUsedPct', label: 'Short cap used', short: 'Short cap', group: 'Lending', fmt: 'pct', help: 'Short lending cap taken' },
  { key: 'longCapUsedPct', label: 'Long cap used', short: 'Long cap', group: 'Lending', fmt: 'pct', help: 'Long lending cap taken' },
  { key: 'openShortsPct', label: 'Open shorts', short: 'Shorts', group: 'Lending', fmt: 'pct', good: 'down', help: 'TAO open shorts took out, % of pool' },
];

export const GROUPS = [...new Set(COLUMNS.map((c) => c.group))];

export const FLAGS: Record<FlagKey, { label: string; tone: 'risk' | 'info' }> = {
  // issue #26: both owner flags are negative but not red signals, so never amber
  ownerShareHigh: { label: 'Owner share high', tone: 'info' },
  ownerFreeAlphaHigh: { label: 'Owner free alpha high', tone: 'info' },
  gammaDiverted: { label: 'Gamma diverted', tone: 'risk' },
  emissionBurnHigh: { label: 'Emission burn high', tone: 'risk' },
  emissionOff: { label: 'Emission off', tone: 'risk' },
  registrationOff: { label: 'Registration off', tone: 'info' },
  transfersOff: { label: 'Transfers off', tone: 'risk' },
  nullConsensus: { label: 'Null consensus', tone: 'info' },
  newSubnet: { label: 'New subnet', tone: 'info' },
  contested: { label: 'Contested', tone: 'risk' },
};

export function fmt(v: number | null, f: Fmt): string {
  if (v == null || Number.isNaN(v)) return '';
  switch (f) {
    case 'tao': return v >= 1e6 ? `${(v / 1e6).toFixed(2)}M` : v >= 1e4 ? `${(v / 1e3).toFixed(1)}k` : v >= 100 ? v.toFixed(0) : v.toFixed(1);
    case 'price': return v >= 1 ? v.toFixed(3) : v >= 0.01 ? v.toFixed(4) : v.toPrecision(3);
    case 'pct': return `${v.toFixed(Math.abs(v) < 10 ? 2 : 1)}%`;
    case 'signedPct': return `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(Math.abs(v) < 10 ? 1 : 0)}%`;
    case 'rank': return `${Math.round(v)}`;
    case 'ratio': return `${v.toFixed(2)}×`;
    case 'mult': return v.toFixed(2);
  }
}

export const STATUS_TEXT: Record<Fig['s'], string> = {
  blank: 'No value', stale: 'Stale', mismatch: 'Cross-check failed',
  unreviewed: 'Unreviewed', break: 'Window crosses a break', ok: '',
};

export function statusNote(fig: Fig, spec: number, reviewedSpec: number): string {
  if (fig.note) return fig.note;
  if (fig.s === 'unreviewed') return `Source changed at spec ${spec}; reviewed spec ${reviewedSpec}`;
  return STATUS_TEXT[fig.s];
}

export function sortValue(s: Subnet, key: ColKey): number | null {
  return s.cols[key].v;
}
