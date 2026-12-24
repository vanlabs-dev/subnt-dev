import type { Figure } from './pass.ts'

const WIDTH = 96
const HEIGHT = 30
const DAYS = 30
const RECENT_DAYS = 7

type Props = { label: string; days?: (number | null)[]; now?: Figure }

/** The last 30 days as a line that ends at the figure's own value, with the last 7 in colour. */
export function Spark({ label, days = [], now }: Props) {
  const values = [...days.slice(-DAYS), now?.value ?? null]
  const last = values.length - 1
  // A day with no reading leaves no point, and the line runs on to the next one.
  const points = values.flatMap((value, day) => (value === null ? [] : [{ value, day }]))
  if (points.length < 2) return null

  const known = points.map((point) => point.value)
  const low = Math.min(...known)
  const span = Math.max(...known) - low || 1
  const line = (part: typeof points) =>
    part
      .map(({ value, day }) => {
        const x = 1 + (day / last) * (WIDTH - 2)
        const y = 2 + (1 - (value - low) / span) * (HEIGHT - 4)
        return `${x.toFixed(1)},${y.toFixed(1)}`
      })
      .join(' ')

  const recent = points.filter((point) => point.day >= last - RECENT_DAYS)
  // The last older point is in both lines, so they join.
  const older = points.slice(0, points.length - recent.length + 1)
  const rose = recent.length > 0 && recent[recent.length - 1].value >= recent[0].value
  return (
    <svg className="spark" viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" height={HEIGHT} role="img" aria-label={`${label}, 30 days`}>
      <polyline points={line(older)} fill="none" vectorEffect="non-scaling-stroke" stroke="var(--faint)" />
      <polyline points={line(recent)} fill="none" vectorEffect="non-scaling-stroke" stroke={rose ? 'var(--up)' : 'var(--down)'} />
    </svg>
  )
}
