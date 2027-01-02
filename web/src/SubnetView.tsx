import { useEffect, useRef, useState, type RefObject } from 'react'
import { Choice } from './Choice.tsx'
import { COLUMNS, groupsIn } from './columns.ts'
import { FigureValue } from './FigureValue.tsx'
import { flagsShown, redSignals } from './flags.ts'
import { direction, price, show, signed, utcDay, utcMinute, whole } from './format.ts'
import { LineChart } from './LineChart.tsx'
import { place, quadrantOf } from './market.ts'
import type { Figure, Pass, Series, Subnet } from './pass.ts'
import { PassTime } from './PassTime.tsx'
import { nearest, type Point } from './points.ts'
import { Reasons } from './Reasons.tsx'
import { Share } from './Share.tsx'
import { Star } from './Star.tsx'
import './SubnetView.css'
import { backUrl, goBack } from './url.ts'

/** The height of a phone's pinned head, as in Phone.css. */
const HEAD = 52
const DAY_MS = 24 * 60 * 60_000
const PERIODS = {
  '7d': { step: 'hourly', days: 7 },
  '90d': { step: 'daily', days: 90 },
} as const
type Period = keyof typeof PERIODS

type Props = { pass: Pass; netuid: number; opened: boolean; now: number; phone?: boolean }

/** The Subnet view. `opened` is true when the viewer came here by a click or a key. */
export function SubnetView({ pass, netuid, opened, now, phone = false }: Props) {
  const back = useRef<HTMLAnchorElement>(null)
  // A cold load leaves the focus alone.
  useEffect(() => {
    if (opened) back.current?.focus({ preventScroll: true })
  }, [opened, netuid])
  const subnet = pass.subnets?.find((candidate) => candidate.netuid === netuid)
  const lead = useRef<HTMLDivElement>(null)
  const isCompact = useScrolledPast(lead, phone)
  const { alpha_price, change_7d } = subnet?.figures ?? {}
  return (
    <main className={`subnet${phone ? ' phone' : ''}${opened ? ' opened' : ''}`}>
      <div className="page-head">
        <a ref={back} className="quiet back" href={backUrl()} onClick={goBack}>
          ← Back
        </a>
        {isCompact && subnet && (
          <p className="compact" aria-hidden="true">
            <b>{subnet.name || `SN${netuid}`}</b> {show(alpha_price, price)} {doubt(alpha_price)}{' '}
            <span className={direction(change_7d?.value)}>{show(change_7d, signed)}</span> {doubt(change_7d)}
          </p>
        )}
        {phone && subnet && <Star subnet={subnet} />}
      </div>
      {subnet ? (
        <Details key={`${netuid}-${subnet.registered_at}`} subnet={subnet} pass={pass} lead={lead} phone={phone} now={now} />
      ) : (
        <>
          <h2>SN{netuid}</h2>
          <p>No subnet has netuid {netuid} in this pass. The netuid is unused, or its subnet was deregistered.</p>
        </>
      )}
    </main>
  )
}

/** The status of a figure that is not ok, where there is no room for its mark. */
const doubt = (figure?: Figure) => figure?.status && figure.status !== 'ok' && <small>{figure.status}</small>

/** When a signal started. Live passes, and so signals, go back to 24 December 2026. */
const onSince = (since: string | null) => (since ? `since ${utcMinute(since)}` : 'since before 24 December')

/** True when the element went off the top of the window. */
function useScrolledPast(element: RefObject<HTMLElement | null>, isUsed: boolean) {
  const [isPast, setIsPast] = useState(false)
  useEffect(() => {
    if (!isUsed || !element.current) return
    const observer = new IntersectionObserver(
      ([entry]) => setIsPast(!entry.isIntersecting && entry.boundingClientRect.top < HEAD),
      { rootMargin: `-${HEAD}px 0px 0px 0px` },
    )
    observer.observe(element.current)
    return () => observer.disconnect()
  }, [element, isUsed])
  return isUsed && isPast
}

