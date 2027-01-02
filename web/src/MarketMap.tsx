import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import { barsOf } from './breadth.ts'
import { Breadth } from './Breadth.tsx'
import { useDelayed, type SetLater } from './delay.ts'
import { redSignals } from './flags.ts'
import { direction, signed } from './format.ts'
import { centredOn, CONTROLS, HOME, layout, MARGIN, panned, viewOf, zoomed, type Mark, type Size, type View } from './mapLayout.ts'
import { spotOn, useDrag, useFlight } from './mapMotion.ts'
import { AXES, heldText, quadrantOf, type Placed, type Quadrant, type UpAxis } from './market.ts'
import { logoUrl, type Subnet } from './pass.ts'
import { Star } from './Star.tsx'
import { follow } from './url.ts'
import { useWatchlist } from './watchlist.ts'
import './MarketMap.css'

const STEP = 1.6
/** How close the map flies to a subnet. */
const FLY_ZOOM = 1.5
/** How long a tip stays after the mouse leaves its mark, and how long the mouse must rest on another mark to
 * take it over. So the mouse can cross other marks on its way to the star. In ms. */
const LINGER = { leave: 300, cross: 120 }

type Props = {
  placed: Placed[]
  /** The subnets in Changed. Each has its logo. */
  changed: Subnet[]
  axis: UpAxis
  pointed?: number
  /** Every subnet of the pass, for the breadth card. A post has no card. */
  subnets?: Subnet[]
  /** For a post: the quadrant to frame. No buttons, and nothing of the viewer's own Watchlist. */
  post?: Quadrant
}

