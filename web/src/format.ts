// How values read on the page. A missing value is blank text.
import type { Figure } from './pass.ts'

export type Format = (n?: number) => string

export const whole: Format = (n) => n?.toLocaleString('en-US', { maximumFractionDigits: 0 }) ?? ''

export const price: Format = (n) => n?.toFixed(5) ?? ''

export const dollars: Format = (n) => (n === undefined ? '' : `$${n.toFixed(2)}`)

export const percent: Format = (n) => (n === undefined ? '' : `${n.toFixed(1)}%`)

/** A percentage that is often far below 1. */
export const finePercent: Format = (n) => (n === undefined ? '' : `${n.toFixed(2)}%`)

const either =
  (yes: string, no: string): Format =>
  (n) =>
    n === undefined ? '' : n ? yes : no

export const onOff = either('on', 'off')
export const lockType = either('Perpetual', 'Decays')
export const yesNo = either('Yes', 'No')

export const share: Format = (n) => n?.toFixed(2) ?? ''

/** At most two decimals, and none that the value does not need. */
export const plain: Format = (n) => n?.toLocaleString('en-US', { maximumFractionDigits: 2 }) ?? ''

/** The way a percentage moved, as its text shows it: a move that rounds to zero has no direction. */
export const direction = (n?: number | null) => {
  const rounded = Number((n ?? 0).toFixed(1))
  return rounded === 0 ? undefined : rounded > 0 ? 'up' : 'down'
}

const SIGNS = { up: '+', down: '−' }

export const signed: Format = (n) => {
  const moved = direction(n)
  return (moved ? SIGNS[moved] : '') + percent(n === undefined ? n : Math.abs(n))
}

export const show = (figure: Figure | undefined, format: Format) => format(figure?.value ?? undefined)

const MINUTE = 60_000
const HOUR = 60 * MINUTE

export function ago(ms: number): string {
  if (ms < MINUTE) return 'just now'
  if (ms < HOUR) return `${Math.floor(ms / MINUTE)} min ago`
  if (ms < 48 * HOUR) return `${Math.floor(ms / HOUR)} h ago`
  return `${Math.floor(ms / (24 * HOUR))} d ago`
}

/** `2026-12-23T18:59:24Z` as `2026-12-23`. */
export const utcDay = (time: string) => time.slice(0, 10)

/** `2026-12-23T18:59:24Z` as `2026-12-23 18:59 UTC`. */
export const utcMinute = (time: string) => `${time.slice(0, 16).replace('T', ' ')} UTC`

/** `2026-12-23T18:59:24Z` as `18:59 UTC`. */
export const utcHour = (time: string) => `${time.slice(11, 16)} UTC`

/** The mark of each status. An ok figure has one only when it comes with a reason: it is an estimate. */
export const GLYPHS: Record<string, string> = { ok: '≈', blank: '?', stale: '◷', mismatch: '≠', unreviewed: '!', break: '¦' }

/** What a status mark says: the status word, and why when it is known. */
export function statusNote(status: string, reason?: string) {
  if (status === 'ok') return reason ?? ''
  const word = status[0].toUpperCase() + status.slice(1)
  return reason ? `${word}: ${reason}` : word
}
