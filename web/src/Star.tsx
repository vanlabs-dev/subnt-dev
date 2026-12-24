import type { Subnet } from './pass.ts'
import { toggleStar, useWatchlist } from './watchlist.ts'
import './Star.css'

/** Puts a subnet on the Watchlist, or takes it off. */
export function Star({ subnet, tabIndex }: { subnet: Subnet; tabIndex?: number }) {
  const on = useWatchlist().isWatched(subnet)
  if (subnet.netuid === undefined) return null
  return (
    <button
      type="button"
      className="star"
      tabIndex={tabIndex}
      aria-pressed={on}
      aria-label={`Watch ${subnet.name || `SN${subnet.netuid}`}`}
      title={on ? 'Remove from the Watchlist' : 'Add to the Watchlist'}
      onClick={() => toggleStar(subnet)}
    >
      <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
        <path d="M10 2.2l2.35 4.9 5.35.7-3.9 3.73.97 5.32L10 14.3l-4.77 2.55.97-5.32L2.3 7.8l5.35-.7z" />
      </svg>
    </button>
  )
}
