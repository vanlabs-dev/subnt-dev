// The pass JSON as the app sees it. The schema is collector/src/collector/pass.schema.json.
// Every field is optional: the live JSON can be older or newer than this build, and a missing
// field renders blank.

export type Figure = {
  value?: number | null
  status?: string
  reason?: string
}

/** One value for each time in `Pass.times`. null where the collector has no reading. */
export type Series = { pool_tao?: (number | null)[]; alpha_price?: (number | null)[] }

export type FigureName = keyof NonNullable<Subnet['figures']>

export type Subnet = {
  netuid?: number
  registered_at?: number
  registered_time?: string | null
  name?: string | null
  figures?: {
    pool_tao?: Figure
    alpha_price?: Figure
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
    short_cap_used?: Figure
    long_cap_used?: Figure
    short_rate?: Figure
    top_long_holder?: Figure
    // Not in the schema yet (#54). The map offers its axis when a pass holds it.
    net_flow_7d?: Figure
  }
  series?: { hourly?: Series; daily?: Series }
}

export type Pass = {
  version?: number
  pass?: { block?: number; time?: string; spec?: number; commit?: string }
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
  }
  times?: { hourly?: string[]; daily?: string[] }
  subnets?: Subnet[]
}

const DATA_URL = import.meta.env.VITE_DATA_URL ?? '/pass.json'

export async function loadPass(): Promise<Pass> {
  const response = await fetch(DATA_URL)
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return response.json()
}
