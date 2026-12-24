// Where each subnet sits on the Market map.
import type { Subnet } from './pass.ts'

type FigureName = keyof NonNullable<Subnet['figures']>
export type UpAxis = 'price' | 'longsout' | 'flow'

type Axis = { label: string; short: string; across: FigureName; up: FigureName }

/** The up axes the viewer can pick. The keys are the values of `?up=`. */
export const AXES: Record<UpAxis, Axis> = {
  price: { label: '7d price', short: '7d', across: 'change_30d', up: 'change_7d' },
  longsout: {
    label: '7d longs out',
    short: '7d longs out',
    across: 'change_30d_longs_out',
    up: 'change_7d_longs_out',
  },
  flow: { label: 'Net flow 7d', short: 'Net flow 7d', across: 'change_30d', up: 'net_flow_7d' },
}

export type Quadrant = 'Turning up' | 'Strong' | 'Turning down' | 'Weak'

export type Placed = { netuid: number; name: string; across: number; up: number; pool: number; subnet: Subnet }

/** The subnets that have both changes. The others are left off the map, not placed on a guess. */
export function place(subnets: Subnet[], axis: UpAxis): Placed[] {
  return subnets.flatMap((subnet) => {
    const { netuid, name, figures } = subnet
    const across = figures?.[AXES[axis].across]?.value
    const up = figures?.[AXES[axis].up]?.value
    if (netuid === undefined || across == null || up == null) return []
    return [{ netuid, name: name || `SN${netuid}`, across, up, pool: figures?.pool_tao?.value ?? 0, subnet }]
  })
}

export const quadrantOf = ({ across, up }: { across: number; up: number }): Quadrant =>
  up >= 0 ? (across >= 0 ? 'Strong' : 'Turning up') : across >= 0 ? 'Turning down' : 'Weak'
