import { useRef } from 'react'
import { AxisChoice } from './AxisChoice.tsx'
import { Changed } from './Changed.tsx'
import { useDelayed } from './delay.ts'
import { LARGEST } from './mapLayout.ts'
import { MarketMap } from './MarketMap.tsx'
import type { Held } from './market.ts'
import { Menu } from './Menu.tsx'
import { NetworkHead } from './NetworkHead.tsx'
import type { Pass, Subnet } from './pass.ts'
import { ShareMap } from './Share.tsx'
import { useUpAxis } from './useUpAxis.ts'
import './Screener.css'

/** The map waits for the mouse to rest on an item, and longer to return, so that it does not jump about. In ms. */
const REST = { on: 110, off: 320 }

const NONE: Subnet[] = []

/** The front page: the Market map across the window, and one panel over its left side. Up to 1024 px wide, the panel is
 * below the map. */
export function Screener({ pass, now }: { pass: Pass; now: number }) {
  const { subnets = NONE } = pass
  const { axis, has, pick, placed } = useUpAxis(subnets)
  const unplaced = subnets.length - placed.length

  const [pointed, setPointed] = useDelayed<number>()
  const over = useRef<number>(undefined)
  const onPoint = (netuid?: number) => {
    over.current = netuid
    setPointed(netuid, REST.on)
  }
  // An item also ends when it leaves the list. Only the one under the mouse counts.
  const onLeave = (netuid?: number) => {
    if (over.current !== netuid) return
    over.current = undefined
    setPointed(undefined, REST.off)
  }

  const drawn = (by: Held['by']) => placed.some(({ held }) => held.some((one) => one.by === by && one.to))

  return (
    <main className="screener">
      {/* First, so that the keyboard reaches search before the marks. */}
      <aside className="panel" aria-label="Changed">
        <NetworkHead pass={pass} now={now} />
        <Changed
          pass={pass}
          axis={axis}
          onPoint={onPoint}
          onLeave={onLeave}
          action={<ShareMap placed={placed} axis={axis} time={pass.pass?.time} />}
        />
      </aside>
      <div className="market">
        <MarketMap placed={placed} axis={axis} pointed={pointed} />
        <div className="picker">
          <AxisChoice axis={axis} has={has} onPick={pick} />
        </div>
        <div className="key">
          <Menu label="Key">
            <ul>
              <li>Size is Pool TAO for the {LARGEST} largest pools</li>
              <li>An arrow means a change past the edge</li>
              {drawn('longs') && (
                <li>
                  <HeldKey by="longs" />
                  {axis === 'price' ? 'Without its longs' : 'With its longs'}
                </li>
              )}
              {drawn('shorts') && (
                <li>
                  <HeldKey by="shorts" />
                  Without its shorts
                </li>
              )}
              {unplaced > 0 && (
                <li>
                  {unplaced} {unplaced === 1 ? 'subnet' : 'subnets'} without both changes not placed
                </li>
              )}
            </ul>
          </Menu>
        </div>
      </div>
    </main>
  )
}

/** The line of the map, as its key shows it. */
const HeldKey = ({ by }: { by: Held['by'] }) => (
  <svg className={by} width="22" height="8" viewBox="0 0 22 8" aria-hidden="true">
    <line y1="4" x2="15" y2="4" />
    <circle cx="18" cy="4" r="3" />
  </svg>
)
