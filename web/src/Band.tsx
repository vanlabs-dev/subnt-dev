import type { ReactNode } from 'react'
import './Band.css'
import { ago, direction, dollars, show, signed, utcMinute, whole } from './format.ts'
import type { Figure, Pass } from './pass.ts'

const LATE_MS = 90 * 60_000

/** The Network band. A cell with no value stays, blank. */
export function Band({ pass, now }: { pass: Pass; now: number }) {
  const { block, time, spec } = pass.pass ?? {}
  const { tao_usd, median_change_7d, subnet_limit } = pass.network ?? {}
  const count = pass.subnets?.length
  const limit = subnet_limit?.value
  return (
    <header className="band" aria-label="Network band">
      <div className="cell">
        <h1>subnt.dev</h1>
        <p className="label">
          {block !== undefined && <span>Block {whole(block)}</span>}
          {time && <PassTime time={time} now={now} />}
        </p>
      </div>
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
    </header>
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

function PassTime({ time, now }: { time: string; now: number }) {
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
