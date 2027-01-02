import { useMemo, useRef } from 'react'
import { AxisChoice } from './AxisChoice.tsx'
import { changedSubnets } from './changed.ts'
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

/** The front page: the Market map across the window, one panel over its left side and the
 * breadth card at its right edge. Up to 1024 px wide, the panel is
 * below the map. */
export function Screener({ pass, now }: { pass: Pass; now: number }) {
  const { subnets = NONE } = pass
  const { axis, has, pick, placed } = useUpAxis(subnets)
  const changed = useMemo(() => changedSubnets(pass), [pass])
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
  const lines = [drawn('longs') && (axis === 'price' ? 'without its longs' : 'with its longs'), drawn('shorts') && 'without its shorts'].filter(Boolean)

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
          action={<ShareMap placed={placed} changed={changed} axis={axis} time={pass.pass?.time} />}
        />
      </aside>
      <div className="market">
        <MarketMap placed={placed} changed={changed} axis={axis} pointed={pointed} subnets={subnets} />
        <div className="picker">
          <AxisChoice axis={axis} has={has} onPick={pick} />
        </div>
        <div className="key">
          <Menu label="Key">
            <ul>
              <li>Size is Pool TAO for the {LARGEST} largest pools</li>
              <li>A logo means changed, starred or one of those {LARGEST}</li>
              <li>An arrow means a change past the edge</li>
              <li>An amber ring means a Red signal</li>
              {lines.length > 0 && (
                <li>
                  <svg width="22" height="8" viewBox="0 0 22 8" aria-hidden="true">
                    <line y1="4" x2="15" y2="4" />
                    <circle cx="18" cy="4" r="3" />
                  </svg>
                  A line runs from the subnet you point at to its place {lines.join(' or ')}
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
