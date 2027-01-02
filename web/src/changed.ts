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

/** The listed subnets that `has` keeps, in the order of the pass. */
const rowsOf = ({ changed = [], subnets = [] }: Pass, has: (subnet: Subnet, below_floor: boolean) => boolean): Row[] =>
  changed.flatMap(({ netuid, reasons, below_floor }) => {
    const subnet = subnets.find((one) => one.netuid === netuid)
    return subnet && has(subnet, below_floor) ? [{ subnet, reasons }] : []
  })

/** True when the pass has the net lending of no subnet, as while a block of the day is not read. An older pass JSON has no
 * such figures, and says nothing of them. */
function isLendingBlank({ subnets = [] }: Pass): boolean {
  const net = subnets.flatMap(({ figures }) => [figures?.net_shorts_24h ?? [], figures?.net_longs_24h ?? []].flat())
  return net.length > 0 && net.every(({ value }) => value == null)
}

/** The main list. `count` is – when nothing is listed and that proves nothing. `note` is what the page must say about it. */
export function changedIn(pass: Pass): { rows: Row[]; count: string; note?: string } {
  if (!pass.changed) return { rows: [], count: '–', note: 'This pass cannot be compared with the one from 24 hours ago.' }
  const rows = rowsOf(pass, (_, below_floor) => !below_floor)
  const notes = [
    !pass.compared_with && 'Red signals, Turning points and owner changes cannot be compared yet.',
    isLendingBlank(pass) && 'Lending cannot be compared yet.',
  ].filter(Boolean)
  if (notes.length) return { rows, count: rows.length ? String(rows.length) : '–', note: notes.join(' ') }
  return { rows, count: String(rows.length), note: rows.length ? undefined : 'No subnet met the rules in the last 24 hours.' }
}

/** The subnets of the main list, which the map marks with a logo. */
export const changedSubnets = (pass: Pass): Subnet[] => changedIn(pass).rows.map(({ subnet }) => subnet)

/** The starred subnets that changed, also those below the Pool floor, and the line over them. `starred` is every starred
 * subnet of the pass. With none, there is no group. */
export function starredIn(pass: Pass, starred: Subnet[]): { rows: Row[]; line: string } | undefined {
  if (!starred.length) return undefined
  const rows = rowsOf(pass, (subnet) => starred.includes(subnet))
  return { rows, line: starredLine(pass, rows.length, starred.length) }
}

/** It never says that a subnet did not change when the pass cannot prove it. */
function starredLine(pass: Pass, count: number, of: number): string {
  const isCompared = pass.compared_with && !isLendingBlank(pass)
  const yours = of === 1 ? 'Your starred subnet' : `Your ${of} starred subnets`
  if (!pass.changed) return `${yours} cannot be compared`
  if (!isCompared && !count) return `${yours} cannot be compared yet`
  if (of === 1) return `${yours} ${count ? 'changed' : 'did not change'}`
  return `${count ? `${isCompared || count === of ? '' : 'At least '}${count}` : 'None'} of your ${of} starred subnets changed`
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
