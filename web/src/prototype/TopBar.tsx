// PROTOTYPE, throwaway (issue 129, round 4). The Network band as three groups that bear on a decision.
// Every other network figure is one click away, at every width.
import type { ReactNode } from 'react'
import { Late } from '../Band.tsx'
import { ago, direction, dollars, GLYPHS, onOff, plain, show, signed, statusNote, utcMinute, whole } from '../format.ts'
import type { Figure, Pass } from '../pass.ts'

type ItemProps = { label: string; figures?: (Figure | undefined)[]; note?: ReactNode; children: ReactNode }

/** One figure under its name. A figure in doubt carries its status mark, and the reason on hover. */
function Item({ label, figures = [], note, children }: ItemProps) {
  const doubt = figures.find((figure) => figure && figure.status !== 'ok')
  const reason = doubt?.status ? statusNote(doubt.status, doubt.reason) : figures[0]?.reason
  return (
    <div title={reason}>
      <dt>
        {label}
        {doubt?.status && <span role="img" aria-label={doubt.status}> {GLYPHS[doubt.status] ?? '?'}</span>}
      </dt>
      <dd>
        {children || 'No figure'}
        {note && <small> {note}</small>}
      </dd>
    </div>
  )
}

/** A cap while its side can open. An off side has no cap that matters, so the word takes the place of the figure. */
const Cap = ({ side, cap, on }: { side: string; cap?: Figure; on?: Figure }) => (
  <Item label={side} figures={[cap, on]} note={on?.value !== 0 && cap?.value != null && 'cap'}>
    {on?.value === 0 ? <span className="off">Off</span> : cap?.value != null && `${show(cap, plain)}%`}
  </Item>
)

const Gate = ({ label, on }: { label: string; on?: Figure }) => (
  <Item label={label} figures={[on]}>
    {on?.value != null && <span className={on.value ? undefined : 'off'}>{on.value ? 'On' : 'Off'}</span>}
  </Item>
)

export function TopBar({ pass, now }: { pass: Pass; now: number }) {
  const { block, time, spec, reviewed_spec, unreviewed } = pass.pass ?? {}
  const network = pass.network ?? {}
  const last = pass.last_parameter_change
  const inDoubt = spec !== undefined && reviewed_spec !== undefined && spec > reviewed_spec
  const review = reviewed_spec === undefined ? undefined : !inDoubt ? 'reviewed' : unreviewed ? `${unreviewed} unreviewed` : 'not reviewed'
  return (
    <header className="top" aria-label="Network band">
      <h1>subnt.dev</h1>
      {time && (
        <p className="fresh">
          <time dateTime={time} title={utcMinute(time)}>{ago(now - Date.parse(time))}</time> <Late time={time} now={now} />
        </p>
      )}
      {inDoubt && <strong className="late">Spec {spec} {review}</strong>}
      <dl className="now">
        <div className="group">
          <Item label="TAO" figures={[network.tao_usd]}>{show(network.tao_usd, dollars)}</Item>
          <Item label="Median 7d" figures={[network.median_change_7d]}>
            {network.median_change_7d?.value != null && <span className={direction(network.median_change_7d.value)}>{show(network.median_change_7d, signed)}</span>}
          </Item>
        </div>
        <div className="group">
          <Cap side="Shorts" cap={network.short_cap} on={network.shorts_on} />
          <Cap side="Longs" cap={network.long_cap} on={network.buying_longs_on} />
        </div>
        <div className="group gates">
          <Gate label="Price gate" on={network.price_gate_on} />
          <Gate label="Flow gate" on={network.flow_gate_on} />
        </div>
      </dl>
      <button type="button" className="all-network" popoverTarget="network">
        Network
        <svg viewBox="0 0 10 6" width="10" height="6" aria-hidden="true"><path d="M1 1l4 4 4-4" /></svg>
      </button>
      <div id="network" popover="auto" className="network">
        <h2>Lending</h2>
        <dl>
          <Item label="Short cap" figures={[network.short_cap, network.shorts_on]} note={show(network.shorts_on, onOff)}>{network.short_cap?.value != null && `${show(network.short_cap, plain)}%`}</Item>
          <Item label="Long cap" figures={[network.long_cap, network.buying_longs_on]} note={show(network.buying_longs_on, onOff)}>{network.long_cap?.value != null && `${show(network.long_cap, plain)}%`}</Item>
          <Item label="Short term" figures={[network.short_term]} note="days">{show(network.short_term, plain)}</Item>
          <Item label="Long term" figures={[network.long_term]} note="days">{show(network.long_term, plain)}</Item>
          <Item label="Long rate" figures={[network.long_rate]} note="a year">{network.long_rate?.value != null && `${show(network.long_rate, plain)}%`}</Item>
        </dl>
        <h2>Emission</h2>
        <dl>
          <Gate label="Price gate" on={network.price_gate_on} />
          <Gate label="Flow gate" on={network.flow_gate_on} />
        </dl>
        <h2>Chain</h2>
        <dl>
          <Item label="Subnets" figures={[network.subnet_limit]} note={network.subnet_limit?.value != null && `of ${show(network.subnet_limit, whole)}`}>{pass.subnets?.length}</Item>
          <Item label="Spec" note={review}>{spec}</Item>
          <Item label="Block">{block !== undefined && whole(block)}</Item>
          <Item label="Pass">{time && utcMinute(time)}</Item>
        </dl>
        {last && (
          <>
            <h2>Last change</h2>
            <dl>
              <Item label={last.label} note={`was ${last.old}`}>{last.new}</Item>
              <Item label="When">{utcMinute(last.time)}</Item>
            </dl>
          </>
        )}
      </div>
    </header>
  )
}
