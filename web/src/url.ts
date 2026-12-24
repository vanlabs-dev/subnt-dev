// The address picks the page. A link in the app changes it with no page load.
import { useEffect, useState, type MouseEvent } from 'react'

/** The address of the Screener, or of All subnets. It keeps the rest of the query, such as the up axis. */
export function viewUrl(view?: 'all') {
  const query = new URLSearchParams(location.search)
  if (view) query.set('view', view)
  else query.delete('view')
  return query.size ? `/?${query}` : '/'
}

// Sent when a link in the app has changed the address.
const FOLLOWED = 'followed'

export type Page = { view: 'screener' | 'all' } | { view: 'subnet'; netuid: number }

function pageAt({ pathname, search }: Location): Page {
  const subnet = /^\/sn\/(\d+)$/.exec(pathname)
  if (subnet) return { view: 'subnet', netuid: Number(subnet[1]) }
  return { view: new URLSearchParams(search).get('view') === 'all' ? 'all' : 'screener' }
}

/** The page at the address. `opened` is true when the viewer came to it by a link in the app. */
export function usePage() {
  const [state, setState] = useState(() => ({ page: pageAt(location), opened: false }))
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

/** Opens a link in the app, unless the click asks for a new tab or was refused. */
export function follow(event: MouseEvent<HTMLAnchorElement>) {
  const { button, metaKey, ctrlKey, shiftKey, altKey } = event
  if (event.defaultPrevented || button !== 0 || metaKey || ctrlKey || shiftKey || altKey) return
  event.preventDefault()
  history.pushState({ from: location.pathname + location.search }, '', event.currentTarget.getAttribute('href'))
  dispatchEvent(new Event(FOLLOWED))
  scrollTo(0, 0)
}
