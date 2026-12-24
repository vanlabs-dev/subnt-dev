import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import { direction, signed } from './format.ts'
import { centredOn, CONTROLS, HOME, layout, mixed, panned, zoomed, type Mark, type Size, type View } from './mapLayout.ts'
import { AXES, quadrantOf, type Placed, type UpAxis } from './market.ts'
import { Star } from './Star.tsx'
import { follow } from './url.ts'
import { useWatchlist } from './watchlist.ts'
import './MarketMap.css'

const STEP = 1.6
/** A pointer that moves less than this many px is a click, not a drag. */
const SLOP = 6
/** How close the map flies to a subnet, and for how long in ms. */
const FLY = { zoom: 1.5, time: 460 }
/** How long a tip stays after the mouse leaves its mark, so that the mouse can reach the star. In ms. */
const LINGER = 300

type Props = { placed: Placed[]; axis: UpAxis; pointed?: number }

/** The Market map: every subnet by its 30d change across and the chosen change up. It flies to the `pointed` one. */
export function MarketMap({ placed, axis, pointed }: Props) {
  const svg = useRef<SVGSVGElement>(null)
  const [size, setSize] = useState<Size>()
  const [view, setView] = useState<View>(HOME)
  const [hovered, setHovered] = useLingering()
  const { isWatched } = useWatchlist()
  const [focused, setFocused] = useState<number>()

  useEffect(() => {
    const observer = new ResizeObserver(([{ contentRect }]) =>
      setSize({ width: contentRect.width, height: contentRect.height }),
    )
    observer.observe(svg.current!)
    return () => observer.disconnect()
  }, [])

  // The view to return to after a flight. The viewer's own move ends the flight, and there is no return.
  const before = useRef<View>(undefined)
  const { fly, stop } = useFlight(view, setView)
  const takeOver = useCallback(() => {
    stop()
    before.current = undefined
  }, [stop])
  const takeView = (change: View | ((from: View) => View)) => {
    takeOver()
    setView(change)
  }

  // React listens to the wheel passively, which cannot stop the page from zooming on a pinch.
  useEffect(() => {
    const element = svg.current!
    const onWheel = (event: WheelEvent) => {
      event.preventDefault()
      if (!size) return
      takeOver()
      const factor = Math.exp(-event.deltaY * (event.ctrlKey ? 0.012 : 0.0016))
      setView((from) => zoomed(from, factor, event.offsetX, event.offsetY, size))
    }
    element.addEventListener('wheel', onWheel, { passive: false })
    return () => element.removeEventListener('wheel', onWheel)
  }, [size, takeOver])

  const drag = useDrag(size, takeView, svg)
  const pressedOn = useRef<number>(undefined)
  const map = useMemo(() => size && layout(placed, size, view), [placed, size, view])
  const shown = hovered ?? focused ?? pointed
  const isInside = ({ x, y }: Mark) => size !== undefined && x > 0 && x < size.width && y > 0 && y < size.height
  const tip = map?.marks.find((mark) => mark.netuid === shown && isInside(mark))

  const target = map?.marks.find((mark) => mark.netuid === pointed)
  const flyTo = useEffectEvent(() => {
    if (target && size) {
      before.current ??= view
      fly(centredOn(target, view, Math.max(view.zoom, FLY.zoom), size))
    } else if (before.current) {
      fly(before.current)
      before.current = undefined
    }
  })
  useEffect(() => flyTo(), [pointed])

  const zoomBy = (factor: number) => size && takeView(zoomed(view, factor, size.width / 2, size.height / 2, size))

  /** Brings a mark into the map when the keyboard reaches one outside it. */
  const onFocus = (mark: Mark) => {
    setFocused(mark.netuid)
    setHovered(undefined)
    // Moved under a press, the mark would miss its own click.
    if (!size || isInside(mark) || drag.isPressed()) return
    takeView(panned(view, size.width / 2 - mark.x, size.height / 2 - mark.y, size))
  }

  return (
    <div className="map">
      <svg ref={svg} role="group" aria-label="Market map" {...drag.handlers}>
        {map && size && (
          <>
            <rect className="low" y={map.centre.y} width={size.width} height={Math.max(0, size.height - map.centre.y)} />
            <g className="grid">
              {map.verticals.map(({ tick, x }) => (
                <line key={tick} x1={x} x2={x} y2={size.height} />
              ))}
              {map.horizontals.map(({ tick, y }) => (
                <line key={tick} y1={y} y2={y} x2={size.width} />
              ))}
            </g>
            <g className="axis">
              <line x1={map.centre.x} x2={map.centre.x} y2={size.height} />
              <line y1={map.centre.y} y2={map.centre.y} x2={size.width} />
            </g>
            <g className="ticks">
              {[...map.ticks, map.title].map(({ text, x, y, anchor }) => (
                <text key={`${text}${anchor}`} x={x} y={y} textAnchor={anchor}>
                  {text}
                </text>
              ))}
            </g>
            <g className="names">
              {map.names.map(({ quadrant, count, x, y, anchor }) => (
                <text key={quadrant} x={x} y={y} textAnchor={anchor}>
                  {anchor === 'end' && <tspan className="count">{count}</tspan>}
                  <tspan dx={anchor === 'end' ? 8 : 0}>{quadrant}</tspan>
                  {anchor === 'start' && (
                    <tspan className="count" dx={8}>
                      {count}
                    </tspan>
                  )}
                </text>
              ))}
            </g>
            <g className="marks">
              {map.marks.map((mark) => (
                <g key={mark.netuid} transform={`translate(${mark.x.toFixed(1)} ${mark.y.toFixed(1)})`}>
                  <a
                    href={`/sn/${mark.netuid}`}
                    className={[mark.large ? 'large' : mark.pin && 'pinned', isWatched(mark.subnet) && 'watched'].filter(Boolean).join(' ')}
                    aria-label={`${mark.name}, SN${mark.netuid}, ${quadrantOf(mark)}, 30d ${signed(mark.across)}, ${AXES[axis].short} ${signed(mark.up)}${isWatched(mark.subnet) ? ', on the Watchlist' : ''}`}
                    onPointerEnter={(event) => event.pointerType === 'mouse' && setHovered(mark.netuid)}
                    onPointerLeave={() => setHovered(undefined, LINGER)}
                    onPointerDown={() => (pressedOn.current = focused)}
                    onFocus={() => onFocus(mark)}
                    onBlur={() => setFocused(undefined)}
                    onDragStart={(event) => event.preventDefault()}
                    onClick={(event) => {
                      // Touch has no hover: the first tap names the mark, the second opens it.
                      const touch = (event.nativeEvent as PointerEvent).pointerType === 'touch'
                      // A key press has no detail. It does not close a drag.
                      const dragged = drag.moved.current && event.detail > 0
                      if (dragged || (touch && pressedOn.current !== mark.netuid)) event.preventDefault()
                      follow(event)
                      if (touch && !dragged) event.currentTarget.focus()
                    }}
                  >
                    <circle className="hit" r={Math.max(mark.r, 9)} />
                    <circle className="disc" r={mark.r} />
                    {mark.large && <text dy="0.35em">{mark.netuid}</text>}
                    {mark.pin && <path className="pin" d={ARROWS[mark.pin](mark.r + 4)} />}
                  </a>
                </g>
              ))}
            </g>
            <g className="labels">
              {map.labels.map(({ netuid, text, x, y, anchor }) => (
                <text key={netuid} x={x} y={y} textAnchor={anchor}>
                  {text}
                </text>
              ))}
            </g>
          </>
        )}
      </svg>
      {tip && size && <Tip mark={tip} axis={axis} size={size} onHold={setHovered} />}
      <div className="controls" style={{ top: CONTROLS.inset, right: CONTROLS.inset }}>
        <button type="button" aria-label="Zoom in" onClick={() => zoomBy(STEP)}>
          +
        </button>
        <button type="button" aria-label="Zoom out" onClick={() => zoomBy(1 / STEP)}>
          −
        </button>
        <button type="button" aria-label="Reset the map" onClick={() => takeView(HOME)}>
          <svg viewBox="0 0 20 20" width="15" height="15" aria-hidden="true">
            <path d="M4 8V4h4M16 12v4h-4M4 4l4.5 4.5M16 16l-4.5-4.5" />
          </svg>
        </button>
      </div>
    </div>
  )
}

