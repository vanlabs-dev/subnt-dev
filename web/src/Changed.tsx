import { useEffect, useState } from 'react'
import { changedIn, dayChange, dayLine, FIRST_ROWS, KINDS, starredIn, type Row } from './changed.ts'
import { ShareChanged } from './ChangedPost.tsx'
import { DayChart } from './DayChart.tsx'
import { FigureValue } from './FigureValue.tsx'
import { signed, utcMinute } from './format.ts'
import { Item } from './Item.tsx'
import { LeverageTags } from './LeverageTags.tsx'
import { Link } from './Link.tsx'
import { Menu } from './Menu.tsx'
import { standingLeverage, type UpAxis } from './market.ts'
import { keyOf, nameOf, type ChangedRules, type News, type Pass, type Subnet } from './pass.ts'
import { Reasons } from './Reasons.tsx'
import { Search } from './Search.tsx'
import { DaySpark } from './Spark.tsx'
import { Star } from './Star.tsx'
import { keepInHistory, kept, viewUrl } from './url.ts'
import { usePointing, type Pointing } from './usePointing.ts'
import { useSearch } from './useSearch.ts'
import { useWatchlist } from './watchlist.ts'
import './Changed.css'

const NONE: Subnet[] = []
const CHANGE = { name: 'change_24h', format: signed } as const

/** Search and Changed, in the panel. Matches take the place of the list. */
export function Changed({ pass, axis, onPoint, onLeave }: Pointing & { pass: Pass; axis: UpAxis }) {
  const search = useSearch(pass.subnets ?? NONE)
  // Kept over Back from another page, as the picked row is.
  const [isOpen, setIsOpen] = useState(() => kept('isOpen') === true)
  const { network_news: news = [] } = pass
  const { rows, count, note } = changedIn(pass)
  const starred = starredIn(pass, useWatchlist().watched(pass.subnets ?? NONE))
  const wanted = search.text.trim()
  const shown = isOpen ? rows : rows.slice(0, FIRST_ROWS)

  // The first row is picked until the viewer picks another. A new pass keeps it while it is listed.
  const [picked, setPicked] = useState(() => kept('picked') as string | undefined)
  const lead = rows.find(({ subnet }) => keyOf(subnet) === picked) ?? rows[0]
  if (lead && keyOf(lead.subnet) !== picked) setPicked(keyOf(lead.subnet))
  useEffect(() => keepInHistory('picked', picked), [picked])
  useEffect(() => keepInHistory('isOpen', isOpen), [isOpen])

  const list = (items: (Pick<Row, 'subnet'> & Partial<Row>)[]) => (
    <ul className="items">
      {items.map(({ subnet, reasons }) => (
        <Item
          key={keyOf(subnet)}
          subnet={subnet}
          axis={axis}
          chart={<DaySpark points={dayLine(pass, subnet)} />}
          column={CHANGE}
          caption="24h"
          reasons={reasons && <Why subnet={subnet} reasons={reasons} />}
          onPick={reasons && (() => setPicked(keyOf(subnet)))}
          isPicked={subnet === lead?.subnet}
          onPoint={onPoint}
          onLeave={onLeave}
        />
      ))}
    </ul>
  )

  return (
    <>
      <div className="panel-head">
        <div className="find">
          <Search {...search} />
          <Link className="quiet" href={viewUrl('all')}>
            All subnets
          </Link>
          {lead && pass.compared_with && <ShareChanged pass={pass} rows={rows} lead={lead} />}
        </div>
        {!wanted && (news.length > 0 || starred) && (
          <div className="first-lines">
            {news.length > 0 && <NetworkNews news={news} />}
            {starred && <Starred {...starred} onPoint={onPoint} onLeave={onLeave} />}
          </div>
        )}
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
      <div className="panel-body">
        {wanted ? (
          search.found.length ? list(search.found.map((subnet) => ({ subnet }))) : <p>No subnet matches “{wanted}”.</p>
        ) : (
          <>
            {note && <p>{note}</p>}
            {lead && <Lead pass={pass} rows={rows} lead={lead} lines={Math.max(...shown.map(linesOf))} />}
            {rows.length > 0 && list(shown)}
            <More count={rows.length} isOpen={isOpen} onToggle={() => setIsOpen(!isOpen)} />
          </>
        )}
      </div>
    </>
  )
}

