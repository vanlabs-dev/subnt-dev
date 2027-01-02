// The address picks the page. A link in the app changes it with no page load.
import { useEffect, useState, type MouseEvent } from 'react'

/** What All subnets can be narrowed to, as the address holds it. */
export type Filter = 'red' | 'watchlist'

/** The address of the Screener or of another view. It keeps the rest of the query, such as the up axis. */
export function viewUrl(view?: 'all' | 'search', { filter }: { filter?: Filter } = {}) {
  const query = new URLSearchParams(location.search)
  // A filter shows its rows only where it was asked for, and a search does not follow to another page.
  for (const name of ['filter', 'find']) query.delete(name)
  if (filter) query.set('filter', filter)
  if (view) query.set('view', view)
  else query.delete('view')
  return query.size ? `/?${query}` : '/'
}

/** Sets one part of the query, or removes it, and stays on the page. */
export function setQuery(name: string, value?: string) {
  const url = new URL(location.href)
  if (value === undefined) url.searchParams.delete(name)
  else url.searchParams.set(name, value)
  history.replaceState(history.state, '', url)
}

/** Keeps a value with this page of the browser's history, for when the viewer comes back to it. */
export const keepInHistory = (name: string, value: unknown) => history.replaceState({ ...history.state, [name]: value }, '')
export const kept = (name: string): unknown => history.state?.[name]

// Sent when a link in the app has changed the address.
const FOLLOWED = 'followed'

export type Page = { view: 'screener' | 'all' | 'search' } | { view: 'subnet'; netuid: number }

/** The lists page is gone. What its old links asked for would open search matches over the Screener. */
function dropOldLists() {
  if (new URLSearchParams(location.search).get('view') !== 'lists') return
  for (const name of ['view', 'list', 'find']) setQuery(name)
}

function pageAt({ pathname, search }: Location): Page {
  const subnet = /^\/sn\/(\d+)$/.exec(pathname)
  if (subnet) return { view: 'subnet', netuid: Number(subnet[1]) }
  const view = new URLSearchParams(search).get('view')
  return { view: view === 'all' || view === 'search' ? view : 'screener' }
}

/** The page at the address. `opened` is true when the viewer came to it by a link in the app. */
export function usePage() {
  const [state, setState] = useState(() => {
    dropOldLists()
    return { page: pageAt(location), opened: false }
  })
  useEffect(() => {
    const onMove = (event: Event) => setState({ page: pageAt(location), opened: event.type === FOLLOWED })
    addEventListener('popstate', onMove)
    addEventListener(FOLLOWED, onMove)
    return () => {
      removeEventListener('popstate', onMove)
      removeEventListener(FOLLOWED, onMove)
    }
  }, [])
  return state
}

/** Where Back leads: the page the viewer came from, or the Screener after a cold load. */
export const backUrl = (): string => history.state?.from ?? '/'

/** A click that neither asks for a new tab nor was refused. */
const isPlain = ({ defaultPrevented, button, metaKey, ctrlKey, shiftKey, altKey }: MouseEvent) =>
  !(defaultPrevented || button !== 0 || metaKey || ctrlKey || shiftKey || altKey)

/** Opens a page of the app. */
export function go(href: string) {
  history.pushState({ from: location.pathname + location.search }, '', href)
  dispatchEvent(new Event(FOLLOWED))
  scrollTo(0, 0)
}

/** Opens a link in the app, unless the click asks for a new tab or was refused. */
export function follow(event: MouseEvent<HTMLAnchorElement>) {
  if (!isPlain(event)) return
  event.preventDefault()
  go(event.currentTarget.getAttribute('href')!)
}

/** Steps back to the page the viewer came from, as it was. After a cold load it opens the Screener. */
export function goBack(event: MouseEvent<HTMLAnchorElement>) {
  if (!history.state?.from) return follow(event)
  if (!isPlain(event)) return
  event.preventDefault()
  history.back()
}
