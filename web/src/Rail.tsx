import { useEffect, useEffectEvent, useState } from 'react'
import { Choice } from './Choice.tsx'
import { FigureValue } from './FigureValue.tsx'
import { signed } from './format.ts'
import { Link } from './Link.tsx'
import { place, quadrantOf, type UpAxis } from './market.ts'
import type { Subnet } from './pass.ts'
import { search } from './search.ts'
import { Spark } from './Spark.tsx'
import { Star } from './Star.tsx'
import { go, setQuery, viewUrl } from './url.ts'
import { useWatchlist } from './watchlist.ts'
import './Rail.css'

const TABS = ['Turning', 'Red signals', 'Changes', 'Watchlist'] as const
type Tab = (typeof TABS)[number]
// The other tabs have no data yet.
const FIRST: Tab = 'Watchlist'

/** The mouse came to an item, or left it. */
type Pointing = { onPoint: (netuid?: number) => void; onLeave: (netuid?: number) => void }
type Props = Pointing & { subnets: Subnet[]; axis: UpAxis; onUse: () => void }

/** The lists beside the map: search, or one of the tabs. `onUse` tells that the viewer asked for a list. */
export function Rail({ subnets, axis, onPoint, onLeave, onUse }: Props) {
  const query = new URLSearchParams(location.search)
  const [tab, setTab] = useState(() => TABS.find((name) => name === query.get('list')) ?? FIRST)
  const [text, setText] = useState(query.get('find') ?? '')
  const watched = useWatchlist().watched(subnets)
  const found = search(subnets, text)

  const find = (next: string) => {
    setQuery('find', next || undefined)
    setText(next)
    onUse()
  }
  const pickTab = (next: Tab) => {
    setQuery('list', next === FIRST ? undefined : next)
    setTab(next)
    find('')
  }

  const list = (items: Subnet[]) => (
    <ul>
      {items.map((subnet) => (
        <Item key={`${subnet.netuid}-${subnet.registered_at}`} subnet={subnet} axis={axis} onPoint={onPoint} onLeave={onLeave} />
      ))}
    </ul>
  )

  return (
    <>
      <div className="rail-head">
        <form
          role="search"
          onSubmit={(event) => {
            event.preventDefault()
            if (found[0]) go(`/sn/${found[0].netuid}`)
          }}
        >
          <input
            type="search"
            aria-label="Search subnets by name or netuid"
            placeholder="Search name or netuid"
            value={text}
            onChange={(event) => find(event.target.value)}
          />
          <Link className="quiet" href={viewUrl('all')}>
            All subnets
          </Link>
        </form>
        <Choice
          name="list"
          legend="List"
          value={tab}
          onPick={pickTab}
          options={TABS.map((value) => ({
            value,
            label: value === 'Watchlist' && watched.length ? `${value} ${watched.length}` : value,
          }))}
        />
      </div>
      <div className="rail-body">
        {text.trim() ? (
          found.length ? list(found) : <p>No subnet matches “{text.trim()}”.</p>
        ) : tab !== 'Watchlist' ? (
          <p>{tab}: no data yet.</p>
        ) : watched.length ? (
          list(watched)
        ) : (
          <p>Your Watchlist is empty. Star a subnet to keep it here. The list stays in this browser.</p>
        )}
      </div>
    </>
  )
}

function Item({ subnet, axis, onPoint, onLeave }: Pointing & { subnet: Subnet; axis: UpAxis }) {
  const { netuid, name, figures, series } = subnet
  const [placed] = place([subnet], axis)
  // The mouse does not leave an item that goes from under it.
  const gone = useEffectEvent(() => onLeave(netuid))
  useEffect(() => () => gone(), [])
  return (
    <li
      onPointerEnter={(event) => event.pointerType === 'mouse' && onPoint(netuid)}
      onPointerLeave={() => onLeave(netuid)}
    >
      <Spark label="Price" days={series?.daily?.alpha_price} now={figures?.alpha_price} />
      <div>
        <Link href={`/sn/${netuid}`}>{name || `SN${netuid}`}</Link>
        <small>
          SN{netuid} · {placed ? quadrantOf(placed) : 'Not on the map'}
        </small>
      </div>
      <div className="change">
        <FigureValue figure={figures?.change_7d} format={signed} />
        <small>7d</small>
      </div>
      <Star subnet={subnet} />
    </li>
  )
}
