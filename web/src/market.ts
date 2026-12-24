// Where each subnet sits on the Market map.
import { percent } from './format.ts'
import type { FigureName, Subnet } from './pass.ts'

export type UpAxis = 'price' | 'longsout' | 'flow'

type Axis = { label: string; short: { across: string; up: string }; title: string; across: FigureName; up: FigureName }

/** The up axes the viewer can pick. The keys are the values of `?up=`. */
export const AXES: Record<UpAxis, Axis> = {
  price: { label: '7d price', short: { across: '30d', up: '7d' }, title: '30d price change', across: 'change_30d', up: 'change_7d' },
  longsout: {
    label: '7d longs out',
    short: { across: '30d longs out', up: '7d longs out' },
    title: '30d longs out',
    across: 'change_30d_longs_out',
    up: 'change_7d_longs_out',
  },
  flow: { label: 'Net flow 7d', short: { across: '30d', up: 'Net flow 7d' }, title: '30d price change', across: 'change_30d', up: 'net_flow_7d' },
}

export type Quadrant = 'Turning up' | 'Strong' | 'Turning down' | 'Weak'

export type Placed = { netuid: number; name: string; across: number; up: number; pool: number; held: Held[]; subnet: Subnet }

/** A percentage of the price that leverage must hold before the map draws a line for it. The Red signal
 * "Held up by longs" starts at the same premium, in signals.py. */
const HELD = 5

type Spot = { across: number; up: number }

/** What leverage holds of a price, in percent. `to` is where the subnet would sit without it, if the axis can show that. */
export type Held = { by: 'longs' | 'shorts'; share: number; status?: string; to?: Spot }

export const heldText = ({ by, share, status }: Held) =>
  `${by === 'longs' ? 'Longs hold the price up' : 'Shorts hold the price down'} ${percent(share)}${status && status !== 'ok' ? ` ${status}` : ''}`

function heldBy({ figures }: Subnet, axis: UpAxis, { across, up }: Spot): Held[] {
  const premium = figures?.long_held_premium?.value ?? 0
  const discount = figures?.short_held_discount?.value ?? 0
  // With the longs out already, the line runs back to where the price shows the subnet.
  const other = AXES[axis === 'price' ? 'longsout' : 'price']
  const [otherAcross, otherUp] = [figures?.[other.across]?.value, figures?.[other.up]?.value]
  const longsTo = otherAcross != null && otherUp != null ? { across: otherAcross, up: otherUp } : undefined
  // Today's price goes up by the discount, and the price at the window's start stays.
  const freed = (change: number) => ((1 + change / 100) * (1 + discount / 100) - 1) * 100
  const held: Held[] = [
    { by: 'longs', share: premium, status: figures?.long_held_premium?.status, to: longsTo },
    { by: 'shorts', share: discount, status: figures?.short_held_discount?.status, to: { across: freed(across), up: freed(up) } },
  ]
  // Net flow is not a price, so it has no other place.
  return held.filter(({ share }) => share >= HELD).map((one) => (axis === 'flow' ? { ...one, to: undefined } : one))
}

/** The subnets that have both changes. The others are left off the map, not placed on a guess. */
export function place(subnets: Subnet[], axis: UpAxis): Placed[] {
  return subnets.flatMap((subnet) => {
    const { netuid, name, figures } = subnet
    const across = figures?.[AXES[axis].across]?.value
    const up = figures?.[AXES[axis].up]?.value
    if (netuid === undefined || across == null || up == null) return []
    return [{ netuid, name: name || `SN${netuid}`, across, up, pool: figures?.pool_tao?.value ?? 0, held: heldBy(subnet, axis, { across, up }), subnet }]
  })
}

export const quadrantOf = ({ across, up }: { across: number; up: number }): Quadrant =>
  up >= 0 ? (across >= 0 ? 'Strong' : 'Turning up') : across >= 0 ? 'Turning down' : 'Weak'
