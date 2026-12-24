import type { PointerEvent } from 'react'
import type { Format } from './format.ts'
import { nearest, type Point } from './points.ts'
import './LineChart.css'

type Props = {
  label: string
  points: Point[]
  /** The period the chart covers. A young subnet's line starts later than this. */
  from: number
  to: number
  height: number
  format: Format
  /** The time the viewer points at. Charts of one period share it. */
  at?: number
  onPoint: (time?: number) => void
}

const PAD = 6

/** A line over time, scaled to its own highest and lowest value. */
export function LineChart({ label, points, from, to, height, format, at, onPoint }: Props) {
  if (points.length < 2) return <p className="no-chart">{label}: no history yet.</p>
  const values = points.map(({ value }) => value)
  const [low, high] = [Math.min(...values), Math.max(...values)]
  // In percent of the box, so that the chart fits any width.
  const x = (time: number) => ((time - from) / (to - from)) * 100
  const y = (value: number) => PAD + (1 - (value - low) / (high - low || 1)) * (height - 2 * PAD)
  const [first, last] = [values[0], values[values.length - 1]]
  const shown = at === undefined ? undefined : nearest(points, at)
  const point = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    onPoint(from + ((event.clientX - box.left) / box.width) * (to - from))
  }
  return (
    <div className="chart">
      <div
        className={last >= first ? 'plot up' : 'plot down'}
        style={{ height }}
        onPointerMove={point}
        onPointerDown={point}
        onPointerLeave={() => onPoint(undefined)}
      >
        <svg
          viewBox={`0 0 100 ${height}`}
          preserveAspectRatio="none"
          role="img"
          aria-label={`${label}, from ${format(first)} to ${format(last)}`}
        >
          <polyline points={points.map(({ time, value }) => `${x(time).toFixed(2)},${y(value).toFixed(1)}`).join(' ')} />
        </svg>
        {shown && <span className="cross" style={{ left: `${x(shown.time)}%` }} />}
        {shown && <span className="dot" style={{ left: `${x(shown.time)}%`, top: y(shown.value) }} />}
      </div>
      <p className="range" aria-hidden="true">
        <span>{format(high)}</span>
        <span>{format(low)}</span>
      </p>
    </div>
  )
}