type DetailsProps = Pick<Props, 'pass' | 'now'> & { subnet: Subnet; lead: RefObject<HTMLDivElement | null>; phone: boolean }

function Details({ subnet, pass, lead, phone, now }: DetailsProps) {
  const { netuid, name, figures = {}, registered_at, registered_time } = subnet
  const changed = pass.changed?.find((entry) => entry.netuid === netuid)
  const standing = [
    ...(subnet.turning_points ?? []).map((signal) => ({ ...signal, red: false })),
    ...redSignals(subnet).map((signal) => ({ ...signal, red: true })),
  ]
  const [period, setPeriod] = useState<Period>('7d')
  const [at, setAt] = useState<number>()
  const { step, days } = PERIODS[period]
  const passTime = pass.pass?.time ?? pass.times?.[step]?.at(-1) ?? ''
  const end = Date.parse(passTime)

  const points = (figure: keyof Series, every: 'hourly' | 'daily'): Point[] => {
    const times = pass.times?.[every] ?? []
    const values = subnet.series?.[every]?.[figure] ?? []
    const all = [...times.map((time, i) => ({ time: Date.parse(time), value: values[i] })), { time: end, value: figures[figure]?.value }]
    // A time with no reading leaves no point, and the line runs on to the next one.
    return all.filter((point): point is Point => point.value != null && !Number.isNaN(point.time))
  }
  const [prices, pools] = [points('alpha_price', step), points('pool_tao', step)]
  const owned = points('owner_alpha', step)
  const span = { from: end - days * DAY_MS, to: end, at, onPoint: setAt }
  const read = (line: Point[]) => (at === undefined || line.length < 2 ? undefined : nearest(line, at))
  const [priceThen, poolThen, ownedThen] = [read(prices), read(pools), read(owned)]
  const [placed] = place([subnet], 'price')

  /** The change over a period. 90 days is no figure of the pass, so it is read from the chart, when that covers
   * the period. The first daily reading can be up to 2 days inside it. */
  const change = (of: Period) => {
    if (of === '7d') return figures.change_7d?.value
    const [first] = points('alpha_price', 'daily')
    const isFull = first && first.time < end - (PERIODS['90d'].days - 2) * DAY_MS
    return isFull && figures.alpha_price?.value != null ? (figures.alpha_price.value / first.value - 1) * 100 : undefined
  }

  const periods = (
    <Choice
      name="period"
      legend="Chart period"
      className={phone ? 'periods' : undefined}
      value={period}
      onPick={(next) => {
        setPeriod(next)
        setAt(undefined)
      }}
      options={(Object.keys(PERIODS) as Period[]).map((value) => ({
        value,
        label: phone ? (
          <>
            {value}{' '}
            <span>
              <b className={direction(change(value))}>{signed(change(value) ?? undefined) || '–'}</b>{' '}
              {doubt(value === '7d' ? figures.change_7d : figures.alpha_price)}
            </span>
          </>
        ) : (
          value
        ),
      }))}
    />
  )

  return (
    <>
      <div className="title">
        <h2>
          <span className="netuid">SN{netuid}</span> {name}
        </h2>
        {!phone && <Star subnet={subnet} />}
        <Share
          time={pass.pass?.time}
          title={
            <>
              <span className="netuid">SN{netuid}</span> {name}
            </>
          }
        >
          <p className="price">
            <span className="value">
              {show(figures.alpha_price, price)}
            </span>{' '}
            TAO per alpha {doubt(figures.alpha_price)}
          </p>
          <LineChart label={`Alpha price, ${period}`} points={prices} height={Math.min(220, Math.max(80, innerHeight - 280))} format={price} {...span} at={undefined} onPoint={() => {}} />
          <dl>
            {(['change_7d', 'change_30d'] as const).map((of) => (
              <div key={of}>
                <dt>{of === 'change_7d' ? '7d' : '30d'}</dt>
                <dd className={direction(figures[of]?.value)}>
                  {show(figures[of], signed)} {doubt(figures[of])}
                </dd>
              </div>
            ))}
            <div>
              <dt>Quadrant</dt>
              <dd>{placed ? quadrantOf(placed) : 'Not placed'}</dd>
            </div>
          </dl>
          <p>
            Alpha price over {PERIODS[period].days} days {signed(change(period) ?? undefined)}
          </p>
        </Share>
      </div>
      <div ref={lead} className="lead">
        <p>
          <span className="value">
            {priceThen ? price(priceThen.value) : <FigureValue figure={figures.alpha_price} format={price} />}
          </span>{' '}
          TAO per alpha
          {priceThen && <span className="then">{utcMinute(new Date(priceThen.time).toISOString())}</span>}
        </p>
        {!phone && periods}
      </div>
      <LineChart label={`Alpha price, ${period}`} points={prices} height={phone ? 160 : 220} format={price} {...span} />
      {phone && periods}
      {phone && pass.pass?.time && (
        <p className="pass-time">
          <PassTime time={pass.pass.time} now={now} />
        </p>
      )}
      {changed && changed.reasons.length > 0 && (
        <section>
          <h3>{changed.below_floor ? 'Changed in the last 24 hours' : 'Why it is in Changed'}</h3>
          <Reasons subnet={subnet} reasons={changed.reasons} />
          {changed.below_floor && <p className="not-listed">Not in Changed: its Pool is under 1,000 TAO</p>}
        </section>
      )}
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
      {standing.length > 0 && (
        <section>
          <h3>Turning points and Red signals</h3>
          <ul className="flags">
            {standing.map(({ name, label, detail, rule, since, red }) => (
              <li key={name}>
                <span>
                  <span className={red ? 'red' : undefined}>{label}</span>
                  {detail && ` ${detail}`}
                  {since !== undefined && <small> {onSince(since)}</small>}
                </span>
                <small>{rule}</small>
              </li>
            ))}
          </ul>
        </section>
      )}
      {pass.changes_since && (subnet.changes?.length ?? 0) > 0 && (
        <section>
          <h3>Changed since {utcMinute(pass.changes_since)}</h3>
          <ul className="flags">
            {subnet.changes!.map(({ label, detail, red }, i) => (
              <li key={i}>
                <span className={red ? 'red' : undefined}>{label}</span>
                {detail && <small>{detail}</small>}
              </li>
            ))}
          </ul>
        </section>
      )}
      {subnet.flags && <FlagList subnet={subnet} />}
      {groupsIn(COLUMNS, pass.subnets ?? []).map((group) => (
        <section key={group}>
          <h3>{group}</h3>
          {group === 'Owner' && (
            <>
              <h4>
                Owner's alpha{' '}
                <span className="value">{ownedThen ? whole(ownedThen.value) : <FigureValue figure={figures.owner_alpha} format={whole} />}</span>
              </h4>
              <LineChart label={`Owner's alpha, ${period}`} points={owned} height={80} format={whole} {...span} />
            </>
          )}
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

/** The flags that apply, each with its rule, and any that could not be read. The Red signals are listed above it. */
function FlagList({ subnet }: { subnet: Subnet }) {
  const { flags = {} } = subnet
  const all = flagsShown(subnet)
  const shown = all.filter(({ name }) => !redSignals(subnet).some((red) => red.name === name))
  if (all.length > 0 && shown.length === 0) return null
  return (
    <section>
      <h3>{shown.length < all.length ? 'Other flags' : 'Flags'}</h3>
      {shown.length === 0 && <p>No flags.</p>}
      <ul className="flags">
        {shown.map(({ name, label, rule }) => (
          <li key={name}>
            <span>
              {flags[name]?.status === 'blank' && `${label} `}
              <FigureValue figure={flags[name]} format={() => label} />
            </span>
            <small>{rule}</small>
          </li>
        ))}
      </ul>
    </section>
  )
}
