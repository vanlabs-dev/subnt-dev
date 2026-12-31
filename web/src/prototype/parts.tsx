// PROTOTYPE, throwaway (issue 124). Small parts that the three variants share. Each variant has its own layout.
import { useMemo, useRef, useState, type ReactNode } from 'react'
import { AxisChoice } from '../AxisChoice.tsx'
import { useDelayed } from '../delay.ts'
import { direction, signed, utcMinute } from '../format.ts'
import { Link } from '../Link.tsx'
import { MarketMap } from '../MarketMap.tsx'
import { AXES } from '../market.ts'
import { logoUrl } from '../pass.ts'
import { Star } from '../Star.tsx'
import { useUpAxis } from '../useUpAxis.ts'
import { go, viewUrl } from '../url.ts'
import { useWatchlist } from '../watchlist.ts'
import type { Listed, Look, Reason } from './days.ts'

export const SHOWN = 6
const HOUR = 3_600_000
const DAY = 24 * HOUR
export const keyOf = ({ subnet }: Listed) => `${subnet.netuid}-${subnet.registered_at}`

/** The mouse rests on an item, and the map flies to it. As in Screener.tsx. */
export function usePointing() {
  const [pointed, setPointed] = useDelayed<number>()
  const over = useRef<number>(undefined)
  const on = (netuid?: number) => ({
    onPointerEnter: () => {
      over.current = netuid
      setPointed(netuid, 110)
    },
    onPointerLeave: () => {
      if (over.current !== netuid) return
      over.current = undefined
      setPointed(undefined, 320)
    },
  })
  return { pointed, on }
}
export type On = ReturnType<typeof usePointing>['on']

export function useStarred({ all, pass }: Look) {
  const { isWatched, watched } = useWatchlist()
  return { count: watched(pass.subnets ?? []).length, changed: all.filter(({ subnet }) => isWatched(subnet)) }
}

/** Prices as a line. The last 24 hours are in colour, and the band is the subnet's Usual move round its price 24 hours ago. */
export function MoveChart({ item, now, hours, height, fillTo }: { item: Listed; now: number; hours: number; height: number; fillTo?: 'floor' | 'start' }) {
  const { points, from, usual, move } = item
  const start = now - hours * HOUR
  const inside = points.filter(({ time }) => time >= start - HOUR)
  if (inside.length < 2) return <p className="no-chart">No price history yet</p>
  const prices = inside.map(({ price }) => price)
  const band = from && usual ? { high: from * (1 + usual / 100), low: from * (1 - usual / 100) } : undefined
  const low = Math.min(...prices, band?.low ?? Infinity)
  const high = Math.max(...prices, band?.high ?? -Infinity)
  const x = (time: number) => ((time - start) / (hours * HOUR)) * 1000
  const y = (price: number) => 3 + (1 - (price - low) / (high - low || 1)) * (height - 6)
  const line = (part: typeof inside) => part.map(({ time, price }) => `${x(time).toFixed(1)},${y(price).toFixed(1)}`).join(' ')
  const cut = now - DAY - HOUR / 2
  const recent = inside.filter(({ time }) => time >= cut)
  const older = inside.slice(0, inside.length - recent.length + 1)
  // The area runs to the chart's floor, or to the price 24 hours ago.
  const base = fillTo === 'start' && from ? y(from) : height
  const isUp = (move ?? 0) >= 0
  return (
    <svg className="move-chart" viewBox={`0 0 1000 ${height}`} preserveAspectRatio="none" height={height} role="img" aria-label={`Price, ${hours === 24 ? '24 hours' : '7 days'}`}>
      {fillTo && recent.length > 1 && (
        <polygon className="area" points={`${x(recent[0].time)},${base} ${line(recent)} ${x(recent.at(-1)!.time)},${base}`} fill={isUp ? 'var(--fill-up)' : 'var(--fill-down)'} />
      )}
      {band && <rect className="usual" x={Math.max(0, x(now - DAY))} width={1000 - Math.max(0, x(now - DAY))} y={y(band.high)} height={Math.max(1, y(band.low) - y(band.high))} />}
      {from && <line className="from" x1={Math.max(0, x(now - DAY))} x2={1000} y1={y(from)} y2={y(from)} />}
      {older.length > 1 && <polyline points={line(older)} stroke="var(--older, var(--faint))" />}
      <polyline points={line(recent)} stroke={isUp ? 'var(--line-up, var(--up))' : 'var(--line-down, var(--down))'} />
    </svg>
  )
}

export const ReasonText = ({ kind, label, detail }: Reason) => (
  <span className={`reason ${kind}`}>
    <b>{label}</b>
    {detail && ` ${detail}`}
  </span>
)

