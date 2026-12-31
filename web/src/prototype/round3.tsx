// PROTOTYPE, throwaway (issue 129, round 3). Three layouts with one focal point each. They share data, not structure.
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { direction, signed } from '../format.ts'
import { Link } from '../Link.tsx'
import type { Listed, Look, Reason } from './days.ts'
import { Empty, Find, Head, ItemStar, keyOf, Logo, MapPane, MoveChart, NewsLine, ReasonText, SHOWN, usePointing, useStarred } from './parts.tsx'

const HOUR = 3_600_000
export const nameOf = ({ subnet }: Listed) => subnet.name || `SN${subnet.netuid}`
export const clock = (time: number) => new Date(time).toISOString().slice(11, 16)
export const timesText = ({ times }: Listed) => (times === undefined ? 'no usual move yet' : `${times < 10 ? times.toFixed(1) : times.toFixed(0)}× its usual day`)

export function Starred({ look }: { look: Look }) {
  const { count, changed } = useStarred(look)
  if (!count || look.since === undefined) return null
  return (
    <p className="r3-starred">
      <span>{changed.length ? `Starred, ${changed.length} of ${count} changed` : `None of your ${count} starred subnets changed`}</span>
      {changed.map((item) => (
        <Link key={keyOf(item)} href={`/sn/${item.subnet.netuid}`}>
          {nameOf(item)} <b className={direction(item.move)}>{signed(item.move)}</b>
        </Link>
      ))}
    </p>
  )
}

const More = ({ total, open, onToggle }: { total: number; open: boolean; onToggle: () => void }) =>
  total > SHOWN && (
    <button type="button" className="r3-more" aria-expanded={open} onClick={onToggle}>
      {open ? 'Show the first 6' : `${total - SHOWN} more`}
    </button>
  )

/** 1. The Market map is the ground of the whole window. The list lies on it, and the open item is the largest thing in it. */
export function MapFloor({ look }: { look: Look }) {
  const [more, setMore] = useState(false)
  const [picked, setPicked] = useState<string>()
  const { pointed, on } = usePointing()
  const shown = more ? look.main : look.main.slice(0, SHOWN)
  const open = shown.find((item) => keyOf(item) === picked) ?? shown[0]
  return (
    <main className="look r3 floor">
      <MapPane look={look} pointed={pointed ?? (picked ? open?.subnet.netuid ?? undefined : undefined)} />
      <section className="sheet">
        <Head look={look} />
        <NewsLine look={look} />
        <Starred look={look} />
        <Empty look={look} />
        <ul>
          {shown.map((item) =>
            item === open ? (
              <li key={keyOf(item)} className="open" {...on(item.subnet.netuid)}>
                <div className="line">
                  <Logo item={item} />
                  <Link href={`/sn/${item.subnet.netuid}`}>{nameOf(item)}</Link>
                  <ItemStar item={item} />
                </div>
                <p className="big">
                  <b className={direction(item.move)}>{signed(item.move)}</b> <span>{timesText(item)}</span>
                </p>
                <MoveChart item={item} now={look.now} hours={24} height={96} fillTo="start" />
                {item.reasons.map((reason) => <ReasonText key={reason.label} {...reason} />)}
                {item.tag && <span className="reason">{item.tag}</span>}
              </li>
            ) : (
              <li key={keyOf(item)} {...on(item.subnet.netuid)}>
                <button type="button" className="line" onClick={() => setPicked(keyOf(item))}>
                  <Logo item={item} />
                  <span className="who">
                    <strong>{nameOf(item)}</strong>
                    <ReasonText {...item.reasons[0]} detail={undefined} />
                  </span>
                  <MoveChart item={item} now={look.now} hours={24} height={28} />
                  <b className={direction(item.move)}>{signed(item.move)}</b>
                </button>
              </li>
            ),
          )}
        </ul>
        <More total={look.main.length} open={more} onToggle={() => setMore(!more)} />
        <Find />
      </section>
    </main>
  )
}

type Event = Reason & { at: number }

/** 2. One subnet fills the page. Its figure takes the corner that its own price leaves empty. */
export function OneAtATime({ look }: { look: Look }) {
  const [more, setMore] = useState(false)
  const [picked, setPicked] = useState<string>()
  const { pointed, on } = usePointing()
  const shown = more ? look.main : look.main.slice(0, SHOWN)
  const item = shown.find((one) => keyOf(one) === picked) ?? shown[0]
  const onKey = (event: KeyboardEvent) => {
    const by = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0
    if (!by) return
    event.preventDefault()
    const buttons = [...event.currentTarget.querySelectorAll('button')]
    const next = buttons[Math.min(Math.max(buttons.indexOf(event.target as HTMLButtonElement) + by, 0), buttons.length - 1)]
    next.focus()
    next.click()
  }
  return (
    <main className="look r3 record">
      <NewsLine look={look} />
      <Empty look={look} />
      {item && (
        <div className="stage">
          <Record item={item} now={look.now} />
          <nav aria-label="Subnets that changed">
            <Head look={look} />
            <ul onKeyDown={onKey}>
              {shown.map((one) => (
                <li key={keyOf(one)}>
                  <button type="button" aria-current={one === item} onClick={() => setPicked(keyOf(one))}>
                    <Logo item={one} />
                    <span className="who">
                      <strong>{nameOf(one)}</strong>
                      <ReasonText {...one.reasons[0]} detail={undefined} />
                    </span>
                    <b className={direction(one.move)}>{signed(one.move)}</b>
                  </button>
                </li>
              ))}
            </ul>
            <More total={look.main.length} open={more} onToggle={() => setMore(!more)} />
            <Starred look={look} />
          </nav>
        </div>
      )}
      <div className="under" {...on(item?.subnet.netuid ?? undefined)}>
        <Find />
      </div>
      <MapPane look={look} pointed={pointed} />
    </main>
  )
}

