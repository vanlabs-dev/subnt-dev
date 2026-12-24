import { useRef, useState } from 'react'
import { AxisChoice } from './AxisChoice.tsx'
import { useDelayed } from './delay.ts'
import { LARGEST } from './mapLayout.ts'
import { MarketMap } from './MarketMap.tsx'
import type { Held } from './market.ts'
import type { Pass, Subnet } from './pass.ts'
import { Rail } from './Rail.tsx'
import { ShareMap } from './Share.tsx'
import { Sheet, type Snap } from './Sheet.tsx'
import { useUpAxis } from './useUpAxis.ts'
import './Screener.css'

/** The map waits for the mouse to rest on an item, and longer to return, so that it does not jump about. In ms. */
const REST = { on: 110, off: 320 }

/** On a window this low, the sheet starts lowered and covers the map when it opens. Also in Screener.css. */
const SHORT = 600

const NONE: Subnet[] = []

/** The front page: the Market map beside the lists. */
export function Screener({ pass }: { pass: Pass }) {
  const { subnets = NONE } = pass
  const { axis, has, pick, placed } = useUpAxis(subnets)
  const unplaced = subnets.length - placed.length
  const [snap, setSnap] = useState<Snap>(() => (innerHeight < SHORT ? 'low' : 'half'))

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
    <main className="screener" data-snap={snap}>
      {/* First, so that the keyboard reaches search before the marks. */}
      <Sheet snap={snap} onSnap={setSnap}>
        <Rail
          pass={pass}
          axis={axis}
          onPoint={onPoint}
          onLeave={onLeave}
          onUse={() => setSnap((from) => (from === 'low' ? 'half' : from))}
        />
      </Sheet>
      <div className="market">
        <div className="strip">
          <AxisChoice axis={axis} has={has} onPick={pick} />
          <ShareMap placed={placed} axis={axis} time={pass.pass?.time} />
        </div>
        <MarketMap placed={placed} axis={axis} pointed={pointed} />
        <p className="key">
          <span className="note-size">Size is Pool TAO for the {LARGEST} largest pools</span>
          <span className="note-arrow">An arrow means a change past the edge</span>
          {drawn('longs') && (
            <span>
              <HeldKey by="longs" />
              {axis === 'price' ? 'Without its longs' : 'With its longs'}
            </span>
          )}
          {drawn('shorts') && (
            <span>
              <HeldKey by="shorts" />
              Without its shorts
            </span>
          )}
          {unplaced > 0 && (
            <span>
              {unplaced} {unplaced === 1 ? 'subnet' : 'subnets'} without both changes not placed
            </span>
          )}
        </p>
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
