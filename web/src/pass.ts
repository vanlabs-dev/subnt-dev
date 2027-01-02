// The pass JSON as the app sees it. The schema is collector/src/collector/pass.schema.json.
// Every field is optional: the live JSON can be older or newer than this build, and a missing
// field renders blank.

export type Figure = {
  value?: number | null
  status?: string
  reason?: string
}

/** One value for each time in `Pass.times`. null where the collector has no reading. */
export type Series = Partial<Record<'pool_tao' | 'alpha_price' | 'owner_alpha', (number | null)[]>>

export type FigureName = keyof NonNullable<Subnet['figures']>

export type Subnet = {
  netuid?: number
  registered_at?: number
  registered_time?: string | null
  name?: string | null
  logo?: string | null
  figures?: {
    pool_tao?: Figure
    alpha_price?: Figure
    change_24h?: Figure
    usual_move?: Figure
    change_7d?: Figure
    change_30d?: Figure
    against_median_7d?: Figure
    drawdown_90d?: Figure
    change_7d_longs_out?: Figure
    change_30d_longs_out?: Figure
    long_held_premium?: Figure
    short_held_discount?: Figure
    leverage_out?: Figure
    open_shorts?: Figure
    net_shorts_24h?: Figure
    net_longs_24h?: Figure
    short_cap_used?: Figure
    long_cap_used?: Figure
    short_rate?: Figure
    top_long_holder?: Figure
    net_flow_7d?: Figure
    net_flow_30d?: Figure
    flow_rank?: Figure
    revenue_30d?: Figure
    gate_multiplier?: Figure
    sell_supply?: Figure
    chain_buys?: Figure
    buy_depth?: Figure
    sell_depth?: Figure
    prune_rank?: Figure
    immune?: Figure
    liquidation_ratio?: Figure
    locked?: Figure
    unlock_30d?: Figure
    owner_exit_drop?: Figure
    owner_locked_share?: Figure
    owner_alpha?: Figure
    owner_free?: Figure
    owner_locked?: Figure
    owner_lock_perpetual?: Figure
    owner_auto_lock?: Figure
    owner_unlock_7d?: Figure
    owner_unlock_30d?: Figure
    owner_holds_long?: Figure
  }
  /** 1 when the flag applies. */
  flags?: Partial<Record<FlagName, Figure>>
  turning_points?: Signal[]
  red_signals?: Signal[]
  changes?: Change[]
  series?: { hourly?: Series; daily?: Series }
}

/** The name, or the netuid when there is none. */
export const nameOf = ({ name, netuid }: Subnet) => name || `SN${netuid}`

/** A netuid can go to another subnet. */
export const keyOf = ({ netuid, registered_at }: Subnet) => `${netuid}-${registered_at}`

/** An entry of the Change log. */
export type Change = { label: string; detail: string | null; red: boolean }

/** A chain setting that changed, in words. */
export type ParameterChange = { label: string; old: string; new: string; time: string }

/** A Turning point or a Red signal that fired. `detail` holds the figures behind it, and a flag has none.
 * `since` is when it started: null when no live pass saw it off. */
export type Signal = { name: string; label: string; rule: string; detail: string | null; since?: string | null }

export type ReasonKind = 'owner' | 'red_signal' | 'price' | 'lending' | 'turning_point' | 'registration' | 'red_cleared'

/** Why a subnet is in Changed, in words. `since` is when it started, or ended for `red_cleared`, where that is known.
 * `red` is true for a Red signal that is on, which an owner change can be too. */
export type Reason = { kind: ReasonKind; label: string; detail: string | null; since: string | null; red?: boolean }

/** An entry of Changed. One that is `below_floor` is not in the list, and shows only to a viewer who starred it. */
export type ChangedSubnet = { netuid: number; group: number; reasons: Reason[]; multiple: number | null; below_floor: boolean }

/** How the collector makes Changed, in words. */
export type ChangedRules = { reasons: { kind: ReasonKind; rule: string }[]; floor: string; hold: string; network: string; order: string }

/** An entry of Network news. `event` is set for a Network event only. */
export type News = {
  kind: 'upgrade' | 'parameter_change' | 'network_event'
  label: string
  detail: string | null
  time: string
  event: { signal: string; change: 'set' | 'cleared'; count: number; same_pass: string[] } | null
}

export type FlagName =
  | 'owner_share_high'
  | 'owner_free_alpha_high'
  | 'gamma_diverted'
  | 'emission_burn_high'
  | 'emission_off'
  | 'registration_off'
  | 'transfers_off'
  | 'null_consensus'
  | 'new_subnet'
  | 'contested'

export type Pass = {
  version?: number
  pass?: {
    block?: number
    time?: string
    spec?: number
    commit?: string
    reviewed_spec?: number
    /** How many figures an upgrade past the Reviewed spec put in doubt. */
    unreviewed?: number
    /** The time of the last Cross-check with TaoStats. null before the first. */
    cross_checked?: string | null
  }
  network?: {
    tao_usd?: Figure
    subnet_limit?: Figure
    median_change_7d?: Figure
    short_cap?: Figure
    shorts_on?: Figure
    short_term?: Figure
    long_cap?: Figure
    buying_longs_on?: Figure
    long_term?: Figure
    long_rate?: Figure
    price_gate_on?: Figure
    flow_gate_on?: Figure
  }
  times?: { hourly?: string[]; daily?: string[] }
  /** The time of the pass that the Change log compares with. null when there is none. */
  changes_since?: string | null
  last_parameter_change?: ParameterChange | null
  /** The time of the live pass that signals and owner changes are compared with. null when there is none. */
  compared_with?: string | null
  /** Newest first. */
  network_news?: News[]
  /** In the order to show them. */
  changed?: ChangedSubnet[]
  changed_rules?: ChangedRules
  subnets?: Subnet[]
}

const DATA_URL = import.meta.env.VITE_DATA_URL ?? '/pass.json'

/** The logo's path starts at the folder of the pass JSON. */
export const logoUrl = ({ logo }: Subnet) => (logo ? new URL(logo, new URL(DATA_URL, location.href)).href : undefined)

export async function loadPass(): Promise<Pass> {
  const response = await fetch(DATA_URL)
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return response.json()
}

/** Whether the live Spec is reviewed, in words. */
export function reviewOf({ pass = {} }: Pass) {
  const { spec, reviewed_spec, unreviewed } = pass
  if (spec === undefined || reviewed_spec === undefined) return undefined
  return spec <= reviewed_spec ? 'reviewed' : unreviewed ? `${unreviewed} unreviewed` : 'not reviewed'
}
