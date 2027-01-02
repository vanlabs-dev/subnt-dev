import { useState, type PointerEvent, type ReactNode } from 'react'
import { dayScale, type DayLine } from './changed.ts'
import { direction, signed, whole } from './format.ts'
import type { Subnet } from './pass.ts'
import { nearest } from './points.ts'
import './DayChart.css'

/** The shared 24h chart: the change of every subnet in `lines` on one scale, with `front` in colour before the others.
 * It takes the width and the height that its place gives it. `children` lie over the plot, placed by `dayScale`. */
export function DayChart({ lines, front, end, children }: { lines: DayLine[]; front: Subnet; end: number; children?: ReactNode }) {
  const [at, setAt] = useState<number>()
  const drawn = lines.filter(({ parts }) => parts.length > 0)
  if (!drawn.length) return null

  const { from, x, y, ticks } = dayScale(drawn, end)
  // One point alone still needs a line, which its round ends make a dot.
  const path = ({ parts }: DayLine) =>
    parts.map((part) => `M${(part.length > 1 ? part : [part[0], part[0]]).map(({ time, value }) => `${x(time).toFixed(2)},${y(value).toFixed(2)}`).join('L')}`).join('')
  const way = direction(front.figures?.change_24h?.value) ?? ''
  const points = drawn.find(({ subnet }) => subnet === front)?.parts.flat() ?? []
  const pointed = at === undefined || !points.length ? undefined : nearest(points, at)
  const dot = pointed ?? points.at(-1)
  const others = drawn.length - (points.length ? 1 : 0)
  const point = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    setAt(from + ((event.clientX - box.left) / box.width) * (end - from))
  }
  return (
    <div className="day-chart">
      <div className="day-plot" onPointerMove={point} onPointerDown={point} onPointerLeave={() => setAt(undefined)}>
        {ticks.map((tick) => (
          <span key={tick} className={tick ? 'tick' : 'tick zero'} style={{ top: `${y(tick)}%` }} aria-hidden="true">
            <span>{`${tick > 0 ? '+' : tick ? '−' : ''}${whole(Math.abs(tick))}%`}</span>
          </span>
        ))}
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          role="img"
          aria-label={`Price change over 24 hours, ${front.name || `SN${front.netuid}`}${others ? ` in front of ${others} other ${others === 1 ? 'subnet' : 'subnets'}` : ''}`}
        >
          {drawn.filter(({ subnet }) => subnet !== front).map((line) => <path key={line.subnet.netuid} d={path(line)} />)}
          {drawn.filter(({ subnet }) => subnet === front).map((line) => <path key="front" className={`front ${way}`.trim()} d={path(line)} />)}
        </svg>
        {pointed && <span className="cross" style={{ left: `${x(pointed.time)}%` }} />}
        {dot && <span className={`dot ${way}`} style={{ left: `${x(dot.time)}%`, top: `${y(dot.value)}%` }} />}
        {children}
      </div>
      <p className="day-ends">
        <span>24h ago</span>
        {pointed && (
          <span className="then">
            {new Date(pointed.time).toISOString().slice(11, 16)} UTC <b>{signed(pointed.value)}</b>
          </span>
        )}
        <span>now</span>
      </p>
    </div>
  )
}
