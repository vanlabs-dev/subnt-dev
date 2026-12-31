// PROTOTYPE, throwaway (issue 129, round 4). Three shapes for the Network band. In each, every network figure is one
// click away at every width, and what needs notice (a late pass, a spec not reviewed) shows by itself.
// Breadth draws every subnet's week, after mempool.space. Float has no bar, after windy.com. Line says it in words.
import { type ReactNode, useState } from 'react'
import { Late } from '../Band.tsx'
import { ago, direction, dollars, GLYPHS, onOff, plain, show, signed, statusNote, utcMinute, whole } from '../format.ts'
import type { Figure, Pass } from '../pass.ts'
import type { On } from './parts.tsx'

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

const Gate = ({ label, on }: { label: string; on?: Figure }) => (
  <Item label={label} figures={[on]}>
    {on?.value != null && <span className={on.value ? undefined : 'off'}>{on.value ? 'On' : 'Off'}</span>}
  </Item>
)

export const STRIPS = { float: 'No bar', breadth: 'Breadth', line: 'In words' }
export type Strip = keyof typeof STRIPS

type Props = { pass: Pass; now: number }

/** The name, the age of the pass, and a tag when the chain runs a spec that nobody has reviewed. */
function Brand({ pass, now }: Props) {
  const { time, spec, reviewed_spec } = pass.pass ?? {}
  return (
    <div className="brand">
      <h1>subnt.dev</h1>
      {time && <p><time dateTime={time} title={utcMinute(time)}>{ago(now - Date.parse(time))}</time> <Late time={time} now={now} /></p>}
      {spec !== undefined && reviewed_spec !== undefined && spec > reviewed_spec && <strong className="late">Spec {spec} not reviewed</strong>}
    </div>
  )
}

const Tao = ({ pass }: { pass: Pass }) => <p className="tao">TAO <b>{show(pass.network?.tao_usd, dollars)}</b></p>

/** 2. No bar: the name and the network head the panel, and the map takes the whole window. */
export const PanelHead = (props: Props) => (
  <header className="panel-head" aria-label="Network band">
    <Brand {...props} />
    <Tao {...props} />
    <Network {...props} />
  </header>
)

/** Heights are on a square root scale, so that one subnet at +400% does not flatten the rest. */
const tall = (move: number) => Math.min(1, Math.sqrt(Math.abs(move) / 30)) * 19

type BreadthProps = { pass: Pass; pointed?: number; on?: On }

/**
 * Every subnet's 7d move, from the worst to the best. The tick is the median.
 * With `on`, a bar points at its subnet on the map, and a subnet pointed at elsewhere lights its bar.
 */
export function Breadth({ pass, pointed, on }: BreadthProps) {
  const [over, setOver] = useState<number>()
  const moves = (pass.subnets ?? [])
    .flatMap(({ netuid, name, figures }) => (figures?.change_7d?.value == null ? [] : [{ netuid, name: name || `SN${netuid}`, move: figures.change_7d.value }]))
    .sort((a, b) => a.move - b.move)
  const down = moves.filter(({ move }) => direction(move) === 'down').length
  const up = moves.filter(({ move }) => direction(move) === 'up').length
  const median = pass.network?.median_change_7d
  // Under the pointer the name follows at once. The map waits until the pointer rests, so a sweep does not shake it.
  const at = moves.findIndex(({ netuid }) => netuid === (over ?? pointed))
  const lit = moves[at]
  const spot = lit ? ((at + 0.5) / moves.length) * 100 : 50
  // The words sit on the side of the line that the bars there leave empty.
  const below = (lit?.move ?? median?.value ?? 0) >= 0
  if (moves.length === 0) return null
  return (
    <figure className="breadth">
      <figcaption><b>{down}</b> down</figcaption>
      <div className="bars" onPointerLeave={() => setOver(undefined)}>
        <svg viewBox={`0 0 ${moves.length * 4} 40`} preserveAspectRatio="none" role="img" aria-label={`Price over 7 days: ${down} subnets down, ${up} up, median ${show(median, signed)}`}>
          <line x2={moves.length * 4} y1={20} y2={20} />
          {moves.map(({ netuid, move }, i) => {
            const { onPointerEnter, onPointerLeave } = on?.(netuid) ?? {}
            return (
              <g key={netuid} className={`${direction(move) ?? ''} ${i === at ? 'lit' : ''}`} onPointerLeave={onPointerLeave} onPointerEnter={() => { setOver(netuid); onPointerEnter?.() }}>
                <rect className="bar" x={i * 4 + 0.5} width={3} y={move > 0 ? 20 - tall(move) : 20} height={Math.max(1, tall(move))} />
                <rect className="hit" x={i * 4} width={4} height={40} />
              </g>
            )
          })}
        </svg>
        <i style={{ left: `${spot}%` }} />
        <p className={`${below ? 'below' : ''} ${spot > 70 ? 'before' : ''}`} style={{ left: `${spot}%` }}>
          {lit ? <>{lit.name} <b>{signed(lit.move)}</b></> : <>median <b>{show(median, signed)}</b></>}
        </p>
      </div>
      <figcaption><b>{up}</b> up, 7 days</figcaption>
    </figure>
  )
}

