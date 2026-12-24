// The subnets the viewer starred, kept in this browser only.
import { useSyncExternalStore } from 'react'
import type { Subnet } from './pass.ts'

/** The registration block tells a subnet from a later one with the same netuid. */
type Star = Pick<Subnet, 'netuid' | 'registered_at'>

const KEY = 'watchlist'
const listeners = new Set<() => void>()
let stars = read()

function read(): Star[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(stored) ? stored.filter((star) => Number.isInteger(star?.netuid)) : []
  } catch {
    // Storage can be blocked or damaged. The list then starts empty.
    return []
  }
}

function change(next: Star[]) {
  stars = next
  listeners.forEach((listener) => listener())
}

function save(next: Star[]) {
  change(next)
  try {
    localStorage.setItem(KEY, JSON.stringify(next))
  } catch {
    // With no storage, the list lasts until the page closes.
  }
}

// Another tab changed the list.
addEventListener('storage', ({ key }) => (key === KEY || key === null) && change(read()))

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

/** False when the netuid was registered again since. An older pass JSON can lack the block, which proves nothing. */
const isSame = (star: Star, { registered_at }: Subnet) =>
  star.registered_at === undefined || registered_at === undefined || star.registered_at === registered_at

const has = (list: Star[], subnet: Subnet) =>
  list.some((star) => star.netuid === subnet.netuid && isSame(star, subnet))

export function toggleStar(subnet: Subnet) {
  const { netuid, registered_at } = subnet
  const others = stars.filter((star) => star.netuid !== netuid)
  save(has(stars, subnet) ? others : [...others, { netuid, registered_at }])
}

/** Drops each star whose netuid was registered again. */
export function dropOldStars(subnets: Subnet[]) {
  const kept = stars.filter((star) => subnets.every((subnet) => subnet.netuid !== star.netuid || isSame(star, subnet)))
  if (kept.length < stars.length) save(kept)
}

export function useWatchlist() {
  const list = useSyncExternalStore(subscribe, () => stars)
  return {
    isWatched: (subnet: Subnet) => has(list, subnet),
    /** The watched subnets of the pass, in the order they were starred. */
    watched: (subnets: Subnet[]) =>
      list.flatMap((star) => subnets.filter((subnet) => subnet.netuid === star.netuid && isSame(star, subnet))),
  }
}
