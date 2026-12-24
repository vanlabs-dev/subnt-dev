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
    // Not in the schema yet (#52, #54). The map offers their axes when a pass holds them.
    change_7d_longs_out?: Figure
    change_30d_longs_out?: Figure
    net_flow_7d?: Figure
  }
  series?: { hourly?: Series; daily?: Series }
}

export type Pass = {
  version?: number
  pass?: { block?: number; time?: string; spec?: number; commit?: string }
  network?: { tao_usd?: Figure; subnet_limit?: Figure; median_change_7d?: Figure }
  times?: { hourly?: string[]; daily?: string[] }
  subnets?: Subnet[]
}

const DATA_URL = import.meta.env.VITE_DATA_URL ?? '/pass.json'

export async function loadPass(): Promise<Pass> {
  const response = await fetch(DATA_URL)
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return response.json()
}
