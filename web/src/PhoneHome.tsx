import { useMemo, useRef, useState } from 'react'
import { AxisChoice } from './AxisChoice.tsx'
import { changedIn, changedSubnets } from './changed.ts'
import { Choice } from './Choice.tsx'
import { FigureValue } from './FigureValue.tsx'
import { signed } from './format.ts'
import { Link } from './Link.tsx'
import { AXES, quadrantOf, type Placed, type Quadrant, type UpAxis } from './market.ts'
import type { Pass, Subnet } from './pass.ts'
import { PhoneChanged } from './PhoneChanged.tsx'
import { showStart } from './scroll.ts'
import { ShareMap } from './Share.tsx'
import { Spark } from './Spark.tsx'
import { keepInHistory, kept, setQuery, viewUrl } from './url.ts'
import { useSwipe } from './useSwipe.ts'
import { useUpAxis } from './useUpAxis.ts'

const NONE: Subnet[] = []
type Page = 'Changed' | Quadrant
const PAGES: Page[] = ['Changed', 'Turning up', 'Strong', 'Turning down', 'Weak']

/** The Screener on a phone: Changed or one quadrant at a time, with no map. */
export function PhoneHome({ pass }: { pass: Pass }) {
  const { subnets = NONE } = pass
  const changed = useMemo(() => changedSubnets(pass), [pass])
  const { axis, has, pick, placed } = useUpAxis(subnets)
  const [page, setPage] = useState(() => {
    const asked = new URLSearchParams(location.search).get('quadrant')
    return PAGES.find((name) => name === asked) ?? PAGES[0]
  })
  // Kept over a swipe and over Back from a subnet.
  const [isOpen, setIsOpen] = useState(() => kept('isOpen') === true)
  const toggle = () => {
    keepInHistory('isOpen', !isOpen)
    setIsOpen(!isOpen)
  }
  const pinned = useRef<HTMLDivElement>(null)
  const inQuadrant = (name: Page) => placed.filter((mark) => quadrantOf(mark) === name)
  const rows = inQuadrant(page).sort((a, b) => Math.abs(b.up) - Math.abs(a.up))
  const unplaced = subnets.length - placed.length

  const show = (next: number, pane: HTMLElement) => {
    setQuery('quadrant', next === 0 ? undefined : PAGES[next])
    setPage(PAGES[next])
    showStart(pane, pinned.current!)
  }
  const swipe = useSwipe(PAGES.indexOf(page), PAGES.length, show)

  return (
    <main className="phone">
      <div ref={pinned} className="pinned">
        <Choice
          name="page"
          legend="Page"
          className="pages"
          value={page}
          onPick={(name) => swipe.turn(PAGES.indexOf(name))}
          options={PAGES.map((value) => ({
            value,
            label: (
              <>
                {value} <b>{value === 'Changed' ? changedIn(pass).count : inQuadrant(value).length}</b>
              </>
            ),
          }))}
        />
      </div>
      <div className="swiped" {...swipe.handlers}>
        <div ref={swipe.pane} className="pane">
          {page === 'Changed' ? (
            <PhoneChanged pass={pass} isOpen={isOpen} onToggle={toggle} />
          ) : (
            <>
              <div className="phone-strip">
                <AxisChoice axis={axis} has={has} onPick={pick} />
                <Link className="quiet" href={viewUrl('all')}>
                  All subnets
                </Link>
                <ShareMap placed={placed} changed={changed} axis={axis} time={pass.pass?.time} quadrant={page} />
              </div>
              <ul className="rows">
                {rows.map((mark) => (
                  <Row key={mark.netuid} mark={mark} axis={axis} />
                ))}
              </ul>
              {rows.length === 0 && <p>No subnet is here in this pass.</p>}
              {unplaced > 0 && (
                <p>
                  {unplaced} {unplaced === 1 ? 'subnet has' : 'subnets have'} no quadrant, because a change is missing. All
                  subnets lists them.
                </p>
              )}
            </>
          )}
        </div>
      </div>
    </main>
  )
}

function Row({ mark, axis }: { mark: Placed; axis: UpAxis }) {
  const { netuid, name, across, subnet } = mark
  const { figures, series } = subnet
  return (
    <li>
      <div>
        <Link href={`/sn/${netuid}`}>{name}</Link>
        <small>
          SN{netuid} · {AXES[axis].short.across} {signed(across)}
        </small>
      </div>
      <span className="badge">
        <FigureValue figure={figures?.[AXES[axis].up]} format={signed} />
      </span>
      <Spark label="Price" days={series?.daily?.alpha_price} now={figures?.alpha_price} />
    </li>
  )
}
