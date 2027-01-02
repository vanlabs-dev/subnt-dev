import { useMemo, useRef, useState } from 'react'
import { AxisChoice } from './AxisChoice.tsx'
import { changedSubnets } from './changed.ts'
import { Choice } from './Choice.tsx'
import { FigureValue } from './FigureValue.tsx'
import { signed } from './format.ts'
import { Link } from './Link.tsx'
import { AXES, quadrantOf, type Placed, type Quadrant, type UpAxis } from './market.ts'
import type { Pass, Subnet } from './pass.ts'
import { showStart } from './scroll.ts'
import { ShareMap } from './Share.tsx'
import { Spark } from './Spark.tsx'
import { setQuery, viewUrl } from './url.ts'
import { useSwipe } from './useSwipe.ts'
import { useUpAxis } from './useUpAxis.ts'

const NONE: Subnet[] = []
const QUADRANTS: Quadrant[] = ['Turning up', 'Strong', 'Turning down', 'Weak']

/** The Screener on a phone: one quadrant at a time, with no map. */
export function PhoneHome({ pass }: { pass: Pass }) {
  const { subnets = NONE } = pass
  const changed = useMemo(() => changedSubnets(pass), [pass])
  const { axis, has, pick, placed } = useUpAxis(subnets)
  const [quadrant, setQuadrant] = useState(() => {
    const asked = new URLSearchParams(location.search).get('quadrant')
    return QUADRANTS.find((name) => name === asked) ?? QUADRANTS[0]
  })
  const pinned = useRef<HTMLDivElement>(null)
  const inQuadrant = (name: Quadrant) => placed.filter((mark) => quadrantOf(mark) === name)
  const rows = inQuadrant(quadrant).sort((a, b) => Math.abs(b.up) - Math.abs(a.up))
  const unplaced = subnets.length - placed.length

  const show = (page: number, pane: HTMLElement) => {
    setQuery('quadrant', page === 0 ? undefined : QUADRANTS[page])
    setQuadrant(QUADRANTS[page])
    showStart(pane, pinned.current!)
  }
  const swipe = useSwipe(QUADRANTS.indexOf(quadrant), QUADRANTS.length, show)

  return (
    <main className="phone">
      <div className="phone-strip">
        <AxisChoice axis={axis} has={has} onPick={pick} />
        <Link className="quiet" href={viewUrl('all')}>
          All subnets
        </Link>
        <ShareMap placed={placed} changed={changed} axis={axis} time={pass.pass?.time} quadrant={quadrant} />
      </div>
      <div ref={pinned} className="pinned">
        <Choice
          name="quadrant"
          legend="Quadrant"
          className="quadrants"
          value={quadrant}
          onPick={(name) => swipe.turn(QUADRANTS.indexOf(name))}
          options={QUADRANTS.map((value) => ({
            value,
            label: (
              <>
                {value} <b>{inQuadrant(value).length}</b>
              </>
            ),
          }))}
        />
      </div>
      <div className="swiped" {...swipe.handlers}>
        <div ref={swipe.pane} className="pane">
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
