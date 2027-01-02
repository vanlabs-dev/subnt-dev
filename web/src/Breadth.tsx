import type { Bar } from './breadth.ts'
import { signed } from './format.ts'
import { AXES, type UpAxis } from './market.ts'
import './Breadth.css'

/** The length of a bar, in px. */
const LENGTH = { least: 6, most: 62 }

const countOf = (bars: Bar[]) => bars.reduce((sum, { moves }) => sum + moves.length, 0)
const sizeOf = ({ moves }: Bar) => moves.reduce((sum, { up }) => sum + Math.abs(up), 0) / moves.length

function rangeOf({ moves }: Bar) {
  const [high, low] = [signed(moves[0].up), signed(moves[moves.length - 1].up)]
  return high === low ? high : `${high} to ${low}`
}

type Props = { bars: Bar[]; axis: UpAxis; lit?: Bar; isPointed: boolean; onPoint: (bar?: Bar) => void }

/** The true split of risers and fallers, whatever the map shows. The height of a bar is its number of subnets, and its length
 * is how far they moved. */
export function Breadth({ bars, axis, lit, isPointed, onPoint }: Props) {
  if (bars.length === 0) return null
  const sides = (['up', 'flat', 'down'] as const).map((way) => bars.filter((bar) => bar.way === way))
  const [up, flat, down] = sides.map(countOf)
  // A few extreme moves would leave every other bar short.
  const sizes = bars.map(sizeOf).sort((a, b) => a - b)
  const far = sizes[Math.floor(0.9 * (sizes.length - 1))] || 1
  const lengthOf = (bar: Bar) => LENGTH.least + Math.min(1, Math.sqrt(sizeOf(bar) / far)) * (LENGTH.most - LENGTH.least)
  return (
    <div className="breadth" role="img" aria-label={`${AXES[axis].label}: ${up} subnets up, ${down} down${flat ? `, ${flat} unchanged` : ''}`}>
      <p>{up} up</p>
      <div className="bars" onPointerLeave={() => onPoint(undefined)}>
        {sides.filter((side) => side.length > 0).map((side) => (
          <Side key={side[0].way} bars={side} lengthOf={lengthOf} lit={lit} isPointed={isPointed} onPoint={onPoint} />
        ))}
      </div>
      <p>{down} down</p>
    </div>
  )
}

/** The bars of one colour, drawn one unit high for each subnet and stretched to the side's share of the card. */
function Side({ bars, lengthOf, lit, isPointed, onPoint }: Omit<Props, 'axis'> & { lengthOf: (bar: Bar) => number }) {
  const count = countOf(bars)
  const placed = bars.map((bar, i) => ({ bar, y: countOf(bars.slice(0, i)) }))
  const named = isPointed && placed.find(({ bar }) => bar === lit)
  return (
    <div className="side" style={{ flexGrow: count }}>
      <svg viewBox={`0 0 ${LENGTH.most} ${count}`} preserveAspectRatio="none">
        {placed.map(({ bar, y }) => {
          const length = lengthOf(bar)
          return (
            <g key={bar.moves[0].netuid} className={`bar ${bar.way}${bar === lit ? ' lit' : ''}`} onPointerEnter={() => onPoint(bar)}>
              <rect x={LENGTH.most - length} y={y} width={length} height={bar.moves.length} />
              <rect className="hit" y={y} width={LENGTH.most} height={bar.moves.length} />
            </g>
          )
        })}
      </svg>
      {named && (
        <span className="range" style={{ top: `${((named.y + named.bar.moves.length / 2) / count) * 100}%` }}>
          {rangeOf(named.bar)}
        </span>
      )}
    </div>
  )
}
