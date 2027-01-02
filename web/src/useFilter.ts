import { useState } from 'react'
import { redSignals } from './flags.ts'
import type { Subnet } from './pass.ts'
import { setQuery, type Filter } from './url.ts'
import { useWatchlist } from './watchlist.ts'

/** The filter of All subnets, kept in the address. `empty` says why no row is left. */
export function useFilter(subnets: Subnet[]) {
  const [, refresh] = useState({})
  const { isWatched } = useWatchlist()
  // Read on every render, because a link can change it while All subnets is open.
  const asked = new URLSearchParams(location.search).get('filter')
  const value: Filter | 'all' = asked === 'red' || asked === 'watchlist' ? asked : 'all'

  const lists = {
    all: subnets,
    red: subnets.filter((subnet) => redSignals(subnet).length > 0),
    watchlist: subnets.filter(isWatched),
  }
  const hasReds = subnets.some((subnet) => subnet.red_signals)
  const empty = {
    all: undefined,
    red: hasReds ? 'No subnet has a Red signal in this pass.' : 'Red signals: no data yet.',
    watchlist: 'Your Watchlist is empty. Pick All, then star a subnet to keep it here. The list stays in this browser.',
  }

  const onPick = (next: Filter | 'all') => {
    setQuery('filter', next === 'all' ? undefined : next)
    refresh({})
  }
  return {
    value,
    counts: { all: subnets.length, red: hasReds ? lists.red.length : '–', watchlist: lists.watchlist.length },
    rows: lists[value],
    empty: lists[value].length ? undefined : empty[value],
    onPick,
  }
}
