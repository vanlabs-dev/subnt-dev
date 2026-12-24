import { useState } from 'react'
import { Choice } from './Choice.tsx'
import { COLUMNS } from './columns.ts'
import { Item, type Pointing } from './Item.tsx'
import { Link } from './Link.tsx'
import type { UpAxis } from './market.ts'
import type { Subnet } from './pass.ts'
import { search } from './search.ts'
import { go, setQuery, viewUrl } from './url.ts'
import { useWatchlist } from './watchlist.ts'
import './Rail.css'

const TABS = ['Turning', 'Red signals', 'Changes', 'Watchlist'] as const
type Tab = (typeof TABS)[number]
// The other tabs have no data yet.
const FIRST: Tab = 'Watchlist'
const CHANGE = COLUMNS.find(({ name }) => name === 'change_7d')!

type Props = Pointing & { subnets: Subnet[]; axis: UpAxis; onUse?: () => void; focusSearch?: boolean }

/** The lists beside the map: search, or one of the tabs. `onUse` tells that the viewer asked for a list. */
export function Rail({ subnets, axis, onPoint, onLeave, onUse, focusSearch }: Props) {
  const query = new URLSearchParams(location.search)
  const [tab, setTab] = useState(() => TABS.find((name) => name === query.get('list')) ?? FIRST)
  const [text, setText] = useState(query.get('find') ?? '')
  const watched = useWatchlist().watched(subnets)
  const found = search(subnets, text)

  const find = (next: string) => {
    setQuery('find', next || undefined)
    setText(next)
    onUse?.()
  }
  const pickTab = (next: Tab) => {
    setQuery('list', next === FIRST ? undefined : next)
    setTab(next)
    find('')
  }

  const list = (items: Subnet[]) => (
    <ul className="items">
      {items.map((subnet) => (
        <Item
          key={`${subnet.netuid}-${subnet.registered_at}`}
          subnet={subnet}
          axis={axis}
          column={CHANGE}
          caption="7d"
          onPoint={onPoint}
          onLeave={onLeave}
        />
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
            // Only when the viewer asked for search by a tap.
            autoFocus={focusSearch}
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
