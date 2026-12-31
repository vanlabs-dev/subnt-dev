import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import { useDelayed, type SetLater } from './delay.ts'
import { direction, signed } from './format.ts'
import { centredOn, CONTROLS, HOME, layout, panned, viewOf, zoomed, type Mark, type Framed, type Size, type View } from './mapLayout.ts'
import { useDrag, useFlight } from './mapMotion.ts'
import { AXES, heldText, quadrantOf, type Placed, type UpAxis } from './market.ts'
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
  axis: UpAxis
  pointed?: number
  /** For a post: what to frame. No buttons, no lines that need a key, and nothing of the viewer's own Watchlist. */
  post?: Framed
  /** PROTOTYPE (issue 129): every subnet that has the up figure, also those too new for the map. Drawn in a gutter that
   * the page keeps free on the right. */
  edge?: Moved[]
}

const CARD = 80
const EACH = 4

export type Moved = { netuid: number; up: number }
type Group = { way: 'up' | 'down'; members: Moved[] }

/** The subnets that moved, best first, in groups of four. The last group of each side holds what is left. */
function grouped(moved: Moved[]): Group[] {
  const sorted = [...moved].sort((a, b) => b.up - a.up)
  return (['up', 'down'] as const).flatMap((way) => {
    const side = sorted.filter(({ up }) => direction(up) === way)
    // Cut from the outside in, so that the short group is beside the split.
    const from = way === 'up' ? side : [...side].reverse()
    const groups = Array.from({ length: Math.ceil(side.length / EACH) }, (_, i) => ({ way, members: from.slice(i * EACH, (i + 1) * EACH) }))
    return way === 'up' ? groups : groups.reverse()
  })
}

type EdgeProps = { groups: Group[]; left: number; height: number; lit?: Group; named: boolean; onLit: (group?: Group) => void }

/** PROTOTYPE (issue 129). Every bar is the same number of subnets, so the height of a colour is its true share of the
 * market. Its length is how far they moved. It does not follow the zoom: it is always the whole market. */
function Edge({ groups, left, height, lit, named, onLit }: EdgeProps) {
  const top = 56
  const gap = 8
  const all = groups.flatMap(({ members }) => members)
  const row = (height - 2 * top - gap) / Math.max(1, all.length)
  const sizes = all.map(({ up }) => Math.abs(up)).sort((a, b) => a - b)
  const far = sizes[Math.floor(0.9 * (sizes.length - 1))] || 1
  const total = (way: string) => groups.reduce((sum, group) => (group.way === way ? sum + group.members.length : sum), 0)
  const right = left + CARD - 8
  let y = top
  return (
    <g className="edge-bars" onPointerLeave={() => onLit(undefined)}>
      <rect className="gutter" x={left} y={16} width={CARD} height={height - 32} rx={6} />
      {groups.map((group, i) => {
        if (i > 0 && groups[i - 1].way !== group.way) y += gap
        const at = y
        const tall = group.members.length * row
        y += tall
        const mean = group.members.reduce((sum, { up }) => sum + Math.abs(up), 0) / group.members.length
        const length = 6 + Math.min(1, Math.sqrt(mean / far)) * (CARD - 22)
        const [high, low] = [group.members[0].up, group.members[group.members.length - 1].up].sort((a, b) => b - a)
        // Beside the map's buttons, the range stands to the left of them.
        const isByButtons = at + tall / 2 - 12 < CONTROLS.inset + CONTROLS.height
        const text = signed(high) === signed(low) ? signed(high) : `${signed(high)} to ${signed(low)}`
        return (
          <g key={group.members[0].netuid} className={`${group.way} ${group === lit ? 'lit' : ''}`} onPointerEnter={() => onLit(group)}>
            <rect className="bar" x={right - length} y={at + 1} width={length} height={Math.max(1, tall - 2)} rx={2} />
            <rect className="hit" x={left} y={at} width={CARD} height={tall} />
            {named && group === lit && <text className="count range" x={left - 10 - (isByButtons ? CONTROLS.inset + CONTROLS.width : 0)} y={at + tall / 2 + 5} textAnchor="end">{text}</text>}
          </g>
        )
      })}
      <text x={right} y={top - 13} textAnchor="end"><tspan className="count">{total('up')}</tspan> up</text>
      <text x={right} y={height - top + 23} textAnchor="end"><tspan className="count">{total('down')}</tspan> down</text>
    </g>
  )
}

