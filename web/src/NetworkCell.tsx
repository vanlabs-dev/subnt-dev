import type { ReactNode } from 'react'
import { BlankMark } from './FigureValue.tsx'
import { direction, dollars, GLYPHS, onOff, plain, show, signed, statusNote, utcMinute, whole } from './format.ts'
import { reviewOf, type Figure, type Pass } from './pass.ts'

type Props = { pass: Pass; name: keyof ReturnType<typeof cellsOf> }

/** One of the Network figures, under its name. With no value it stays, blank. */
export const NetworkCell = ({ pass, name }: Props) => cellsOf(pass)[name]

function cellsOf(pass: Pass) {
  const { block, spec, reviewed_spec } = pass.pass ?? {}
  const network = pass.network ?? {}
  const { tao_usd, median_change_7d, subnet_limit, long_rate, price_gate_on, flow_gate_on } = network
  const last = pass.last_parameter_change
  const limit = subnet_limit?.value
  const review = reviewOf(pass)
  return {
    spec: (
      <Cell label="Spec">
        {spec}
        {review && (
          <small title={`Reviewed up to spec ${reviewed_spec}. The number counts the figures that an upgrade put in doubt.`}>
            {` ${review}`}
          </small>
        )}
      </Cell>
    ),
    tao: (
      <Cell label="TAO price" figure={tao_usd}>
        {show(tao_usd, dollars)}
        <BlankMark figure={tao_usd} />
      </Cell>
    ),
    median: (
      <Cell label="Median 7d change" figure={median_change_7d}>
        <span className={direction(median_change_7d?.value)}>{show(median_change_7d, signed)}</span>
        <BlankMark figure={median_change_7d} />
      </Cell>
    ),
    gates: (
      <Cell label="Gates" figure={doubtful(price_gate_on, flow_gate_on)}>
        {[
          { gate: 'price', on: price_gate_on },
          { gate: 'flow', on: flow_gate_on },
        ].map(
          ({ gate, on }) =>
            isShown(on) && (
              <span key={gate}>
                <small>{gate} </small>
                {show(on, onOff)}
                <BlankMark figure={on} />{' '}
              </span>
            ),
        )}
      </Cell>
    ),
    shortCap: <CapCell label="Short cap" cap={network.short_cap} on={network.shorts_on} />,
    longCap: <CapCell label="Long cap" cap={network.long_cap} on={network.buying_longs_on} />,
    term: <TermCell short={network.short_term} long={network.long_term} />,
    longRate: (
      <Cell label="Long rate" figure={long_rate}>
        {long_rate?.value != null && (
          <>
            {show(long_rate, plain)}%<small> a year</small>
          </>
        )}
        <BlankMark figure={long_rate} />
      </Cell>
    ),
    subnets: (
      <Cell label="Subnets" figure={subnet_limit}>
        {pass.subnets?.length}
        {limit != null && <small> of {whole(limit)}</small>}
        <BlankMark figure={subnet_limit} />
      </Cell>
    ),
    block: <Cell label="Block">{block !== undefined && whole(block)}</Cell>,
    last: last && (
      <div className="cell" role="group" aria-label="Last change" title={utcMinute(last.time)}>
        <p className="label">Last change: {last.label}</p>
        <p className="value">
          {last.new}
          <small> was {last.old}</small>
        </p>
      </div>
    ),
    lastTime: last && <Cell label="When">{utcMinute(last.time)}</Cell>,
  }
}

type CellProps = { label: string; figure?: Figure; children: ReactNode }

/** A blank figure with a status says why. One that the pass JSON lacks says nothing. */
const isShown = (figure?: Figure) => figure?.value != null || figure?.status === 'blank'

/** The status of a figure that shows with a doubt. A blank one has a mark of its own, where its value would be. */
const doubtOf = (figure?: Figure) => (figure?.status === 'ok' || figure?.status === 'blank' ? undefined : figure?.status)

/** The figure to mark on a cell that shows two: the one in doubt. */
const doubtful = (first?: Figure, second?: Figure) => (doubtOf(first) ? first : second)

function Cell({ label, figure, children }: CellProps) {
  const doubt = doubtOf(figure)
  const note = figure?.status && figure.status !== 'blank' ? statusNote(figure.status, figure.reason) : undefined
  return (
    <div className="cell" role="group" aria-label={label} title={note || undefined}>
      <p className="label">
        {label}
        {doubt && (
          <span className="status" role="img" aria-label={doubt}>
            {GLYPHS[doubt] ?? '?'}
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
    <BlankMark figure={cap} />
    {on?.value != null && <small> {show(on, onOff)}</small>}
    <BlankMark figure={on} />
  </Cell>
)

/** The Lending term, in days. The chain sets one for each side. */
const TermCell = ({ short, long }: { short?: Figure; long?: Figure }) => (
  <Cell label="Lending term" figure={doubtful(long, short)}>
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
          isShown(term) && (
            <span key={side}>
              {show(term, plain)}
              <BlankMark figure={term} />
              <small>
                {term?.value != null && ' days'} {side}{' '}
              </small>
            </span>
          ),
      )
    )}
  </Cell>
)
