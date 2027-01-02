// Changed, as every width shows it: the rows, the count and the words. The collector makes the list and its order.
import type { Pass, Reason, ReasonKind, Subnet } from './pass.ts'
import type { Point } from './points.ts'

/** How many rows show before "N more". */
export const FIRST_ROWS = 6

export const KINDS: Record<ReasonKind, string> = {
  owner: 'Owner',
  red_signal: 'Red signal',
  price: 'Price',
  lending: 'Lending',
  turning_point: 'Turning point',
  registration: 'Registration',
  red_cleared: 'Red signal cleared',
}

export type Row = { subnet: Subnet; reasons: Reason[] }

/** The main list. `count` is – when nothing is listed and that proves nothing. `note` is what the page must say about it. */
export function changedIn({ changed, compared_with, subnets = [] }: Pass): { rows: Row[]; count: string; note?: string } {
  if (!changed) return { rows: [], count: '–', note: 'This pass cannot be compared with the one from 24 hours ago.' }
  const rows = changed.flatMap(({ netuid, reasons, below_floor }) => {
    const subnet = below_floor ? undefined : subnets.find((one) => one.netuid === netuid)
    return subnet ? [{ subnet, reasons }] : []
  })
  if (!compared_with) {
    const note = 'Red signals, Turning points and owner changes cannot be compared yet.'
    return { rows, count: rows.length ? String(rows.length) : '–', note }
  }
  return { rows, count: String(rows.length), note: rows.length ? undefined : 'No subnet met the rules in the last 24 hours.' }
}

const HOUR_MS = 60 * 60_000

/** Each hour of the 24 before the pass, and the pass itself, with the alpha price if there is a reading. */
function dayHours({ pass, times }: Pass, { series, figures }: Subnet): { time: number; value?: number | null }[] {
  const end = Date.parse(pass?.time ?? '')
  // The pass of 24 hours ago stands for the hour nearest to it.
  const from = end - 24.5 * HOUR_MS
  const hours = (times?.hourly ?? []).map((time, i) => ({ time: Date.parse(time), value: series?.hourly?.alpha_price?.[i] }))
  return [...hours.filter(({ time }) => time >= from && time < end), { time: end, value: figures?.alpha_price?.value }]
}

const isKnown = (hour: { time: number; value?: number | null }): hour is Point => hour.value != null

/** The alpha price over the 24 hours before the pass. An hour with no reading leaves no point. */
export const dayLine = (pass: Pass, subnet: Subnet): Point[] => dayHours(pass, subnet).filter(isKnown)

/** A subnet's line on the shared chart: its change in percent since 24 hours ago. A missing hour ends one part, and the
 * next reading starts another. */
export type DayLine = { subnet: Subnet; parts: Point[][] }

export function dayChange(pass: Pass, subnet: Subnet): DayLine {
  const { alpha_price, change_24h } = subnet.figures ?? {}
  // So that the line ends at the 24h move. A subnet with no price 24 hours ago starts from its first one.
  const before = (alpha_price?.value ?? NaN) / (1 + (change_24h?.value ?? NaN) / 100) || dayLine(pass, subnet)[0]?.value
  const parts: Point[][] = [[]]
  for (const hour of before ? dayHours(pass, subnet) : []) {
    if (isKnown(hour)) parts.at(-1)!.push({ time: hour.time, value: (hour.value / before - 1) * 100 })
    else parts.push([])
  }
  return { subnet, parts: parts.filter((part) => part.length > 0) }
}

/** The one scale of the shared chart, for the lines on it. `x` and `y` are in percent of its box, so that it fits any size. */
export function dayScale(lines: DayLine[], end: number) {
  const values = lines.flatMap(({ parts }) => parts.flat().map(({ value }) => value))
  // A calm day must not look wild.
  const [low, high] = [Math.min(-5, ...values), Math.max(5, ...values)]
  const size = 10 ** Math.floor(Math.log10((high - low) / 4))
  const step = [1, 2, 5, 10].map((one) => one * size).find((one) => (high - low) / one <= 4)!
  const first = Math.ceil(low / step)
  const from = end - 24 * HOUR_MS
  return {
    from,
    x: (time: number) => Math.max(0, (time - from) / (end - from)) * 100,
    y: (value: number) => ((high - value) / (high - low)) * 100,
    ticks: Array.from({ length: Math.floor(high / step) - first + 1 }, (_, i) => (first + i) * step),
  }
}