const ARROWS = {
  right: (at: number) => `M${at},-4l4,4l-4,4`,
  left: (at: number) => `M${-at},-4l-4,4l4,4`,
  up: (at: number) => `M-4,${-at}l4,-4l4,4`,
  down: (at: number) => `M-4,${at}l4,4l4,-4`,
}

const TIP = { width: 220, height: 84 }

/** Names a mark. The mark's own label says the same to a screen reader. */
function Tip({ mark, axis, size, onHold }: { mark: Mark; axis: UpAxis; size: Size; onHold: Hover }) {
  const { across, up, short } = AXES[axis]
  const { figures } = mark.subnet
  const half = TIP.width / 2
  const below = mark.y < TIP.height + mark.r
  return (
    <div
      className={below ? 'tip below' : 'tip'}
      aria-hidden="true"
      style={{
        width: TIP.width,
        left: Math.min(Math.max(mark.x, half + 4), size.width - half - 4),
        top: mark.y + (below ? 1 : -1) * (mark.r + 8),
      }}
    >
      <p>
        <span className="netuid">SN{mark.netuid}</span> <strong>{mark.name}</strong>
      </p>
      <p className="quadrant">{quadrantOf(mark)}</p>
      <p>
        {[
          { label: '30d', figure: figures?.[across], value: mark.across },
          { label: short, figure: figures?.[up], value: mark.up },
        ].map(({ label, figure, value }) => (
          <span className="change" key={label}>
            {label} <b className={direction(value)}>{signed(value)}</b>
            {figure?.status !== 'ok' && figure?.status}
          </span>
        ))}
      </p>
      <span
        className="tip-star"
        onPointerEnter={(event) => event.pointerType === 'mouse' && onHold(mark.netuid)}
        onPointerLeave={() => onHold(undefined, LINGER)}
        // The mark keeps the focus, which keeps the tip.
        onMouseDown={(event) => event.preventDefault()}
      >
        <Star subnet={mark.subnet} tabIndex={-1} />
      </span>
    </div>
  )
}

