import './Band.css'
import { ago, utcMinute } from './format.ts'
import { Link } from './Link.tsx'
import { NetworkCell } from './NetworkCell.tsx'
import type { Pass } from './pass.ts'
import { viewUrl } from './url.ts'

const LATE_MS = 90 * 60_000

const CELLS = ['spec', 'tao', 'median', 'gates', 'shortCap', 'longCap', 'term', 'longRate', 'subnets', 'last'] as const

/** A phone's head: the name and the pass, with search and the Watchlist, over the Network figures. */
export function Band({ pass, now }: { pass: Pass; now: number }) {
  const { time } = pass.pass ?? {}
  return (
    <>
      <header className="phone-head">
        <div className="cell">
          <h1>subnt.dev</h1>
          <p className="label">{time && <PassTime time={time} now={now} />}</p>
        </div>
        <Link className="icon" aria-label="Watchlist" href={viewUrl('lists', { list: 'Watchlist' })}>
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path d="M10 2.2l2.35 4.9 5.35.7-3.9 3.73.97 5.32L10 14.3l-4.77 2.55.97-5.32L2.3 7.8l5.35-.7z" />
          </svg>
        </Link>
        <Link className="icon" aria-label="Search" href={viewUrl('lists', { find: '' })}>
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path d="M14 8.5a5.5 5.5 0 1 1-11 0a5.5 5.5 0 0 1 11 0M12.5 12.5l5 5" />
          </svg>
        </Link>
      </header>
      <section className="band" aria-label="Network figures">
        {CELLS.map((name) => (
          <NetworkCell key={name} pass={pass} name={name} />
        ))}
      </section>
    </>
  )
}

/** The time of the pass, and Late when it is old. Every page shows it. */
export function PassTime({ time, now }: { time: string; now: number }) {
  const age = now - Date.parse(time)
  return (
    <>
      <time dateTime={time}>{utcMinute(time)}</time>
      <span>{ago(age)}</span>
      <Late time={time} now={now} />
    </>
  )
}

/** Late, when the pass is old. */
export const Late = ({ time, now }: { time: string; now: number }) =>
  now - Date.parse(time) > LATE_MS && (
    <strong className="late" title="The newest pass is over 90 minutes old.">
      Late
    </strong>
  )
