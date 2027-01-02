// Where each subnet sits on the Market map.
import { percent } from './format.ts'
import { nameOf, type Figure, type FigureName, type Subnet } from './pass.ts'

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

/** Standing leverage: it holds this percentage of the price or more. One of the few thresholds the page has itself. */
const STANDING_LEVERAGE = 5

/** What holds a subnet's price up or down by enough to show, and the figure that says by how much. */
export const standingLeverage = ({ figures }: Subnet): { by: 'longs' | 'shorts'; figure: Figure }[] =>
  [
    { by: 'longs' as const, figure: figures?.long_held_premium ?? {} },
    { by: 'shorts' as const, figure: figures?.short_held_discount ?? {} },
  ].filter(({ figure }) => (figure.value ?? 0) >= STANDING_LEVERAGE)

type Spot = { across: number; up: number }

/** What leverage holds of a price, in percent. `to` is where the subnet would sit without it, if the axis can show that. */
export type Held = { by: 'longs' | 'shorts'; share: number; status?: string; to?: Spot }

export const heldText = ({ by, share, status }: Held) =>
  `${by === 'longs' ? 'Longs hold the price up' : 'Shorts hold the price down'} ${percent(share)}${status && status !== 'ok' ? ` ${status}` : ''}`

function heldBy(subnet: Subnet, axis: UpAxis, { across, up }: Spot): Held[] {
  const { figures } = subnet
  // With the longs out already, the line runs back to where the price shows the subnet.
  const other = AXES[axis === 'price' ? 'longsout' : 'price']
  const [otherAcross, otherUp] = [figures?.[other.across]?.value, figures?.[other.up]?.value]
  const longsTo = otherAcross != null && otherUp != null ? { across: otherAcross, up: otherUp } : undefined
  // Today's price goes up by the discount, and the price at the window's start stays.
  const freed = (change: number, share: number) => ((1 + change / 100) * (1 + share / 100) - 1) * 100
  return standingLeverage(subnet).map(({ by, figure: { value, status } }) => {
    const share = value!
    const to = by === 'longs' ? longsTo : { across: freed(across, share), up: freed(up, share) }
    // Net flow is not a price, so it has no other place.
    return { by, share, status, to: axis === 'flow' ? undefined : to }
  })
}

/** The subnets that have both changes. The others are left off the map, not placed on a guess. */
export function place(subnets: Subnet[], axis: UpAxis): Placed[] {
  return subnets.flatMap((subnet) => {
    const { netuid, figures } = subnet
    const across = figures?.[AXES[axis].across]?.value
    const up = figures?.[AXES[axis].up]?.value
    if (netuid === undefined || across == null || up == null) return []
    return [{ netuid, name: nameOf(subnet), across, up, pool: figures?.pool_tao?.value ?? 0, held: heldBy(subnet, axis, { across, up }), subnet }]
  })
}

export const quadrantOf = ({ across, up }: { across: number; up: number }): Quadrant =>
  up >= 0 ? (across >= 0 ? 'Strong' : 'Turning up') : across >= 0 ? 'Turning down' : 'Weak'