/** The Market map: every subnet by its 30d change across and the chosen change up. It flies to the `pointed` one. */
export function MarketMap({ placed, changed, axis, pointed, subnets, post }: Props) {
  const svg = useRef<SVGSVGElement>(null)
  const [size, setSize] = useState<Size>()
  const [view, setView] = useState<View>(() => (post ? viewOf(post) : HOME))
  const [hovered, setHovered] = useDelayed<number>()
  const watchlist = useWatchlist()
  const isWatched = post ? never : watchlist.isWatched
  const [focused, setFocused] = useState<number>()

  const margin = post ? MARGIN.post : MARGIN.map
  useEffect(() => {
    const observer = new ResizeObserver(([{ contentRect }]) =>
      setSize({ width: contentRect.width, height: contentRect.height, margin }),
    )
    observer.observe(svg.current!)
    return () => observer.disconnect()
  }, [margin])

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
      const { x, y } = spotOn(element, event, size)
      setView((from) => zoomed(from, factor, x, y, size))
    }
    element.addEventListener('wheel', onWheel, { passive: false })
    return () => element.removeEventListener('wheel', onWheel)
  }, [size, takeOver])

  const drag = useDrag(size, takeView, svg)
  const pressedOn = useRef<number>(undefined)
  const map = useMemo(
    () => size && layout(placed, size, view, AXES[axis].title, { isNotable: (subnet) => changed.includes(subnet) || isWatched(subnet), post }),
    [placed, changed, size, view, axis, isWatched, post],
  )
  const shown = hovered ?? pointed ?? focused
  const isInside = ({ x, y }: Mark) => size !== undefined && x > 0 && x < size.width && y > 0 && y < size.height
  const tip = map?.marks.find((mark) => mark.netuid === shown && isInside(mark))

  const bars = useMemo(() => barsOf(subnets ?? [], axis), [subnets, axis])
  const barOf = (netuid?: number) => bars.find(({ moves }) => moves.some((move) => move.netuid === netuid))
  // A subnet of the bar under the pointer, as a new pass makes new bars.
  const [inBar, setInBar] = useState<number>()
  const bar = barOf(inBar)
  const dim = (netuid: number) => (bar && barOf(netuid) !== bar ? 'dim' : undefined)

  const target = map?.marks.find((mark) => mark.netuid === pointed)
  const flyTo = useEffectEvent(() => {
    if (target && size) {
      before.current ??= view
      fly(centredOn(target, view, Math.max(view.zoom, FLY_ZOOM), size))
    } else if (before.current) {
      // It is not forgotten on arrival: the last frame may not be drawn yet when the next flight starts, and that
      // flight would save a place just short of it. Only the viewer's own move ends it.
      fly(before.current)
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
            <Grounds centre={map.centre} size={size} />
            <g className="grid">
              {map.verticals.map(({ tick, x }) => (
                <line key={tick} x1={x} x2={x} y2={size.height} />
              ))}
              {map.horizontals.map(({ tick, y }) => (
                <line key={tick} y1={y} y2={y} x1={-PAST} x2={size.width + PAST} />
              ))}
            </g>
            <g className="axis">
              <line x1={map.centre.x} x2={map.centre.x} y2={size.height} />
              <line y1={map.centre.y} y2={map.centre.y} x1={-PAST} x2={size.width + PAST} />
            </g>
            <g className="ticks">
              {(post ? map.ticks : [...map.ticks, map.title]).map(({ text, x, y, anchor }) => (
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
            <g className="held">
              {map.heldLines.filter(({ netuid }) => netuid === shown).map(({ netuid, by, x1, y1, x2, y2 }) => (
                <g key={by} data-netuid={netuid}>
                  <line x1={x1} y1={y1} x2={x2} y2={y2} />
                  <circle cx={x2} cy={y2} r={3} />
                </g>
              ))}
            </g>
            <g className="marks">
              {map.marks.map((mark) => (
                <g key={mark.netuid} className={dim(mark.netuid)} transform={`translate(${mark.x.toFixed(1)} ${mark.y.toFixed(1)})`}>
                  <a
                    href={`/sn/${mark.netuid}`}
                    className={[mark.hasFace && 'face', mark.large ? 'large' : mark.pin && 'pinned', isWatched(mark.subnet) && 'watched'].filter(Boolean).join(' ')}
                    aria-label={`${mark.name}, SN${mark.netuid}, ${quadrantOf(mark)}, ${AXES[axis].short.across} ${signed(mark.across)}, ${AXES[axis].short.up} ${signed(mark.up)}${mark.held.map((held) => `, ${heldText(held)}`).join('')}${redsOf(mark) ? `, ${redText(redsOf(mark))}` : ''}${isWatched(mark.subnet) ? ', on the Watchlist' : ''}`}
                    onPointerEnter={(event) => event.pointerType === 'mouse' && setHovered(mark.netuid, tip ? LINGER.cross : 0)}
                    onPointerLeave={() => setHovered(undefined, LINGER.leave)}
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
                    {mark.hasFace && <Face key={mark.subnet.logo} mark={mark} />}
                    {redsOf(mark) > 0 && <circle className="ring" r={mark.r + 2} />}
                    {mark.pin && <path className="pin" d={ARROWS[mark.pin](mark.r + 4)} />}
                  </a>
                </g>
              ))}
            </g>
            <g className="labels">
              {map.labels.map(({ netuid, text, x, y, anchor }) => (
                <text key={netuid} className={dim(netuid)} x={x} y={y} textAnchor={anchor}>
                  {text}
                </text>
              ))}
            </g>
          </>
        )}
      </svg>
      {tip && size && <Tip mark={tip} axis={axis} size={size} onHold={setHovered} />}
      <Breadth bars={bars} axis={axis} lit={bar ?? barOf(shown)} isPointed={bar !== undefined} onPoint={(to) => setInBar(to?.moves[0].netuid)} />
      {!post && (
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
      )}
    </div>
  )
}

const never = () => false

const redText = (count: number) => `${count} Red ${count === 1 ? 'signal' : 'signals'}`
const redsOf = ({ subnet }: Mark) => redSignals(subnet).length

/** How far the grounds and lines run past both sides of the map, in px: under the panel, to the edge of the window. */
const PAST = 600

/** The colour of each quadrant, from the axes to the edges of the map. */
function Grounds({ centre, size }: { centre: { x: number; y: number }; size: Size }) {
  const [x, y] = [Math.min(Math.max(centre.x, -PAST), size.width + PAST), Math.min(Math.max(centre.y, 0), size.height)]
  const [left, right, low] = [x + PAST, size.width + PAST - x, size.height - y]
  return (
    <g className="grounds">
      <rect className="turning-up" x={-PAST} width={left} height={y} />
      <rect className="strong" x={x} width={right} height={y} />
      <rect className="weak" x={-PAST} y={y} width={left} height={low} />
      <rect className="turning-down" x={x} y={y} width={right} height={low} />
    </g>
  )
}

/** The logo, or the netuid when there is none or its file does not load. */
function Face({ mark: { subnet, netuid, r } }: { mark: Mark }) {
  const [failed, setFailed] = useState(false)
  const url = logoUrl(subnet)
  if (!url || failed) return <text dy="0.35em">{netuid}</text>
  return (
    <>
      <image href={url} x={-r} y={-r} width={2 * r} height={2 * r} onError={() => setFailed(true)} />
      <circle className="edge" r={r} />
    </>
  )
}

const ARROWS = {
  right: (at: number) => `M${at},-4l4,4l-4,4`,
  left: (at: number) => `M${-at},-4l-4,4l4,4`,
  up: (at: number) => `M-4,${-at}l4,-4l4,4`,
  down: (at: number) => `M-4,${at}l4,4l4,-4`,
}

const TIP = { width: 220, height: 120 }

/** Names a mark. The mark's own label says the same to a screen reader. */
function Tip({ mark, axis, size, onHold }: { mark: Mark; axis: UpAxis; size: Size; onHold: SetLater<number> }) {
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
      <p className="changes">
        {[
          { label: short.across, figure: figures?.[across], value: mark.across },
          { label: short.up, figure: figures?.[up], value: mark.up },
        ].map(({ label, figure, value }) => (
          <span className="change" key={label}>
            {label} <b className={direction(value)}>{signed(value)}</b>
            {figure?.status !== 'ok' && figure?.status}
          </span>
        ))}
      </p>
      {mark.held.map((held) => (
        <p key={held.by} className="leverage">
          {heldText(held)}
        </p>
      ))}
      {redsOf(mark) > 0 && <p className="red">{redSignals(mark.subnet).map(({ label }) => label).join(', ')}</p>}
      <span
        className="tip-star"
        onPointerEnter={(event) => event.pointerType === 'mouse' && onHold(mark.netuid)}
        onPointerLeave={() => onHold(undefined, LINGER.leave)}
        // The mark keeps the focus, which keeps the tip.
        onMouseDown={(event) => event.preventDefault()}
      >
        <Star subnet={mark.subnet} tabIndex={-1} />
      </span>
    </div>
  )
}
