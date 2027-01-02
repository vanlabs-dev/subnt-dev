import { useState, type ReactNode } from 'react'
import { changedIn, dayLine, FIRST_ROWS, KINDS, type Row } from './changed.ts'
import { signed } from './format.ts'
import { Item, type Pointing } from './Item.tsx'
import { Menu } from './Menu.tsx'
import type { UpAxis } from './market.ts'
import type { ChangedRules, Pass, Subnet } from './pass.ts'
import { Reasons } from './Reasons.tsx'
import { Search } from './Search.tsx'
import { DaySpark } from './Spark.tsx'
import { useSearch } from './useSearch.ts'
import './Changed.css'
import './Rail.css'

const NONE: Subnet[] = []
const CHANGE = { name: 'change_24h', format: signed } as const

/** Search and Changed, in the panel. Matches take the place of the list. `action` goes beside search. */
export function Changed({ pass, axis, onPoint, onLeave, action }: Pointing & { pass: Pass; axis: UpAxis; action?: ReactNode }) {
  const search = useSearch(pass.subnets ?? NONE)
  const [isOpen, setIsOpen] = useState(false)
  const { rows, count, note } = changedIn(pass)
  const wanted = search.text.trim()

  const list = (shown: (Pick<Row, 'subnet'> & Partial<Row>)[]) => (
    <ul className="items">
      {shown.map(({ subnet, reasons }) => (
        <Item
          key={`${subnet.netuid}-${subnet.registered_at}`}
          subnet={subnet}
          axis={axis}
          chart={<DaySpark points={dayLine(pass, subnet)} />}
          column={CHANGE}
          caption="24h"
          signals={reasons && <Reasons subnet={subnet} reasons={reasons} />}
          onPoint={onPoint}
          onLeave={onLeave}
        />
      ))}
    </ul>
  )

  return (
    <>
      <div className="rail-head">
        <Search {...search}>{action}</Search>
        {!wanted && (
          <div className="changed-head">
            <h2>
              Changed <span className="count">{count}</span>
            </h2>
            <p>in the last 24 hours</p>
            {pass.changed_rules && <Rules rules={pass.changed_rules} />}
          </div>
        )}
      </div>
      <div className="rail-body">
        {wanted ? (
          search.found.length ? list(search.found.map((subnet) => ({ subnet }))) : <p>No subnet matches “{wanted}”.</p>
        ) : (
          <>
            {note && <p>{note}</p>}
            {rows.length > 0 && list(isOpen ? rows : rows.slice(0, FIRST_ROWS))}
            {rows.length > FIRST_ROWS && (
              <button type="button" className="more" aria-expanded={isOpen} onClick={() => setIsOpen(!isOpen)}>
                {isOpen ? `Show the first ${FIRST_ROWS}` : `${rows.length - FIRST_ROWS} more`}
              </button>
            )}
          </>
        )}
      </div>
    </>
  )
}

/** How the collector makes the list, in its own words. */
const Rules = ({ rules: { reasons, floor, hold, network, order } }: { rules: ChangedRules }) => (
  <Menu label="Rules">
    <dl className="rules">
      {[
        ['Order', order],
        ...reasons.map(({ kind, rule }) => [KINDS[kind] ?? kind, rule]),
        ['Left out', floor],
        ['How long', hold],
        ['Network event', network],
      ].map(([name, words]) => (
        <div key={name}>
          <dt>{name}</dt>
          <dd>{words}</dd>
        </div>
      ))}
    </dl>
  </Menu>
)
