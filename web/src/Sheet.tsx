import { useRef, useState, type PointerEvent, type ReactNode } from 'react'

const SNAPS = ['low', 'half', 'full'] as const
export type Snap = (typeof SNAPS)[number]

/** A pointer that moves less than this many px is a click, not a drag. */
const SLOP = 6
/** A flick carries on for this long, in ms. */
const CARRY = 150

type Props = { snap: Snap; onSnap: (snap: Snap) => void; children: ReactNode }

/** The rail. On a narrow window it is a sheet that opens to three heights, set in Screener.css. */
export function Sheet({ snap, onSnap, children }: Props) {
  const sheet = useRef<HTMLElement>(null)
  const drag = useRef<{ y: number; height: number; last: { y: number; time: number }; speed: number }>(undefined)
  const moved = useRef(false)
  const [height, setHeight] = useState<number>()

  const onPointerDown = (event: PointerEvent) => {
    const at = { y: event.clientY, time: event.timeStamp }
    drag.current = { y: at.y, height: sheet.current!.offsetHeight, last: at, speed: 0 }
    moved.current = false
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  const onPointerMove = (event: PointerEvent) => {
    const from = drag.current
    if (!from) return
    const up = from.y - event.clientY
    if (!moved.current && Math.abs(up) < SLOP) return
    moved.current = true
    const time = event.timeStamp - from.last.time
    if (time > 0) from.speed = (from.last.y - event.clientY) / time
    from.last = { y: event.clientY, time: event.timeStamp }
    setHeight(from.height + up)
  }

  const onPointerEnd = (event: PointerEvent) => {
    const from = drag.current
    drag.current = undefined
    setHeight(undefined)
    if (!from || !moved.current) return
    // A finger that stopped before it let go is not a flick.
    const speed = event.timeStamp - from.last.time < 100 ? from.speed : 0
    const share = (from.height + from.y - event.clientY + speed * CARRY) / sheet.current!.parentElement!.offsetHeight
    onSnap(share < 0.35 ? 'low' : share < 0.72 ? 'half' : 'full')
  }

  return (
    <aside ref={sheet} className={height === undefined ? 'rail' : 'rail dragged'} style={{ height }} aria-label="Lists">
      <button
        type="button"
        className="handle"
        aria-label={`Lists are ${snap === 'low' ? 'lowered' : `${snap} open`}. Change their height`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onClick={(event) => {
          // A drag closes with a click too. A key press has no detail.
          if (moved.current && event.detail > 0) return
          onSnap(SNAPS[(SNAPS.indexOf(snap) + 1) % SNAPS.length])
        }}
      />
      {children}
    </aside>
  )
}
