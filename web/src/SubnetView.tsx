import { useEffect, useRef, useState } from 'react'
import { Choice } from './Choice.tsx'
import { COLUMNS, groupsIn } from './columns.ts'
import { FigureValue } from './FigureValue.tsx'
import { price, utcDay, utcMinute, whole } from './format.ts'
import { LineChart } from './LineChart.tsx'
import { place, quadrantOf } from './market.ts'
import type { Pass, Subnet } from './pass.ts'
import { nearest, type Point } from './points.ts'
import { Star } from './Star.tsx'
import './SubnetView.css'
import { backUrl, goBack } from './url.ts'

const DAY_MS = 24 * 60 * 60_000
const PERIODS = {
  '7d': { step: 'hourly', days: 7 },
  '90d': { step: 'daily', days: 90 },
} as const
type Period = keyof typeof PERIODS

type Props = { pass: Pass; netuid: number; opened: boolean }

/** The Subnet view. `opened` is true when the viewer came here by a click or a key. */
export function SubnetView({ pass, netuid, opened }: Props) {
  const back = useRef<HTMLAnchorElement>(null)
  // A cold load leaves the focus alone.
  useEffect(() => {
    if (opened) back.current?.focus({ preventScroll: true })
  }, [opened, netuid])
  const subnet = pass.subnets?.find((candidate) => candidate.netuid === netuid)
  return (
    <main className="subnet">
      <a ref={back} className="quiet" href={backUrl()} onClick={goBack}>
        ← Back
      </a>
      {subnet ? (
        <Details key={`${netuid}-${subnet.registered_at}`} subnet={subnet} pass={pass} />
      ) : (
        <>
          <h2>SN{netuid}</h2>
          <p>No subnet has netuid {netuid} in this pass. The netuid is unused, or its subnet was deregistered.</p>
        </>
      )}
    </main>
  )
}

function Details({ subnet, pass }: { subnet: Subnet; pass: Pass }) {
  const { netuid, name, figures = {}, registered_at, registered_time } = subnet
  const [period, setPeriod] = useState<Period>('7d')
  const [at, setAt] = useState<number>()
  const { step, days } = PERIODS[period]
  const now = Date.parse(pass.pass?.time ?? pass.times?.[step]?.at(-1) ?? '')

  const points = (figure: 'alpha_price' | 'pool_tao'): Point[] => {
    const times = pass.times?.[step] ?? []
    const values = subnet.series?.[step]?.[figure] ?? []
    const all = [...times.map((time, i) => ({ time: Date.parse(time), value: values[i] })), { time: now, value: figures[figure]?.value }]
    // A time with no reading leaves no point, and the line runs on to the next one.
    return all.filter((point): point is Point => point.value != null && !Number.isNaN(point.time))
  }
  const [prices, pools] = [points('alpha_price'), points('pool_tao')]
  const span = { from: now - days * DAY_MS, to: now, at, onPoint: setAt }
  const read = (line: Point[]) => (at === undefined || line.length < 2 ? undefined : nearest(line, at))
  const [priceThen, poolThen] = [read(prices), read(pools)]
  const [placed] = place([subnet], 'price')

  return (
    <>
      <div className="title">
        <h2>
          <span className="netuid">SN{netuid}</span> {name}
        </h2>
        <Star subnet={subnet} />
      </div>
      <div className="lead">
        <p>
          <span className="value">
            {priceThen ? price(priceThen.value) : <FigureValue figure={figures.alpha_price} format={price} />}
          </span>{' '}
          TAO per alpha
          {priceThen && <span className="then">{utcMinute(new Date(priceThen.time).toISOString())}</span>}
        </p>
        <Choice
          name="period"
          legend="Chart period"
          value={period}
          onPick={(next) => {
            setPeriod(next)
            setAt(undefined)
          }}
          options={(Object.keys(PERIODS) as Period[]).map((value) => ({ value, label: value }))}
        />
      </div>
      <LineChart label={`Alpha price, ${period}`} points={prices} height={220} format={price} {...span} />
      <h3>
        Pool TAO <span className="value">{poolThen ? whole(poolThen.value) : <FigureValue figure={figures.pool_tao} format={whole} />}</span>
      </h3>
      <LineChart label={`Pool TAO, ${period}`} points={pools} height={80} format={whole} {...span} />

      <dl className="facts">
        <div>
          <dt>Quadrant</dt>
          <dd>{placed ? quadrantOf(placed) : 'Not placed: it needs its 7d and 30d changes'}</dd>
        </div>
        <div>
          <dt>Registered</dt>
          <dd>
            {registered_time && utcDay(registered_time)}
            {registered_at !== undefined && <small> block {whole(registered_at)}</small>}
          </dd>
        </div>
      </dl>
      {groupsIn(pass.subnets ?? []).map((group) => (
        <section key={group}>
          <h3>{group}</h3>
          <dl>
            {COLUMNS.filter((column) => column.group === group).map((column) => (
              <div key={column.name}>
                <dt title={column.help}>{column.label}</dt>
                <dd>
                  <FigureValue figure={figures[column.name]} format={column.format} />
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </>
  )
}
