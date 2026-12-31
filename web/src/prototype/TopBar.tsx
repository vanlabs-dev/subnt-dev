// PROTOTYPE, throwaway (issue 129, round 4). The Network band has no bar: it heads the panel.
// The week's breadth has four shapes. Edge is a card beside the map (MarketMap.tsx), one bar for four subnets. Histogram is
// after Binance's price change distribution. Split is one line in the panel. Sorted is the first try, kept to compare.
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

export const STRIPS = { edge: 'Map edge', hist: 'Histogram', split: 'Split line', sorted: 'Sorted bars' }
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

/** The name and the network head the panel, and the map takes the whole window. */
export const PanelHead = ({ strip, ...props }: Props & { strip: Strip }) => (
  <>
    <header className={strip === 'split' ? 'panel-head no-rule' : 'panel-head'} aria-label="Network band">
      <Brand {...props} />
      <Tao {...props} />
      <Network {...props} />
    </header>
    {strip === 'split' && <Split pass={props.pass} />}
  </>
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

const movesOf = (pass: Pass) => (pass.subnets ?? []).flatMap(({ figures }) => figures?.change_7d?.value ?? [])
const countOf = (moves: number[], way: string) => moves.filter((move) => direction(move) === way).length

const EDGES = [-20, -10, -5, -3, -1, 0, 1, 3, 5, 10, 20]

/** 2. How many subnets moved by how much. A bar is a range, so its height is a count and the whole has a shape. */
export function Histogram({ pass }: { pass: Pass }) {
  const [over, setOver] = useState<number>()
  const moves = movesOf(pass)
  const bins = [-Infinity, ...EDGES].map((low, i) => {
    const high = EDGES[i] ?? Infinity
    return { low, high, count: moves.filter((move) => (high <= 0 ? move >= low && move < high : low === 0 ? move >= 0 && move < high : move >= low && move < high)).length }
  })
  const most = Math.max(1, ...bins.map(({ count }) => count))
  const at = over === undefined ? undefined : bins[over]
  const text = (n: number) => `${n > 0 ? '+' : n ? '−' : ''}${Math.abs(n)}%`
  return (
    <figure className="hist" onPointerLeave={() => setOver(undefined)}>
      <figcaption><b>{countOf(moves, 'down')}</b> down</figcaption>
      <div className="bins" role="img" aria-label={bins.map(({ low, high, count }) => `${count} from ${low} to ${high} percent`).join(', ')}>
        {bins.map(({ low, count }, i) => (
          <div key={low} className={`${low < 0 ? 'down' : 'up'} ${over === i ? 'lit' : ''}`} onPointerEnter={() => setOver(i)}>
            <i style={{ height: `${Math.max(3, (count / most) * 100)}%` }} />
          </div>
        ))}
      </div>
      <figcaption><b>{countOf(moves, 'up')}</b> up</figcaption>
      <p>
        {at ? (
          <><b>{at.count}</b> {at.low === -Infinity ? `under ${text(at.high)}` : at.high === Infinity ? `over ${text(at.low)}` : `from ${text(at.low)} to ${text(at.high)}`}</>
        ) : (
          <>median <b>{show(pass.network?.median_change_7d, signed)}</b>, 7 days</>
        )}
      </p>
    </figure>
  )
}

/** 3. The line under the panel's head, cut where the falling subnets end and the rising ones begin. */
function Split({ pass }: { pass: Pass }) {
  const moves = movesOf(pass)
  const [down, up] = [countOf(moves, 'down'), countOf(moves, 'up')]
  return (
    <figure className="split">
      <div aria-hidden="true"><i className="down" style={{ flexGrow: down }} /><i className="up" style={{ flexGrow: up }} /></div>
      <figcaption>
        <span><b>{down}</b> down</span>
        <span>median <b>{show(pass.network?.median_change_7d, signed)}</b>, 7 days</span>
        <span><b>{up}</b> up</span>
      </figcaption>
    </figure>
  )
}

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
