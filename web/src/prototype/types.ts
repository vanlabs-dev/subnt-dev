// PROTOTYPE, throwaway (issue #15). Shape of web/public/prototype-pass.json.
export type Status = 'blank' | 'stale' | 'mismatch' | 'unreviewed' | 'break' | 'ok';
export type Fig = { v: number | null; s: Status; note?: string; injected?: true };

export type FlagKey =
  | 'ownerShareHigh' | 'ownerFreeAlphaHigh' | 'gammaDiverted' | 'emissionBurnHigh' | 'emissionOff'
  | 'registrationOff' | 'transfersOff' | 'nullConsensus' | 'newSubnet' | 'contested';

export type Cols = {
  poolTao: Fig; price: Fig; ch7: Fig; ch30: Fig; vsMed7: Fig; dd90: Fig;
  flow7: Fig; flow30: Fig; flowRank: Fig; rev30: Fig;
  sellSupplyPct: Fig; chainBuysPct: Fig; gateMult: Fig;
  pruneRank: Fig; immune: boolean; liqRatio: Fig;
  lockedPct: Fig; unlock30Pct: Fig;
  shortCapUsedPct: Fig; longCapUsedPct: Fig; openShortsPct: Fig;
  // issue #22/#24: from the leverage research's unwind run (scripts/prototype_add_longs_out.py)
  longPremium: Fig; shortDiscount: Fig; ch7LongsOut: Fig; ch30LongsOut: Fig;
};

export type Point = { t: string; price: number; poolTao: number };

export type Subnet = {
  netuid: number; name: string; symbol: string | null; registeredAt: number; ageDays: number;
  cols: Cols;
  flags: FlagKey[];
  depth: { buyTao: number; sellTao: number };
  shares: { owner: number; validator: number; miner: number; burn: number; recycle: number; gamma: number; minerBurned: number };
  history: { daily: Point[]; hourly: Point[] };
  // values at the pass about 24h earlier, for 24h signals
  prev24h?: {
    flowRank: number | null; gateMult: number | null; openShortsPct: number | null;
    pruneRank: number | null; price: number | null; flags: FlagKey[];
  };
};

export type Change = {
  netuid: number | null;
  kind: 'flagSet' | 'flagCleared' | 'ownerShareRose' | 'ownerChanged' | 'registered' | 'renamed' | 'parameterChanged';
  detail: string; old?: string; new?: string;
};

export type Pass = {
  block: number; time: string; spec: number; reviewedSpec: number;
  strip: {
    subnetCount: number; subnetLimit: number;
    flowGateOn: boolean; priceGateOn: boolean;
    median7dPct: Fig; taoUsd: Fig;
    shortCapBps: number; longCapBps: number;
    shortingOn: boolean; plainLongsOn: boolean; buyLongsOn: boolean;
    unreviewedCount: number;
  };
  subnets: Subnet[];
  changes: Change[];
  injected: string[];
};

export type ColKey = Exclude<keyof Cols, 'immune'>;
