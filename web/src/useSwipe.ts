import { useRef, type MouseEvent, type PointerEvent } from 'react'

/** A finger that moves less than this many px has not picked a direction. */
const SLOP = 10
/** Past the first and the last page, the list follows the finger by this share. */
const RUBBER = 0.25
/** A swipe turns the page past this share of the width, or when it ends above this speed in px per ms. */
const TURN = { share: 0.25, speed: 0.4 }

/** Turns pages by a sideways swipe on `pane`. A mostly vertical drag only scrolls, by `touch-action: pan-y` in Phone.css. */
export function useSwipe(page: number, pages: number, onTurn: (page: number, pane: HTMLElement) => void) {
  const pane = useRef<HTMLDivElement>(null)
  const drag = useRef<{ x: number; y: number; by: number; sideways: boolean; last: { x: number; time: number }; speed: number }>(undefined)
  const swiped = useRef(false)

  /** Slides the pane to its place, from `by` px beside it. */
  const settle = (by: number) => {
    const { style } = pane.current!
    style.transition = 'none'
    style.transform = `translateX(${by}px)`
    // Reads the layout, so that the browser starts from there.
    void pane.current!.offsetWidth
    style.transition = ''
    style.transform = ''
  }

  const turn = (next: number, by = 0) => {
    onTurn(next, pane.current!)
    settle(by + Math.sign(next - page) * pane.current!.offsetWidth)
  }

  const onPointerDown = (event: PointerEvent) => {
    // A second finger changes nothing.
    if (!event.isPrimary || event.button !== 0) return
    swiped.current = false
    // An open menu or post lies over the page. React sends its events here too.
    if ((event.target as Element).closest('[popover], dialog')) return
    const { clientX: x, clientY: y, timeStamp: time } = event
    drag.current = { x, y, by: 0, sideways: false, last: { x, time }, speed: 0 }
  }

  const onPointerMove = (event: PointerEvent) => {
    const from = drag.current
    if (!from || !event.isPrimary) return
    const [x, y] = [event.clientX - from.x, event.clientY - from.y]
    if (!from.sideways) {
      if (Math.abs(y) > SLOP && Math.abs(y) >= Math.abs(x)) return void (drag.current = undefined)
      if (Math.abs(x) < SLOP || Math.abs(x) < 1.2 * Math.abs(y)) return
      from.sideways = true
      event.currentTarget.setPointerCapture(event.pointerId)
      pane.current!.style.transition = 'none'
    }
    const time = event.timeStamp - from.last.time
    // Half of it is the speed before, so that one uneven sample does not decide.
    if (time > 0) from.speed = (from.speed + (event.clientX - from.last.x) / time) / 2
    from.last = { x: event.clientX, time: event.timeStamp }
    const isEnd = x > 0 ? page === 0 : page === pages - 1
    from.by = isEnd ? x * RUBBER : x
    pane.current!.style.transform = `translateX(${from.by}px)`
  }

  const onPointerEnd = (event: PointerEvent) => {
    if (!event.isPrimary) return
    const from = drag.current
    drag.current = undefined
    if (!from?.sideways) return
    swiped.current = true
    const next = from.by < 0 ? page + 1 : page - 1
    // The speed at the end, away from the start. A finger that rested first has none, and one on its way back is below 0.
    const speed = event.timeStamp - from.last.time < 100 ? from.speed * Math.sign(from.by) : 0
    const isFar = Math.abs(from.by) > TURN.share * pane.current!.offsetWidth && speed > -0.1
    if (event.type === 'pointerup' && (isFar || speed > TURN.speed) && next >= 0 && next < pages) turn(next, from.by)
    else settle(from.by)
  }

  /** The click that ends a swipe opens nothing. */
  const onClickCapture = (event: MouseEvent) => {
    // A key press has no detail.
    if (!swiped.current || event.detail === 0) return
    swiped.current = false
    event.preventDefault()
    event.stopPropagation()
  }

  return {
    pane,
    turn,
    handlers: { onPointerDown, onPointerMove, onPointerUp: onPointerEnd, onPointerCancel: onPointerEnd, onClickCapture },
  }
}
