// The pass JSON as the app sees it. The schema is collector/src/collector/pass.schema.json.
// Every field is optional: the live JSON can be older or newer than this build, and a missing
// field renders blank.

export type Figure = {
  value?: number | null
  status?: string
  reason?: string
}

export type Subnet = {
  netuid?: number
  registered_at?: number
  name?: string | null
  figures?: { pool_tao?: Figure; alpha_price?: Figure }
}

export type Pass = {
  version?: number
  pass?: { block?: number; time?: string; spec?: number; commit?: string }
  subnets?: Subnet[]
}

const DATA_URL = import.meta.env.VITE_DATA_URL ?? '/pass.json'

export async function loadPass(): Promise<Pass> {
  const response = await fetch(DATA_URL)
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return response.json()
}