/** The state of the network as sentences. A sentence changes its words, not only its figure, when a side is off. */
function Line({ pass }: { pass: Pass }) {
  const { tao_usd, median_change_7d: median, short_cap, long_cap, shorts_on, buying_longs_on, price_gate_on, flow_gate_on } = pass.network ?? {}
  const way = direction(median?.value)
  const sides = [{ side: 'shorts', cap: short_cap, on: shorts_on }, { side: 'longs', cap: long_cap, on: buying_longs_on }]
  const open = sides.filter(({ on, cap }) => on?.value && cap?.value != null)
  const shut = sides.filter(({ on }) => on?.value === 0)
  return (
    <p className="words">
      {tao_usd?.value != null && <span>TAO is <b>{show(tao_usd, dollars)}</b>. </span>}
      {median?.value != null && <span>The median subnet is {way ? <>{way} <b className={way}>{Math.abs(median.value).toFixed(1)}%</b></> : <b>flat</b>} this week. </span>}
      <span className="more-words">
        {open.length > 0 && <>Caps are {open.map(({ side, cap }, i) => <span key={side}>{i > 0 && ' and '}<b>{show(cap, plain)}%</b> on {side}</span>)}. </>}
        {shut.map(({ side }) => <span key={side}>New {side} are <b>off</b>. </span>)}
      </span>
      {price_gate_on?.value != null && flow_gate_on?.value != null && (
        <span className="most-words">
          {price_gate_on.value === flow_gate_on.value ? <>Both gates are <b>{show(price_gate_on, onOff)}</b>.</> : <>Only the <b>{price_gate_on.value ? 'price' : 'flow'} gate</b> is on.</>}
        </span>
      )}
    </p>
  )
}

export const TopBar = ({ strip, ...props }: Props & { strip: Exclude<Strip, 'float'> }) => (
  <header className="top" aria-label="Network band">
    <Brand {...props} />
    {strip === 'breadth' ? <><Breadth {...props} /><Tao {...props} /></> : <Line {...props} />}
    <Network {...props} />
  </header>
)

/** Every network figure, in groups. */
function Network({ pass }: Props) {
  const { block, time, spec, reviewed_spec, unreviewed } = pass.pass ?? {}
  const network = pass.network ?? {}
  const last = pass.last_parameter_change
  const inDoubt = spec !== undefined && reviewed_spec !== undefined && spec > reviewed_spec
  const review = reviewed_spec === undefined ? undefined : !inDoubt ? 'reviewed' : unreviewed ? `${unreviewed} unreviewed` : 'not reviewed'
  return (
    <>
      <button type="button" className="all-network" popoverTarget="network">
        Network
        <svg viewBox="0 0 10 6" width="10" height="6" aria-hidden="true"><path d="M1 1l4 4 4-4" /></svg>
      </button>
      <div id="network" popover="auto" className="network">
        <h2>Market</h2>
        <dl>
          <Item label="TAO price" figures={[network.tao_usd]}>{show(network.tao_usd, dollars)}</Item>
          <Item label="Median 7d change" figures={[network.median_change_7d]}>{show(network.median_change_7d, signed)}</Item>
        </dl>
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
    </>
  )
}