export const Move = ({ item: { move, times } }: { item: Listed }) => (
  <div className="move">
    <b className={direction(move)}>{move === undefined ? 'No 24h price' : signed(move)}</b>
    <small>{times === undefined ? 'no usual move yet' : `${times < 10 ? times.toFixed(1) : times.toFixed(0)}× usual`}</small>
  </div>
)

export const Name = ({ item: { subnet, tag } }: { item: Listed }) => (
  <div className="name">
    <Link href={`/sn/${subnet.netuid}`}>{subnet.name || `SN${subnet.netuid}`}</Link>
    <small>SN{subnet.netuid}</small>
    {tag && <span className="tag">{tag}</span>}
  </div>
)

export function Logo({ item: { subnet } }: { item: Listed }) {
  const [failed, setFailed] = useState(false)
  const url = logoUrl(subnet)
  if (!url || failed) return <span className="tile-logo">{subnet.netuid}</span>
  return <img className="tile-logo" src={url} alt="" onError={() => setFailed(true)} />
}

export const ItemStar = ({ item }: { item: Listed }) => <Star subnet={item.subnet} />

/** What the list is, its count and its published order. */
export function Head({ look, children }: { look: Look; children?: ReactNode }) {
  const { main, since } = look
  return (
    <header className="look-head">
      <h1>
        {since === undefined || !main.length ? 'Last 24 hours' : `${main.length} ${main.length === 1 ? 'subnet' : 'subnets'} changed in the last 24 hours`}
      </h1>
      <details>
        <summary>{since === undefined ? 'What is listed' : `Since ${utcMinute(new Date(since).toISOString()).slice(5)}. Why these?`}</summary>
        <div className="rules">
          <p>Owner changes and new Red signals come first. Then the rest. In each group, the largest move against that subnet’s usual day is on top.</p>
          <p>A subnet is listed for: an owner change, a new or cleared Red signal, a price move of 5% or more that is also 3 times its usual day, net lending of 5% of its Pool, a new Turning point, or its registration. Pools under 1,000 TAO are left out.</p>
          <p>The band on a chart is the subnet’s usual day: its median daily move over 30 days.</p>
        </div>
      </details>
      {children}
    </header>
  )
}

/** What replaces the list when it is empty. */
export function Empty({ look }: { look: Look }) {
  if (look.since === undefined) return <p className="empty">There is no pass from about 24 hours ago, so this page cannot say what changed.</p>
  if (look.main.length === 0) return <p className="empty">No subnet met the rules in the last 24 hours.</p>
  return null
}

export const NewsLine = ({ look: { news } }: { look: Look }) =>
  news.length > 0 && (
    <p className="news">
      <b>Network</b>
      {news.map(({ text, detail, time }) => (
        <span key={text}>
          {text} {detail} <small>{new Date(time).toISOString().slice(11, 16)}</small>
        </span>
      ))}
    </p>
  )

export const NoneStarred = ({ count }: { count: number }) => (
  <p className="none-starred">{count === 1 ? 'Your starred subnet did not change' : `None of your ${count} starred subnets changed`}</p>
)

export const More = ({ total, open, onToggle }: { total: number; open: boolean; onToggle: () => void }) =>
  total > SHOWN && (
    <button type="button" className="more" aria-expanded={open} onClick={onToggle}>
      {open ? 'Show the first 6' : `${total - SHOWN} more`}
    </button>
  )

/** Search, and the way to the current lists. What happens to them is still open. */
export const Find = () => (
  <form
    className="find"
    role="search"
    onSubmit={(event) => {
      event.preventDefault()
      go(viewUrl('lists', { find: String(new FormData(event.currentTarget).get('find')) }))
    }}
  >
    <input type="search" name="find" aria-label="Search subnets by name or netuid" placeholder="Search name or netuid" />
    <Link className="quiet" href={viewUrl('all')}>All subnets</Link>
    <Link className="quiet" href={viewUrl('lists')}>All lists</Link>
  </form>
)

export function MapPane({ look, pointed, picker = true, edge }: { look: Look; pointed?: number; picker?: boolean; edge?: boolean }) {
  const { axis, has, pick, placed } = useUpAxis(look.pass.subnets ?? [])
  const moved = useMemo(
    () => (look.pass.subnets ?? []).flatMap(({ netuid, figures }) => {
      const up = figures?.[AXES[axis].up]?.value
      return netuid === undefined || up == null ? [] : [{ netuid, up }]
    }),
    [look.pass, axis],
  )
  return (
    <div className="map-pane">
      {picker && (
        <div className="strip">
          <AxisChoice axis={axis} has={has} onPick={pick} />
        </div>
      )}
      <MarketMap placed={placed} axis={axis} pointed={pointed} edge={edge ? moved : undefined} />
    </div>
  )
}
