// The bars of the breadth card.
import { direction } from './format.ts'
import { AXES, type UpAxis } from './market.ts'
import type { Subnet } from './pass.ts'

/** How many subnets a bar stands for. */
const EACH = 4
type Way = 'up' | 'down' | 'flat'
type Move = { netuid: number; up: number }
export type Bar = { way: Way; moves: Move[] }

/** Every subnet that has the picked up figure, in bars from the best move to the worst. A move that reads 0.0% is neither up
 * nor down, and has its own bars between the two. */
export function barsOf(subnets: Subnet[], axis: UpAxis): Bar[] {
  const moves = subnets
    .flatMap(({ netuid, figures }) => {
      const up = figures?.[AXES[axis].up]?.value
      return netuid === undefined || up == null ? [] : [{ netuid, up }]
    })
    .sort((a, b) => b.up - a.up)
  return (['up', 'flat', 'down'] as const).flatMap((way) => {
    const side = moves.filter(({ up }) => (direction(up) ?? 'flat') === way)
    // Cut from the outer end, so that the bar with fewer than four is beside the split.
    const short = way === 'down' ? side.length % EACH : 0
    const bars = short ? [{ way, moves: side.slice(0, short) }] : []
    for (let i = short; i < side.length; i += EACH) bars.push({ way, moves: side.slice(i, i + EACH) })
    return bars
  })
}
