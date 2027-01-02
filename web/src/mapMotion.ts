// How the Market map moves: a flight to a view, and the viewer's own drag.
import { useCallback, useEffect, useRef, type PointerEvent, type RefObject } from 'react'
import { mixed, panned, zoomed, type Size, type View } from './mapLayout.ts'

/** A pointer that moves less than this many px is a click, not a drag. */
export const SLOP = 6
const FLIGHT_MS = 460

/** Where a pointer is on the map, in the map's own px. On a large window the whole page is scaled up (useScale.ts), and a
 * px of the pointer is less than one of the map. */
export function spotOn(map: SVGSVGElement, { clientX, clientY }: { clientX: number; clientY: number }, size: Size) {
  const box = map.getBoundingClientRect()
  const scale = box.width / size.width || 1
  return { x: (clientX - box.left) / scale, y: (clientY - box.top) / scale }
}

/** Moves the view over time. A new flight starts from where the last one is. */
export function useFlight(view: View, setView: (view: View) => void) {
  const frame = useRef(0)
  const stop = useCallback(() => cancelAnimationFrame(frame.current), [])
  useEffect(() => stop, [stop])
  const fly = (to: View) => {
    stop()
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      return setView(to)
    }
    let start: number | undefined
    const step = (now: number) => {
      start ??= now
      const done = Math.min((now - start) / FLIGHT_MS, 1)
      setView(mixed(view, to, done < 0.5 ? 4 * done ** 3 : 1 - (2 - 2 * done) ** 3 / 2))
      if (done < 1) frame.current = requestAnimationFrame(step)
    }
    frame.current = requestAnimationFrame(step)
  }
  return { fly, stop }
}

/** Pans with one pointer, and pans and zooms with two. */
export function useDrag(
  size: Size | undefined,
  setView: (change: (from: View) => View) => void,
  svg: RefObject<SVGSVGElement | null>,
) {
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const travelled = useRef(0)
  /** True from the start of a drag until the next press, so that its closing click opens nothing. */
  const moved = useRef(false)

  const middle = () => {
    const [a, b = a] = [...pointers.current.values()]
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, apart: Math.hypot(a.x - b.x, a.y - b.y) }
  }

  const onPointerDown = (event: PointerEvent) => {
    if (event.button !== 0 || !size) return
    if (pointers.current.size === 0) {
      travelled.current = 0
      moved.current = false
    }
    pointers.current.set(event.pointerId, spotOn(svg.current!, event, size))
  }

  const onPointerMove = (event: PointerEvent) => {
    const last = pointers.current.get(event.pointerId)
    if (!last || !size) return
    // The button was let go outside the map, before the drag began.
    if (event.buttons === 0) return onPointerEnd(event)
    const before = middle()
    const spot = spotOn(svg.current!, event, size)
    pointers.current.set(event.pointerId, spot)
    const after = middle()
    travelled.current += Math.hypot(spot.x - last.x, spot.y - last.y)
    if (travelled.current < SLOP) return
    moved.current = true
    const map = svg.current!
    // Not on the press: a captured pointer sends its click to the map, not to the mark.
    if (!map.hasPointerCapture(event.pointerId)) map.setPointerCapture(event.pointerId)
    const factor = before.apart && after.apart ? after.apart / before.apart : 1
    setView((from) => zoomed(panned(from, after.x - before.x, after.y - before.y, size), factor, after.x, after.y, size))
  }

  const onPointerEnd = (event: PointerEvent) => void pointers.current.delete(event.pointerId)

  return {
    moved,
    isPressed: () => pointers.current.size > 0,
    handlers: { onPointerDown, onPointerMove, onPointerUp: onPointerEnd, onPointerCancel: onPointerEnd },
  }
}
