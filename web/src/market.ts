// Where each subnet sits on the Market map.
import { percent } from './format.ts'
import type { FigureName, Subnet } from './pass.ts'

export type UpAxis = 'price' | 'longsout' | 'flow'

type Axis = { label: string; short: string; title: string; across: FigureName; up: FigureName }

/** The up axes the viewer can pick. The keys are the values of `?up=`. */
export const AXES: Record<UpAxis, Axis> = {
  price: { label: '7d price', short: '7d', title: '30d price change', across: 'change_30d', up: 'change_7d' },
  longsout: {
    label: '7d longs out',
    short: '7d longs out',
    title: '30d longs out',
    across: 'change_30d_longs_out',
    up: 'change_7d_longs_out',
  },
  flow: { label: 'Net flow 7d', short: 'Net flow 7d', title: '30d price change', across: 'change_30d', up: 'net_flow_7d' },
}

export type Quadrant = 'Turning up' | 'Strong' | 'Turning down' | 'Weak'

export type Placed = { netuid: number; name: string; across: number; up: number; pool: number; held: Held[]; subnet: Subnet }

/** A percentage of the price that leverage must hold before the map draws a line for it. */
const HELD = 5

type Spot = { across: number; up: number }
export type Held = Spot & { by: 'longs' | 'shorts'; share: number }

export const heldText = ({ by, share }: Held) =>
  `${by === 'longs' ? 'Longs hold the price up' : 'Shorts hold the price down'} ${percent(share)}`

/** What leverage holds the price of a subnet, and where the subnet would sit on the axis without it. */
export function heldSpots({ figures }: Subnet, axis: UpAxis, { across, up }: Spot): Held[] {
  // Net flow is not a price, so it has no other spot.
  if (axis === 'flow') return []
  const held: Held[] = []
  const premium = figures?.long_held_premium?.value ?? 0
  // With the longs out already, the line runs back to where the price shows the subnet.
  const other = AXES[axis === 'price' ? 'longsout' : 'price']
  const [otherAcross, otherUp] = [figures?.[other.across]?.value, figures?.[other.up]?.value]
  if (premium >= HELD && otherAcross != null && otherUp != null) {
    held.push({ by: 'longs', share: premium, across: otherAcross, up: otherUp })
  }
  const discount = figures?.short_held_discount?.value ?? 0
  if (discount >= HELD) {
    // Today's price goes up by the discount, and the price at the window's start stays.
    const freed = (change: number) => ((1 + change / 100) * (1 + discount / 100) - 1) * 100
    held.push({ by: 'shorts', share: discount, across: freed(across), up: freed(up) })
  }
  return held
}

/** The subnets that have both changes. The others are left off the map, not placed on a guess. */
export function place(subnets: Subnet[], axis: UpAxis): Placed[] {
  return subnets.flatMap((subnet) => {
    const { netuid, name, figures } = subnet
    const across = figures?.[AXES[axis].across]?.value
    const up = figures?.[AXES[axis].up]?.value
    if (netuid === undefined || across == null || up == null) return []
    return [{ netuid, name: name || `SN${netuid}`, across, up, pool: figures?.pool_tao?.value ?? 0, held: heldSpots(subnet, axis, { across, up }), subnet }]
  })
}

export const quadrantOf = ({ across, up }: { across: number; up: number }): Quadrant =>
  up >= 0 ? (across >= 0 ? 'Strong' : 'Turning up') : across >= 0 ? 'Turning down' : 'Weak'