type Hover = (netuid: number | undefined, after?: number) => void

/** The mark under the mouse. Its end can wait, and a new mark cancels that wait. */
function useLingering() {
  const [hovered, setHovered] = useState<number>()
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  const hover: Hover = (netuid, after = 0) => {
    clearTimeout(timer.current)
    if (after) timer.current = setTimeout(() => setHovered(netuid), after)
    else setHovered(netuid)
  }
  return [hovered, hover] as const
}

/** Moves the view over time. A new flight starts from where the last one is. */
function useFlight(view: View, setView: (view: View) => void) {
  const frame = useRef(0)
  const stop = useCallback(() => cancelAnimationFrame(frame.current), [])
  useEffect(() => stop, [stop])
  const fly = (to: View) => {
    stop()
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return setView(to)
    let start: number | undefined
    const step = (now: number) => {
      start ??= now
      const done = Math.min((now - start) / FLY.time, 1)
      setView(mixed(view, to, done < 0.5 ? 4 * done ** 3 : 1 - (2 - 2 * done) ** 3 / 2))
      if (done < 1) frame.current = requestAnimationFrame(step)
    }
    frame.current = requestAnimationFrame(step)
  }
  return { fly, stop }
}

/** Pans with one pointer, and pans and zooms with two. */
function useDrag(
  size: Size | undefined,
  setView: (change: (from: View) => View) => void,
  svg: React.RefObject<SVGSVGElement | null>,
) {
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const travelled = useRef(0)
  /** True from the start of a drag until the next press, so that its closing click opens nothing. */
  const moved = useRef(false)

  const middle = () => {
    const [a, b = a] = [...pointers.current.values()]
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, apart: Math.hypot(a.x - b.x, a.y - b.y) }
  }

  const onPointerDown = (event: React.PointerEvent) => {
    if (event.button !== 0) return
    if (pointers.current.size === 0) {
      travelled.current = 0
      moved.current = false
    }
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
  }

  const onPointerMove = (event: React.PointerEvent) => {
    const last = pointers.current.get(event.pointerId)
    if (!last || !size) return
    // The button was let go outside the map, before the drag began.
    if (event.buttons === 0) return onPointerEnd(event)
    const before = middle()
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    const after = middle()
    travelled.current += Math.hypot(event.clientX - last.x, event.clientY - last.y)
    if (travelled.current < SLOP) return
    moved.current = true
    const map = svg.current!
    // Not on the press: a captured pointer sends its click to the map, not to the mark.
    if (!map.hasPointerCapture(event.pointerId)) map.setPointerCapture(event.pointerId)
    const corner = map.getBoundingClientRect()
    const factor = before.apart && after.apart ? after.apart / before.apart : 1
    setView((from) =>
      zoomed(
        panned(from, after.x - before.x, after.y - before.y, size),
        factor,
        after.x - corner.left,
        after.y - corner.top,
        size,
      ),
    )
  }

  const onPointerEnd = (event: React.PointerEvent) => void pointers.current.delete(event.pointerId)

  return {
    moved,
    isPressed: () => pointers.current.size > 0,
    handlers: { onPointerDown, onPointerMove, onPointerUp: onPointerEnd, onPointerCancel: onPointerEnd },
  }
}
