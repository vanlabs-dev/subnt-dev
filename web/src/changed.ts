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

/** The alpha price over the 24 hours before the pass. An hour with no reading leaves no point. */
export function dayLine({ pass, times }: Pass, { series, figures }: Subnet): Point[] {
  const end = Date.parse(pass?.time ?? '')
  // The pass of 24 hours ago stands for the hour nearest to it.
  const from = end - 24.5 * HOUR_MS
  const points = (times?.hourly ?? []).map((time, i) => ({ time: Date.parse(time), value: series?.hourly?.alpha_price?.[i] }))
  return [...points.filter(({ time }) => time >= from && time < end), { time: end, value: figures?.alpha_price?.value }].filter(
    (point): point is Point => point.value != null,
  )
}