export function Record({ item, now, tall: TALL = 400, figure: FIGURE = 214 }: { item: Listed; now: number; tall?: number; figure?: number }) {
  const { from, usual, move = 0 } = item
  const start = now - 24 * HOUR
  const points = item.points.filter(({ time }) => time >= start - HOUR / 2)
  const prices = points.map(({ price }) => price)
  const band = from && usual ? from * (usual / 100) : 0
  const low = Math.min(...prices, from ? from - band : Infinity)
  const high = Math.max(...prices, from ? from + band : 0)
  const x = (time: number) => Math.min(100, Math.max(0, ((time - start) / (24 * HOUR)) * 100))
  const share = (price: number) => 1 - (price - low) / (high - low || 1)
  // The figure takes the corner the line leaves free on the left. With none, the chart moves down for it.
  const left = points.filter(({ time }) => x(time) < 66).map(({ price }) => 24 + share(price) * (TALL - 48))
  const place = Math.min(...left) > FIGURE ? 'top' : Math.max(...left) < TALL - FIGURE ? 'bottom' : 'above'
  const roof = place === 'above' ? FIGURE + 10 : 24
  const y = (price: number) => roof + share(price) * (TALL - 24 - roof)
  const line = points.map(({ time, price }) => `${x(time)},${y(price)}`).join(' ')
  const at = (time: number) => points.reduce((best, one) => (Math.abs(one.time - time) < Math.abs(best.time - time) ? one : best), points[0])
  const events: Event[] = item.reasons
    .flatMap((reason) => (reason.hoursAgo === undefined ? [] : [{ ...reason, at: now - reason.hoursAgo * HOUR }]))
    .sort((a, b) => a.at - b.at)
  const rose = move >= 0
  return (
    <article className="one" style={{ '--tall': `${TALL}px` } as object}>
      <header>
        <Logo item={item} />
        <h2><Link href={`/sn/${item.subnet.netuid}`}>{nameOf(item)}</Link></h2>
        <ItemStar item={item} />
        {item.tag && <span>{item.tag}</span>}
      </header>
      <div className="plot">
        <p className={`figure ${place}`}>
          <b className={direction(move)}>{signed(item.move)}</b>
          <span>in 24 hours, {timesText(item)}</span>
        </p>
        {points.length > 1 && (
          <svg viewBox={`0 0 100 ${TALL}`} preserveAspectRatio="none" height={TALL} role="img" aria-label="Price, 24 hours">
            {from && <polygon points={`${x(points[0].time)},${y(from)} ${line} 100,${y(from)}`} fill={rose ? 'var(--fill-up)' : 'var(--fill-down)'} />}
            {from && usual && <rect className="usual" width={100} y={y(from * (1 + usual / 100))} height={Math.max(2, y(from * (1 - usual / 100)) - y(from * (1 + usual / 100)))} />}
            <polyline points={line} stroke={rose ? 'var(--up)' : 'var(--down)'} />
          </svg>
        )}
        {events.map((event, i) => {
          const near = at(event.at)
          return (
            <div key={event.label} className={`event ${event.kind} ${x(event.at) > 45 ? 'left' : 'right'}`} style={{ left: `${x(event.at)}%`, top: y(near.price), height: TALL + 34 + i * 26 - y(near.price) }}>
              <p><time>{clock(event.at)}</time> <ReasonText {...event} /></p>
            </div>
          )
        })}
      </div>
      <p className="clock-row" style={{ marginBottom: events.length * 26 + 14 }}>
        {[24, 18, 12, 6, 0].map((ago) => <span key={ago}>{ago ? clock(now - ago * HOUR) : 'now'}</span>)}
      </p>
    </article>
  )
}

const CHART = 500
const GUTTER = 48
const ROW = 25