/** The Market map: every subnet by its 30d change across and the chosen change up. It flies to the `pointed` one. */
export function MarketMap({ placed, axis, pointed, post, edge }: Props) {
  const svg = useRef<SVGSVGElement>(null)
  const [size, setSize] = useState<Size>()
  const [view, setView] = useState<View>(() => viewOf(post ?? 'all'))
  const [hovered, setHovered] = useDelayed<number>()
  const watchlist = useWatchlist()
  const isWatched = post ? never : watchlist.isWatched
  const [picked, setPicked] = useState<Group>()
  const groups = useMemo(() => edge && grouped(edge), [edge])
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
      // PROTOTYPE (issue 129): map px, also when the page is zoomed for a large screen.
      const scale = element.currentCSSZoom ?? 1
      const corner = element.getBoundingClientRect()
      setView((from) => zoomed(from, factor, (event.clientX - corner.left) / scale, (event.clientY - corner.top) / scale, size))
    }
    element.addEventListener('wheel', onWheel, { passive: false })
    return () => element.removeEventListener('wheel', onWheel)
  }, [size, takeOver])

  const drag = useDrag(size, takeView, svg)
  const pressedOn = useRef<number>(undefined)
  const map = useMemo(
    () => size && layout(placed, size, view, AXES[axis].title, { isListed: (subnet) => inPassLists(subnet) || isWatched(subnet), post }),
    [placed, size, view, axis, isWatched, post],
  )
  const shown = hovered ?? pointed ?? focused
  const isInside = ({ x, y }: Mark) => size !== undefined && x > 0 && x < size.width && y > 0 && y < size.height
  const tip = map?.marks.find((mark) => mark.netuid === shown && isInside(mark))

  const isDim = (netuid: number) => picked !== undefined && !picked.members.some((one) => one.netuid === netuid)

  const target = map?.marks.find((mark) => mark.netuid === pointed)
  const flyTo = useEffectEvent(() => {
    if (target && size) {
      before.current ??= view
      fly(centredOn(target, view, Math.max(view.zoom, FLY_ZOOM), size))
    } else if (before.current) {
      // It is forgotten on arrival only: a flight that starts on the way back returns there too.
      fly(before.current, () => (before.current = undefined))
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
            {/* PROTOTYPE (issue 129): a ground for each quadrant. */}
            <g className="grounds">
              <rect className="turning-up" x={map.centre.x - 6000} y={map.centre.y - 6000} width={6000} height={6000} />
              <rect className="strong" x={map.centre.x} y={map.centre.y - 6000} width={6000} height={6000} />
              <rect className="weak" x={map.centre.x - 6000} y={map.centre.y} width={6000} height={6000} />
              <rect className="turning-down" x={map.centre.x} y={map.centre.y} width={6000} height={6000} />
            </g>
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
              {!post && map.heldLines.map(({ netuid, by, x1, y1, x2, y2 }) => (
                <g key={`${netuid}${by}`} className={netuid === shown ? `${by} shown` : by} data-netuid={netuid}>
                  <line x1={x1} y1={y1} x2={x2} y2={y2} />
                  <circle cx={x2} cy={y2} r={3} />
                </g>
              ))}
            </g>
            {groups && <Edge groups={groups} left={size.width} height={size.height} lit={picked ?? groups.find(({ members }) => members.some(({ netuid }) => netuid === (hovered ?? pointed)))} named={picked !== undefined} onLit={setPicked} />}
            <g className="marks">
              {map.marks.map((mark) => (
                <g key={mark.netuid} className={isDim(mark.netuid) ? 'dim' : undefined} transform={`translate(${mark.x.toFixed(1)} ${mark.y.toFixed(1)})`}>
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
                    <RedSignals mark={mark} />
                    {mark.pin && <path className="pin" d={ARROWS[mark.pin](mark.r + 4)} />}
                  </a>
                </g>
              ))}
            </g>
            <g className="labels">
              {map.labels.map(({ netuid, text, x, y, anchor }) => (
                <text key={netuid} className={isDim(netuid) ? 'dim' : undefined} x={x} y={y} textAnchor={anchor}>
                  {text}
                </text>
              ))}
            </g>
          </>
        )}
      </svg>
      {tip && size && <Tip mark={tip} axis={axis} size={size} onHold={setHovered} />}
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
const redsOf = ({ subnet }: Mark) => subnet.red_signals?.length ?? 0

/** One of the lists that come with the pass names it. */
const inPassLists = ({ turning_points, red_signals, changes }: Subnet) =>
  [turning_points, red_signals, changes].some((entries) => entries?.length)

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

/** An amber ring, and how many Red signals the subnet has. */
function RedSignals({ mark }: { mark: Mark }) {
  const count = redsOf(mark)
  if (!count) return null
  // At the top right, or across from there when the arrow of a pinned mark is in the way.
  const side = mark.pin === 'up' || mark.pin === 'right' ? -1 : 1
  const at = side * ((mark.r + 2) * Math.SQRT1_2 + 2)
  return (
    <g className="reds">
      <circle className="ring" r={mark.r + 2} />
      <g transform={`translate(${at.toFixed(1)} ${(-at).toFixed(1)})`}>
        <circle className="count" r={5.5} />
        <text dy="0.36em">{count}</text>
      </g>
    </g>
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
        <p key={held.by} className={held.by}>
          {heldText(held)}
        </p>
      ))}
      {redsOf(mark) > 0 && <p className="red">{mark.subnet.red_signals!.map(({ label }) => label).join(', ')}</p>}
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
