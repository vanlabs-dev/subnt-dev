import type { ReactNode } from 'react'
import './Band.css'
import { ago, direction, dollars, GLYPHS, onOff, plain, show, signed, statusNote, utcMinute, whole } from './format.ts'
import { Link } from './Link.tsx'
import type { Figure, Pass } from './pass.ts'
import { viewUrl } from './url.ts'

const LATE_MS = 90 * 60_000

type Props = { pass: Pass; now: number; phone?: boolean }

/** The Network figures. A cell with no value stays, blank. On a phone its title stays in view, with search and the Watchlist. */
export function Band({ pass, now, phone = false }: Props) {
  const { block, time, spec, reviewed_spec, unreviewed } = pass.pass ?? {}
  const network = pass.network ?? {}
  const { tao_usd, median_change_7d, subnet_limit, long_rate, price_gate_on, flow_gate_on } = network
  const count = pass.subnets?.length
  const last = pass.last_parameter_change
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
      <Cell label="Spec">
        {spec}
        {spec !== undefined && reviewed_spec !== undefined && (
          <small title={`Reviewed up to spec ${reviewed_spec}. The number counts the figures that an upgrade put in doubt.`}>
            {spec <= reviewed_spec ? ' reviewed' : unreviewed ? ` ${unreviewed} unreviewed` : ' not reviewed'}
          </small>
        )}
      </Cell>
      <Cell label="TAO price" figure={tao_usd}>
        {show(tao_usd, dollars)}
      </Cell>
      <Cell label="Median 7d change" figure={median_change_7d}>
        <span className={direction(median_change_7d?.value)}>{show(median_change_7d, signed)}</span>
      </Cell>
      <Cell label="Gates" figure={doubtful(price_gate_on, flow_gate_on)} className="from-1280">
        {[
          { gate: 'price', on: price_gate_on },
          { gate: 'flow', on: flow_gate_on },
        ].map(
          ({ gate, on }) =>
            on?.value != null && (
              <span key={gate}>
                <small>{gate} </small>
                {show(on, onOff)}{' '}
              </span>
            ),
        )}
      </Cell>
      <CapCell label="Short cap" cap={network.short_cap} on={network.shorts_on} />
      <CapCell label="Long cap" cap={network.long_cap} on={network.buying_longs_on} />
      <TermCell short={network.short_term} long={network.long_term} />
      <Cell label="Long rate" figure={long_rate} className="from-1440">
        {long_rate?.value != null && (
          <>
            {show(long_rate, plain)}%<small> a year</small>
          </>
        )}
      </Cell>
      <Cell label="Subnets" figure={subnet_limit} className="from-1280">
        {count}
        {limit != null && <small> of {whole(limit)}</small>}
      </Cell>
      {last && (
        <div className="cell from-1600" role="group" aria-label="Last change" title={utcMinute(last.time)}>
          <p className="label">Last change: {last.label}</p>
          <p className="value">
            {last.new}
            <small> was {last.old}</small>
          </p>
        </div>
      )}
    </>
  )
  if (!phone) {
    return (
      <header className="band" aria-label="Network figures">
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
      <section className="band" aria-label="Network figures">
        {cells}
      </section>
    </>
  )
}

type CellProps = { label: string; figure?: Figure; className?: string; children: ReactNode }

/** The figure to mark on a cell that shows two: the one in doubt. */
const doubtful = (first?: Figure, second?: Figure) => (first && first.status !== 'ok' ? first : second)

function Cell({ label, figure, className = '', children }: CellProps) {
  const marked = figure?.status !== 'ok' && figure?.status !== 'blank'
  const note = marked && figure?.status ? statusNote(figure.status, figure.reason) : figure?.reason
  return (
    <div className={`cell ${className}`} role="group" aria-label={label} title={note}>
      <p className="label">
        {label}
        {marked && figure?.status && (
          <span className="status" role="img" aria-label={figure.status}>
            {GLYPHS[figure.status] ?? '?'}
          </span>
        )}
      </p>
      <p className="value">{children}</p>
    </div>
  )
}

/** A Lending cap and its switch. */
const CapCell = ({ label, cap, on }: { label: string; cap?: Figure; on?: Figure }) => (
  <Cell label={label} figure={doubtful(cap, on)}>
    {cap?.value != null && `${show(cap, plain)}%`}
    {on?.value != null && <small> {show(on, onOff)}</small>}
  </Cell>
)

/** The Lending term, in days. The chain sets one for each side. */
const TermCell = ({ short, long }: { short?: Figure; long?: Figure }) => (
  <Cell label="Lending term" figure={doubtful(long, short)} className="from-1440">
    {long?.value != null && short?.value === long.value ? (
      <>
        {show(long, plain)}
        <small> days</small>
      </>
    ) : (
      [
        { side: 'short', term: short },
        { side: 'long', term: long },
      ].map(
        ({ side, term }) =>
          term?.value != null && (
            <span key={side}>
              {show(term, plain)}
              <small> days {side} </small>
            </span>
          ),
      )
    )}
  </Cell>
)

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
