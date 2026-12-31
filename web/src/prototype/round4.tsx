// PROTOTYPE, throwaway (issue 129, round 4). Map floor, with every line in one chart that flips to the open subnet,
// a post view to screenshot, and one scale for a laptop and a 4K screen.
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { direction, signed, utcMinute } from '../format.ts'
import { Link } from '../Link.tsx'
import type { Listed, Look } from './days.ts'
import { Empty, Find, Head, ItemStar, keyOf, Logo, MapPane, NewsLine, ReasonText, SHOWN, usePointing } from './parts.tsx'
import { clock, nameOf, Record, Starred, timesText } from './round3.tsx'

const HOUR = 3_600_000

/** The page is drawn for about 1680 x 1000. A larger window gets the same page, larger. A smaller one is not shrunk. */
const scaleOf = () => Math.min(2.4, Math.max(1, Math.min(innerWidth / 1680, innerHeight / 1000)))

function useScale() {
  const sizeOf = () => ({ scale: scaleOf(), chart: { width: innerWidth < 1440 ? 390 : 458, height: innerHeight <= 800 ? 122 : 150 } })
  const [size, setSize] = useState(sizeOf)
  useLayoutEffect(() => {
    const root = document.documentElement
    const onResize = () => {
      setSize(sizeOf())
      root.style.setProperty('--scale', String(scaleOf()))
    }
    onResize()
    addEventListener('resize', onResize)
    return () => {
      removeEventListener('resize', onResize)
      root.style.removeProperty('--scale')
    }
  }, [])
  return size
}

