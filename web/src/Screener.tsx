import { useMemo, useRef, useState } from 'react'
import { Choice } from './Choice.tsx'
import { useDelayed } from './delay.ts'
import { LARGEST } from './mapLayout.ts'
import { AXES, place, type UpAxis } from './market.ts'
import { MarketMap } from './MarketMap.tsx'
import type { Subnet } from './pass.ts'
import { Rail } from './Rail.tsx'
import { Sheet, type Snap } from './Sheet.tsx'
import { setQuery } from './url.ts'
import './Screener.css'

/** The map waits for the mouse to rest on an item, and longer to return, so that it does not jump about. In ms. */
const REST = { on: 110, off: 320 }

const isAxis = (up: string | null): up is UpAxis => up !== null && Object.hasOwn(AXES, up)

/** The up axis, kept in `?up=`. The default leaves the query clean. */
function useUpAxis() {
  const [axis, setAxis] = useState<UpAxis>(() => {
    const up = new URLSearchParams(location.search).get('up')
    return isAxis(up) ? up : 'price'
  })
  const pick = (next: UpAxis) => {
    setQuery('up', next === 'price' ? undefined : next)
    setAxis(next)
  }
  return [axis, pick] as const
}

/** On a window this low, the sheet starts lowered and covers the map when it opens. Also in Screener.css. */
const SHORT = 600

/** The front page: the Market map beside the lists. */
export function Screener({ subnets }: { subnets: Subnet[] }) {
  const [asked, pick] = useUpAxis()
  const has = (axis: UpAxis) => place(subnets, axis).length > 0
  // A shared link can ask for an axis that this pass has no figures for.
  const axis = has(asked) ? asked : 'price'
  const placed = useMemo(() => place(subnets, axis), [subnets, axis])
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

  return (
    <main className="screener" data-snap={snap}>
      {/* First, so that the keyboard reaches search before the marks. */}
      <Sheet snap={snap} onSnap={setSnap}>
        <Rail
          subnets={subnets}
          axis={axis}
          onPoint={onPoint}
          onLeave={onLeave}
          onUse={() => setSnap((from) => (from === 'low' ? 'half' : from))}
        />
      </Sheet>
      <div className="market">
        <div className="strip">
          <Choice
            name="up"
            legend="Up axis"
            mark="Up ↑"
            value={axis}
            onPick={pick}
            options={(Object.keys(AXES) as UpAxis[]).map((value) => {
              const disabled = value !== 'price' && !has(value)
              return { value, label: AXES[value].label, disabled, title: disabled ? 'This pass has no figures for this axis.' : undefined }
            })}
          />
        </div>
        <MarketMap placed={placed} axis={axis} pointed={pointed} />
        <p className="key">
          <span>Size is Pool TAO for the {LARGEST} largest pools</span>
          <span>An arrow means a change past the edge</span>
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