/** 3. Every changed subnet on one scale, from the price 24 hours ago. The name sits where its line ends. */
export function OneChart({ look }: { look: Look }) {
  const { pointed, on } = usePointing()
  const [picked, setPicked] = useState<number>()
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  useEffect(() => {
    const observer = new ResizeObserver(([{ contentRect }]) => setWidth(contentRect.width))
    if (box.current) observer.observe(box.current)
    return () => observer.disconnect()
  }, [])

  const start = look.now - 24 * HOUR
  const lines = look.main.flatMap((item) => {
    if (!item.from) return []
    const steps = item.points.filter(({ time }) => time > start + HOUR / 4).map(({ time, price }) => ({ time, by: (price / item.from! - 1) * 100 }))
    return [{ item, steps: [{ time: start, by: 0 }, ...steps] }]
  })
  const lead = lines.find(({ item }) => item.subnet.netuid === (pointed ?? picked)) ?? lines[0]
  const all = lines.flatMap(({ steps }) => steps.map(({ by }) => by))
  const low = Math.min(-5, ...all)
  const high = Math.max(5, ...all)
  const names = width < 900 ? 200 : 330
  const plot = Math.max(GUTTER, width - names - 34)
  const x = (time: number) => GUTTER + ((time - start) / (24 * HOUR)) * (plot - GUTTER)
  const y = (by: number) => 20 + ((high - by) / (high - low)) * (CHART - 48)
  const step = high - low > 60 ? 20 : 10
  const ticks = Array.from({ length: 21 }, (_, i) => (i - 10) * step).filter((tick) => tick >= low && tick <= high)
  const path = (steps: { time: number; by: number }[]) => steps.map(({ time, by }) => `${x(time).toFixed(1)},${y(by).toFixed(1)}`).join(' ')

  // Each name wants the height of its line's end. Down from the top they give way, then back up from the floor.
  const ends = lines.map((line) => ({ ...line, end: y(line.steps.at(-1)!.by), row: 0 })).sort((a, b) => a.end - b.end)
  ends.forEach((one, i) => (one.row = Math.max(one.end, i ? ends[i - 1].row + ROW : ROW / 2)))
  for (let i = ends.length - 1; i >= 0; i--) ends[i].row = Math.min(ends[i].row, i === ends.length - 1 ? CHART - ROW / 2 : ends[i + 1].row - ROW)

  return (
    <main className="look r3 onechart">
      <NewsLine look={look} />
      <div className="intro">
        <Head look={look} />
        <Starred look={look} />
        <Find />
      </div>
      <Empty look={look} />
      {lead && (
        <div className="headline">
          <div>
            <h2><Logo item={lead.item} /><Link href={`/sn/${lead.item.subnet.netuid}`}>{nameOf(lead.item)}</Link></h2>
            <p className="huge"><b className={direction(lead.item.move)}>{signed(lead.item.move)}</b></p>
          </div>
          <div className="why">
            <p>{timesText(lead.item)}{lead.item.tag && `. ${lead.item.tag}`}</p>
            {lead.item.reasons.map((reason) => <ReasonText key={reason.label} {...reason} />)}
          </div>
        </div>
      )}
      {lead && (
        <div className="all" ref={box} style={{ height: CHART }}>
          {width > 0 && (
            <>
              <svg width={width} height={CHART} role="img" aria-label="Price change of every listed subnet over 24 hours">
                {ticks.map((tick) => (
                  <g key={tick} className={tick ? 'tick' : 'tick zero'}>
                    <line x1={GUTTER} x2={plot} y1={y(tick)} y2={y(tick)} />
                    <text x={GUTTER - 10} y={y(tick) + 4} textAnchor="end">{tick ? `${tick > 0 ? '+' : '−'}${Math.abs(tick)}%` : '0%'}</text>
                  </g>
                ))}
                <g className="tick">
                  <text x={GUTTER} y={CHART - 1}>{clock(start)}, 24 hours ago</text>
                  <text x={plot} y={CHART - 1} textAnchor="end">now</text>
                </g>
                {ends.filter(({ item }) => item !== lead.item).map(({ item, steps, end, row }) => (
                  <g key={keyOf(item)} className="rest">
                    <polyline points={path(steps)} />
                    <polyline className="lead-in" points={`${plot},${end} ${plot + 12},${end} ${plot + 24},${row} ${plot + 32},${row}`} />
                  </g>
                ))}
                <g className={`main ${direction(lead.item.move) ?? ''}`}>
                  <polygon points={`${GUTTER},${y(0)} ${path(lead.steps)} ${plot},${y(0)}`} />
                  <polyline points={path(lead.steps)} />
                  {ends.filter(({ item }) => item === lead.item).map(({ item, end, row }) => (
                    <g key={keyOf(item)}>
                      <polyline className="lead-in" points={`${plot},${end} ${plot + 12},${end} ${plot + 24},${row} ${plot + 32},${row}`} />
                      <circle cx={plot} cy={end} r={5} />
                    </g>
                  ))}
                </g>
              </svg>
              <ul style={{ left: plot + 36, width: names - 2 }}>
                {ends.map(({ item, row }) => (
                  <li key={keyOf(item)} className={item === lead.item ? 'on' : ''} style={{ top: row - ROW / 2, height: ROW }} {...on(item.subnet.netuid)}>
                    <button type="button" onClick={() => setPicked(item.subnet.netuid ?? undefined)}>
                      <Logo item={item} />
                      <strong>{nameOf(item)}</strong>
                      <b className={direction(item.move)}>{signed(item.move)}</b>
                      <ReasonText {...item.reasons[0]} detail={undefined} />
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
      <MapPane look={look} pointed={pointed} />
    </main>
  )
}
