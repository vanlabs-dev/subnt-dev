// How values read on the page. A missing value is blank text.
import type { Figure } from './pass.ts'

type Format = (n?: number) => string

export const whole: Format = (n) => n?.toLocaleString('en-US', { maximumFractionDigits: 0 }) ?? ''

export const price: Format = (n) => n?.toFixed(5) ?? ''

export const dollars: Format = (n) => (n === undefined ? '' : `$${n.toFixed(2)}`)

export const percent: Format = (n) => (n === undefined ? '' : `${n.toFixed(1)}%`)

export const signed: Format = (n) => {
  const text = percent(n === undefined ? n : Math.abs(n))
  // The sign follows the rounded figure, so a move that rounds to zero has none.
  if (!n || text === '0.0%') return text
  return (n > 0 ? '+' : '−') + text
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

/** `2026-12-23T18:59:24Z` as `2026-12-23 18:59 UTC`. */
export const utcMinute = (time: string) => `${time.slice(0, 16).replace('T', ' ')} UTC`
