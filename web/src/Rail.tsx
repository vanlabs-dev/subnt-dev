import { useState, type ReactNode } from 'react'
import { Changes, ParameterChanges } from './Changes.tsx'
import { Choice } from './Choice.tsx'
import { COLUMNS } from './columns.ts'
import { CrossCheck } from './CrossCheck.tsx'
import { utcMinute } from './format.ts'
import { Item, type Pointing } from './Item.tsx'
import { Link } from './Link.tsx'
import type { UpAxis } from './market.ts'
import type { Pass, Signal, Subnet } from './pass.ts'
import { search } from './search.ts'
import { Signals } from './Signals.tsx'
import { go, setQuery, viewUrl } from './url.ts'
import { useWatchlist } from './watchlist.ts'
import './Rail.css'

const TABS = ['Turning', 'Red signals', 'Changes', 'Watchlist'] as const
type Tab = (typeof TABS)[number]
const FIRST: Tab = 'Turning'
const NONE: Subnet[] = []
const CHANGE = COLUMNS.find(({ name }) => name === 'change_7d')!

const turning = (subnet: Subnet) => subnet.turning_points ?? []
const reds = (subnet: Subnet) => subnet.red_signals ?? []
const changed = (subnet: Subnet) => <Changes changes={subnet.changes!} />

/** The subnets with a signal, by how many they have. It is a count, never a score. The largest pool breaks a tie. */
const mostFirst = (subnets: Subnet[], signalsOf: (subnet: Subnet) => Signal[]) => {
  const pool = ({ figures }: Subnet) => figures?.pool_tao?.value ?? 0
  return subnets
    .filter((subnet) => signalsOf(subnet).length > 0)
    .sort((a, b) => signalsOf(b).length - signalsOf(a).length || pool(b) - pool(a))
}

type Props = Pointing & { pass: Pass; axis: UpAxis; onUse?: () => void; focusSearch?: boolean }

/** The lists beside the map: search, or one of the tabs. `onUse` tells that the viewer asked for a list. */
export function Rail({ pass, axis, onPoint, onLeave, onUse, focusSearch }: Props) {
  const { subnets = NONE, changes_since: since, parameter_changes: settings = [], last_parameter_change: last } = pass
  const query = new URLSearchParams(location.search)
  const [tab, setTab] = useState(() => TABS.find((name) => name === query.get('list')) ?? FIRST)
  const [text, setText] = useState(query.get('find') ?? '')
  const watched = useWatchlist().watched(subnets)
  const found = search(subnets, text)
  // An older pass JSON has none of these.
  const has = {
    Turning: subnets.some((s) => s.turning_points),
    'Red signals': subnets.some((s) => s.red_signals),
    Changes: Boolean(since),
  }
  const lists = {
    Turning: mostFirst(subnets, turning),
    'Red signals': mostFirst(subnets, reds),
    Watchlist: watched,
    Changes: subnets.filter((s) => s.changes?.length).sort((a, b) => a.changes![0].order - b.changes![0].order),
  }
  const changedFirst = lists.Changes.filter((s) => s.changes![0].order === 0)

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

  const list = (items: Subnet[], why?: (subnet: Subnet) => ReactNode) => (
    <ul className="items">
      {items.map((subnet) => (
        <Item
          key={`${subnet.netuid}-${subnet.registered_at}`}
          subnet={subnet}
          axis={axis}
          column={CHANGE}
          caption="7d"
          signals={why?.(subnet)}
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
            label: lists[value].length ? `${value} ${lists[value].length}` : value,
          }))}
        />
      </div>
      <div className="rail-body">
        {text.trim() ? (
          found.length ? list(found) : <p>No subnet matches “{text.trim()}”.</p>
        ) : tab !== 'Watchlist' && !has[tab] ? (
          <p>{tab}: no data yet.</p>
        ) : tab === 'Turning' ? (
          lists.Turning.length ? (
            list(lists.Turning, (subnet) => <Signals signals={turning(subnet)} />)
          ) : (
            <p>No subnet has a Turning point in this pass.</p>
          )
        ) : tab === 'Red signals' ? (
          lists[tab].length ? (
            list(lists[tab], (subnet) => <Signals signals={reds(subnet)} red />)
          ) : (
            <p>No subnet has a Red signal in this pass.</p>
          )
        ) : tab === 'Changes' ? (
          <>
            <p>
              {lists.Changes.length + settings.length ? 'What changed' : 'Nothing changed'} since {utcMinute(since!)}.
            </p>
            {list(changedFirst, changed)}
            <ParameterChanges changes={settings} />
            {list(lists.Changes.slice(changedFirst.length), changed)}
            {/* A narrow Network band leaves it out. */}
            {last && !settings.length && (
              <>
                <p>Last setting that changed before that:</p>
                <ParameterChanges changes={[last]} />
              </>
            )}
          </>
        ) : watched.length ? (
          list(watched)
        ) : (
          <p>Your Watchlist is empty. Star a subnet to keep it here. The list stays in this browser.</p>
        )}
        <CrossCheck pass={pass} />
      </div>
    </>
  )
}