/** Opens the rest of the `count` rows, and closes it again. */
export const More = ({ count, isOpen, onToggle }: { count: number; isOpen: boolean; onToggle: () => void }) =>
  count > FIRST_ROWS && (
    <button type="button" className="more" aria-expanded={isOpen} onClick={onToggle}>
      {isOpen ? `Show the first ${FIRST_ROWS}` : `${count - FIRST_ROWS} more`}
    </button>
  )

/** The reasons of a subnet, one to a line, and its Standing leverage under them. */
const Why = ({ subnet, reasons }: Row) => (
  <div className="why">
    <Reasons reasons={reasons} />
    <LeverageTags subnet={subnet} />
  </div>
)
const linesOf = ({ subnet, reasons }: Row) => reasons.length + (standingLeverage(subnet).length ? 1 : 0)

/** One line with the newest entry. It opens all of them, in full. */
export const NetworkNews = ({ news }: { news: News[] }) => (
  <section aria-label="Network news">
    <Menu
      label="All Network news"
      className="news"
      face={
        <>
          <span>
            <NewsWords {...news[0]} />
          </span>
          <u>{news.length > 1 ? `${news.length - 1} more` : 'Details'}</u>
        </>
      }
    >
      <ul className="all-news">
        {news.map((one, i) => (
          <li key={i}>
            <NewsWords {...one} />
            <small>{utcMinute(one.time)}</small>
          </li>
        ))}
      </ul>
    </Menu>
  </section>
)

const NewsWords = ({ label, detail }: News) => (
  <>
    <b>{label}</b>
    {detail && ` ${detail}`}
  </>
)

/** The viewer's own subnets that changed, under a line that opens the Watchlist. */
const Starred = ({ line, rows, ...pointing }: Pointing & { line: string; rows: Row[] }) => (
  <section aria-label="Starred subnets">
    <Link className="starred-line" href={viewUrl('all', { filter: 'watchlist' })}>
      {line}
    </Link>
    {rows.length > 0 && (
      <ul className="starred">
        {rows.map((row) => (
          <StarredRow key={keyOf(row.subnet)} {...row} {...pointing} />
        ))}
      </ul>
    )}
  </section>
)

function StarredRow({ subnet, reasons, ...pointing }: Pointing & Row) {
  return (
    <li {...usePointing(subnet.netuid, pointing)}>
      <Link href={`/sn/${subnet.netuid}`}>{nameOf(subnet)}</Link>
      <Reasons reasons={reasons} isShort />
      <FigureValue figure={subnet.figures?.change_24h} format={signed} />
      <Star subnet={subnet} />
    </li>
  )
}

/** The picked subnet in full, in front of every other on the shared chart. Its reasons and tag keep room for `lines` lines, so
 * that the list does not move under the pointer. */
function Lead({ pass, rows, lead: { subnet, reasons }, lines }: { pass: Pass; rows: Row[]; lead: Row; lines: number }) {
  return (
    <section className="picked" aria-label="Picked subnet">
      <div className="picked-title">
        <h3>
          <Link href={`/sn/${subnet.netuid}`}>{nameOf(subnet)}</Link>
        </h3>
        <Star subnet={subnet} />
        <FigureValue figure={subnet.figures?.change_24h} format={signed} />
      </div>
      <div className="picked-reasons" style={{ minHeight: `${lines * 16}px` }}>
        <Why subnet={subnet} reasons={reasons} />
      </div>
      <DayChart lines={rows.map((row) => dayChange(pass, row.subnet))} front={subnet} end={Date.parse(pass.pass?.time ?? '')} />
    </section>
  )
}

/** How the collector makes the list, in its own words. */
export const Rules = ({ rules: { reasons, floor, hold, network, order } }: { rules: ChangedRules }) => (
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
