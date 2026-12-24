import type { ReactNode } from 'react'
import './Band.css'
import { ago, direction, dollars, show, signed, utcMinute, whole } from './format.ts'
import { Link } from './Link.tsx'
import type { Figure, Pass } from './pass.ts'
import { viewUrl } from './url.ts'

const LATE_MS = 90 * 60_000

type Props = { pass: Pass; now: number; phone?: boolean }

/** The Network band. A cell with no value stays, blank. On a phone its title stays in view, with search and the Watchlist. */
export function Band({ pass, now, phone = false }: Props) {
  const { block, time, spec } = pass.pass ?? {}
  const { tao_usd, median_change_7d, subnet_limit } = pass.network ?? {}
  const count = pass.subnets?.length
  const limit = subnet_limit?.value
  const title = (
    <div className="cell">
      <h1>subnt.dev</h1>
      <p className="label">
        {block !== undefined && !phone && <span>Block {whole(block)}</span>}
        {time && <PassTime time={time} now={now} />}
      </p>
    </div>
  )
  const cells = (
    <>
      <Cell label="Spec">{spec}</Cell>
      <Cell label="TAO price" figure={tao_usd}>
        {show(tao_usd, dollars)}
      </Cell>
      <Cell label="Median 7d change" figure={median_change_7d}>
        <span className={direction(median_change_7d?.value)}>{show(median_change_7d, signed)}</span>
      </Cell>
      <Cell label="Subnets" figure={subnet_limit} className="subnets">
        {count}
        {limit != null && <small> of {whole(limit)}</small>}
      </Cell>
    </>
  )
  if (!phone) {
    return (
      <header className="band" aria-label="Network band">
        {title}
        {cells}
      </header>
    )
  }
  return (
    <>
      <header className="phone-head">
        {title}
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
      <section className="band" aria-label="Network band">
        {cells}
      </section>
    </>
  )
}

type CellProps = { label: string; figure?: Figure; className?: string; children: ReactNode }

function Cell({ label, figure, className = '', children }: CellProps) {
  const marked = figure?.status !== 'ok' && figure?.status !== 'blank'
  return (
    <div className={`cell ${className}`} role="group" aria-label={label} title={figure?.reason}>
      <p className="label">
        {label}
        {marked && figure?.status && <span className="status">{figure.status}</span>}
      </p>
      <p className="value">{children}</p>
    </div>
  )
}

/** The time of the pass, and Late when it is old. Every page shows it. */
export function PassTime({ time, now }: { time: string; now: number }) {
  const age = now - Date.parse(time)
  return (
    <>
      <time dateTime={time}>{utcMinute(time)}</time>
      <span>{ago(age)}</span>
      {age > LATE_MS && (
        <strong className="late" title="The newest pass is over 90 minutes old.">
          Late
        </strong>
      )}
    </>
  )
}
