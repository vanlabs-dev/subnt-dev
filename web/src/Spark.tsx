import type { Figure } from './pass.ts'
import type { Point } from './points.ts'

const WIDTH = 96
const HEIGHT = 30
const DAYS = 30
const RECENT_DAYS = 7

/** The last 30 days as a line that ends at the figure's own value, with the last 7 in colour. */
export function Spark({ label, days = [], now }: { label: string; days?: (number | null)[]; now?: Figure }) {
  const values = [...days.slice(-DAYS), now?.value ?? null]
  // A day with no reading leaves no point, and the line runs on to the next one.
  const points = values.flatMap((value, time) => (value === null ? [] : [{ value, time }]))
  return <Line label={`${label}, 30 days`} points={points} from={0} to={values.length - 1} recentFrom={values.length - 1 - RECENT_DAYS} />
}

/** The price over 24 hours, all in colour. */
export function DaySpark({ points }: { points: Point[] }) {
  const [from, to] = [points[0]?.time, points.at(-1)?.time]
  return <Line label="Price, 24 hours" points={points} from={from} to={to!} recentFrom={from} />
}

/** A line with the part since `recentFrom` in the colour of its move. */
function Line({ label, points, from, to, recentFrom }: { label: string; points: Point[]; from: number; to: number; recentFrom: number }) {
  if (points.length < 2) return null

  const known = points.map((point) => point.value)
  const low = Math.min(...known)
  const span = Math.max(...known) - low || 1
  const line = (part: Point[]) =>
    part
      .map(({ value, time }) => {
        const x = 1 + ((time - from) / (to - from)) * (WIDTH - 2)
        const y = 2 + (1 - (value - low) / span) * (HEIGHT - 4)
        return `${x.toFixed(1)},${y.toFixed(1)}`
      })
      .join(' ')

  const recent = points.filter((point) => point.time >= recentFrom)
  // The last older point is in both lines, so they join.
  const older = points.slice(0, points.length - recent.length + 1)
  const rose = recent.length > 0 && recent[recent.length - 1].value >= recent[0].value
  return (
    <svg className="spark" viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" height={HEIGHT} role="img" aria-label={label}>
      <polyline points={line(older)} fill="none" vectorEffect="non-scaling-stroke" stroke="var(--faint)" />
      <polyline points={line(recent)} fill="none" vectorEffect="non-scaling-stroke" stroke={rose ? 'var(--up)' : 'var(--down)'} />
    </svg>
  )
}
