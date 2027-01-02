import { FigureValue } from './FigureValue.tsx'
import { percent } from './format.ts'
import { standingLeverage } from './market.ts'
import type { Subnet } from './pass.ts'
import './LeverageTags.css'

const WORDS = { longs: 'Held up by longs', shorts: 'Held down by shorts' }

/** A grey tag for Standing leverage, with how far the price would move if it all closed. */
export function LeverageTags({ subnet }: { subnet: Subnet }) {
  const held = standingLeverage(subnet)
  if (!held.length) return null
  return (
    <div className="leverage-tags">
      {held.map(({ by, figure }) => (
        <span key={by} className="leverage-tag">
          {WORDS[by]} <FigureValue figure={figure} format={percent} />
        </span>
      ))}
    </div>
  )
}