export function Merged({ look }: { look: Look }) {
  const { scale, chart } = useScale()
  const [more, setMore] = useState(false)
  const [picked, setPicked] = useState<string>()
  const [posting, setPosting] = useState(false)
  const { pointed, on } = usePointing()
  const shown = more ? look.main : look.main.slice(0, SHOWN)
  const lead = shown.find(({ subnet }) => pointed !== undefined && subnet.netuid === pointed) ?? shown.find((item) => keyOf(item) === picked) ?? shown[0]
  // The list must not move under the pointer when the open subnet changes, so its reasons keep one height.
  const reasons = Math.max(0, ...shown.map((item) => item.reasons.length))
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
    <main className="look r3 floor merged">
      <MapPane look={look} pointed={pointed ?? (picked ? (lead?.subnet.netuid ?? undefined) : undefined)} />
      <section className="sheet">
        <Head look={look} />
        <NewsLine look={look} />
        <Starred look={look} />
        <Empty look={look} />
        {lead && (
          <div className="opened">
            <div className="title">
              <Logo item={lead} />
              <Link href={`/sn/${lead.subnet.netuid}`}>{nameOf(lead)}</Link>
              <ItemStar item={lead} />
              <b className={direction(lead.move)}>{signed(lead.move)}</b>
            </div>
            <div className="reasons" style={{ height: reasons * 20 }}>
              {lead.reasons.map((reason) => <ReasonText key={reason.label} {...reason} />)}
            </div>
            <Lines items={look.main} lead={lead} now={look.now} {...chart} />
            <p className="foot">
              <span>{timesText(lead)}{lead.tag && `. ${lead.tag}`}</span>
              <button type="button" onClick={() => setPosting(true)}>Post view</button>
            </p>
          </div>
        )}
        {shown.length > 0 && (
          <ul onKeyDown={onKey}>
            {shown.map((item) => (
              <li key={keyOf(item)} {...on(item.subnet.netuid)}>
                <button type="button" className="row" aria-current={item === lead} onClick={() => setPicked(keyOf(item))}>
                  <Logo item={item} />
                  <strong>{nameOf(item)}</strong>
                  <ReasonText {...item.reasons[0]} detail={undefined} />
                  <b className={direction(item.move)}>{signed(item.move)}</b>
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="end">
          {look.main.length > SHOWN && (
            <button type="button" className="r3-more" aria-expanded={more} onClick={() => setMore(!more)}>
              {more ? 'First 6' : `${look.main.length - SHOWN} more`}
            </button>
          )}
          <Find />
        </div>
      </section>
      {posting && lead && <Post look={look} lead={lead} scale={scale} onClose={() => setPosting(false)} />}
    </main>
  )
}

type LinesProps = { items: Listed[]; lead: Listed; now: number; width: number; height: number; names?: number }

/** Every changed subnet from its price 24 hours ago, on one scale. The lead is in front, in colour. */
function Lines({ items, lead, now, width, height, names = 0 }: LinesProps) {
  const row = 27
  const start = now - 24 * HOUR
  const lines = items.flatMap((item) =>
    item.from
      ? [{ item, steps: [{ time: start, by: 0 }, ...item.points.filter(({ time }) => time > start + HOUR / 4).map(({ time, price }) => ({ time, by: (price / item.from! - 1) * 100 }))] }]
      : [],
  )
  const all = lines.flatMap(({ steps }) => steps.map(({ by }) => by))
  const [low, high] = [Math.min(-5, ...all), Math.max(5, ...all)]
  const gutter = 44
  const right = names ? width - names - 34 : width - 8
  const x = (time: number) => gutter + ((time - start) / (24 * HOUR)) * (right - gutter)
  const y = (by: number) => 10 + ((high - by) / (high - low)) * (height - 34)
  const step = high - low > (names ? 60 : 30) ? 20 : 10
  const ticks = Array.from({ length: 21 }, (_, i) => (i - 10) * step).filter((tick) => tick >= low && tick <= high)
  const path = (steps: { time: number; by: number }[]) => steps.map(({ time, by }) => `${x(time).toFixed(1)},${y(by).toFixed(1)}`).join(' ')
  const ends = lines.map((line) => ({ ...line, end: y(line.steps.at(-1)!.by), row: 0 })).sort((a, b) => a.end - b.end)
  ends.forEach((one, i) => (one.row = Math.max(one.end, i ? ends[i - 1].row + row : row / 2)))
  for (let i = ends.length - 1; i >= 0; i--) ends[i].row = Math.min(ends[i].row, i === ends.length - 1 ? height - row / 2 : ends[i + 1].row - row)
  const front = lines.find(({ item }) => item === lead)
  const leader = (one: { end: number; row: number }) =>
    names > 0 && <polyline className="lead-in" points={`${right},${one.end} ${right + 10},${one.end} ${right + 22},${one.row} ${right + 30},${one.row}`} />
  return (
    <div className="lines" style={{ aspectRatio: names ? undefined : `${width} / ${height}`, height: names ? height : undefined }}>
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`Price change over 24 hours, ${nameOf(lead)} in front of the other listed subnets`}>
        {ticks.map((tick) => (
          <g key={tick} className={tick ? 'tick' : 'tick zero'}>
            <line x1={gutter} x2={right} y1={y(tick)} y2={y(tick)} />
            <text x={gutter - 8} y={y(tick) + 4} textAnchor="end">{tick > 0 ? '+' : tick ? '−' : ''}{Math.abs(tick)}%</text>
          </g>
        ))}
        <g className="tick">
          <text x={gutter} y={height - 4}>{clock(start)}</text>
          <text x={right} y={height - 4} textAnchor="end">now</text>
        </g>
        {ends.filter(({ item }) => item !== lead).map((one) => (
          <g key={keyOf(one.item)} className="rest"><polyline points={path(one.steps)} />{leader(one)}</g>
        ))}
        {front && (
          <g className={`main ${direction(lead.move) ?? ''}`}>
            <polygon points={`${gutter},${y(0)} ${path(front.steps)} ${right},${y(0)}`} />
            <polyline points={path(front.steps)} />
            {leader(ends.find(({ item }) => item === lead)!)}
            <circle cx={right} cy={y(front.steps.at(-1)!.by)} r={4} />
          </g>
        )}
      </svg>
      {names > 0 && ends.map(({ item, row: at }) => (
        <p key={keyOf(item)} className={item === lead ? 'end-name on' : 'end-name'} style={{ left: right + 36, top: at - row / 2, height: row }}>
          <Logo item={item} /> <strong>{nameOf(item)}</strong> <b className={direction(item.move)}>{signed(item.move)}</b>
        </p>
      ))}
    </div>
  )
}

const CARD = { width: 1200, height: 675 }

/** A clean 16:9 frame to screenshot. The controls are outside it. */
function Post({ look, lead, scale, onClose }: { look: Look; lead: Listed; scale: number; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [all, setAll] = useState(false)
  useEffect(() => dialog.current!.showModal(), [])
  // The frame takes the largest size that fits the window. The page's own scale is already on it.
  const fit = Math.min((innerWidth - 48) / CARD.width, (innerHeight - 120) / CARD.height, 2) / scale
  const count = look.main.length
  return (
    <dialog ref={dialog} className="r4-post" aria-label="Post view" onClose={onClose} onClick={(event) => event.target === dialog.current && dialog.current!.close()}>
      <div className="card" data-way={all ? undefined : direction(lead.move)} style={{ ...CARD, zoom: fit }}>
        {all ? (
          <>
            <h2>{count} {count === 1 ? 'subnet' : 'subnets'} changed in the last 24 hours</h2>
            <Lines items={look.main} lead={lead} now={look.now} width={CARD.width - 96} height={510} names={230} />
          </>
        ) : (
          <Record item={lead} now={look.now} tall={440 - lead.reasons.length * 26} figure={130} />
        )}
        <footer><span>{utcMinute(new Date(look.now).toISOString())}</span><strong>subnt.dev</strong></footer>
      </div>
      <div className="bar">
        <button type="button" aria-pressed={!all} onClick={() => setAll(false)}>{nameOf(lead)}</button>
        <button type="button" aria-pressed={all} onClick={() => setAll(true)}>All {count} together</button>
        <button type="button" onClick={() => dialog.current!.close()}>Close</button>
        <span>Prototype: most event times are placeholders. Do not post yet.</span>
      </div>
    </dialog>
  )
}
