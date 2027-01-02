import { useState, type ReactNode } from 'react'
import { Changes, ParameterChanges } from './Changes.tsx'
import { Choice } from './Choice.tsx'
import { COLUMNS } from './columns.ts'
import { redSignals } from './flags.ts'
import { utcMinute } from './format.ts'
import { Item } from './Item.tsx'
import type { UpAxis } from './market.ts'
import type { Pass, Signal, Subnet } from './pass.ts'
import { Search } from './Search.tsx'
import { Signals } from './Signals.tsx'
import { setQuery } from './url.ts'
import { useSearch } from './useSearch.ts'
import { useWatchlist } from './watchlist.ts'
import './Rail.css'

const TABS = ['Turning', 'Red signals', 'Changes', 'Watchlist'] as const
type Tab = (typeof TABS)[number]
const FIRST: Tab = 'Turning'
const NONE: Subnet[] = []
const CHANGE = COLUMNS.find(({ name }) => name === 'change_7d')!

const turning = (subnet: Subnet) => subnet.turning_points ?? []
const changed = (subnet: Subnet) => <Changes changes={subnet.changes!} />

/** The subnets with a signal, by how many they have. It is a count, never a score. The largest pool breaks a tie. */
const mostFirst = (subnets: Subnet[], signalsOf: (subnet: Subnet) => Signal[]) => {
  const pool = ({ figures }: Subnet) => figures?.pool_tao?.value ?? 0
  return subnets
    .filter((subnet) => signalsOf(subnet).length > 0)
    .sort((a, b) => signalsOf(b).length - signalsOf(a).length || pool(b) - pool(a))
}

/** Search and the lists, on a page of a phone. */
export function Rail({ pass, axis, focusSearch }: { pass: Pass; axis: UpAxis; focusSearch?: boolean }) {
  const { subnets = NONE, changes_since: since, parameter_changes: settings = [], last_parameter_change: last } = pass
  const [tab, setTab] = useState(() => TABS.find((name) => name === new URLSearchParams(location.search).get('list')) ?? FIRST)
  const search = useSearch(subnets)
  const { text, find, found } = search
  const watched = useWatchlist().watched(subnets)
  // An older pass JSON has none of these.
  const has = {
    Turning: subnets.some((s) => s.turning_points),
    'Red signals': subnets.some((s) => s.red_signals),
    Changes: Boolean(since),
  }
  const lists = {
    Turning: mostFirst(subnets, turning),
    'Red signals': mostFirst(subnets, redSignals),
    Watchlist: watched,
    Changes: subnets.filter((s) => s.changes?.length).sort((a, b) => a.changes![0].order - b.changes![0].order),
  }
  const changedFirst = lists.Changes.filter((s) => s.changes![0].order === 0)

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
        />
      ))}
    </ul>
  )

  return (
    <>
      <div className="rail-head">
        <Search {...search} focus={focusSearch} />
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
            list(lists[tab], (subnet) => <Signals signals={redSignals(subnet)} red />)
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
            {/* A narrow screen leaves it out. */}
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
      </div>
    </>
  )
}
