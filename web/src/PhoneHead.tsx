import { ago, utcMinute } from './format.ts'
import { Link } from './Link.tsx'
import { NetworkMenu, SpecInDoubt } from './NetworkHead.tsx'
import type { Pass } from './pass.ts'
import { Late } from './PassTime.tsx'
import { viewUrl } from './url.ts'

/** A phone's head: the name and the pass, then search, the Watchlist and the Network figures, each one tap away. */
export function PhoneHead({ pass, now }: { pass: Pass; now: number }) {
  const { time } = pass.pass ?? {}
  return (
    <>
      <header className="network-head phone-head" aria-label="Network figures">
        <div className="brand">
          <h1>subnt.dev</h1>
          {time && <Late time={time} now={now} />}
          {time && (
            <p className="age">
              {/* There is no room for the day. */}
              <time dateTime={time}>{utcMinute(time).slice(11)}</time>
              <span>{ago(now - Date.parse(time))}</span>
            </p>
          )}
        </div>
        <Link className="icon" aria-label="Search" href={viewUrl('search')}>
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path d="M14 8.5a5.5 5.5 0 1 1-11 0a5.5 5.5 0 0 1 11 0M12.5 12.5l5 5" />
          </svg>
        </Link>
        <Link className="icon" aria-label="Watchlist" href={viewUrl('all', { filter: 'watchlist' })}>
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path d="M10 2.2l2.35 4.9 5.35.7-3.9 3.73.97 5.32L10 14.3l-4.77 2.55.97-5.32L2.3 7.8l5.35-.7z" />
          </svg>
        </Link>
        <NetworkMenu pass={pass} />
      </header>
      <SpecInDoubt pass={pass} />
    </>
  )
}
