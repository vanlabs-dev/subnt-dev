// PROTOTYPE, throwaway (issue 124). Works out the first look in the browser from one frozen pass:
// the rules of issue 122 and the order of issue 123. The real one belongs in the collector.
import type { Pass, Subnet } from '../pass.ts'

export type Kind = 'owner' | 'red' | 'price' | 'lending' | 'turning' | 'registered' | 'cleared'
/** `hoursAgo` is a stand-in, except for a price move: the pass JSON has no start times yet. */
export type Reason = { kind: Kind; label: string; detail?: string; hoursAgo?: number; standIn?: boolean }
export type Point = { time: number; price: number }
export type Listed = {
  subnet: Subnet
  reasons: Reason[]
  first: boolean
  move?: number
  usual?: number
  times?: number
  /** Seven days of prices, the last at the pass. */
  points: Point[]
  /** The price 24 hours ago. */
  from?: number
  tag?: string
  small: boolean
}
export type News = { text: string; detail: string; time: number }
export type Look = { pass: Pass; now: number; since?: number; main: Listed[]; all: Listed[]; news: News[] }

export const DAYS = {
  today: '31 Dec 01:29, as it was',
  busy: '29 Dec 20:00, busy',
  calm: '25 Dec 20:00, calm',
  none: 'No subnet met the rules',
  nopass: 'No pass 24 hours ago',
} as const
export type Day = keyof typeof DAYS

const HOUR = 3_600_000
const DAY = 24 * HOUR
const FLOOR = 1000
const ORDER: Kind[] = ['owner', 'red', 'price', 'lending', 'turning', 'registered', 'cleared']

const REAL: Record<number, Reason[]> = {
  12: [
    { kind: 'owner', label: 'Owner share rose', detail: '18.0% to 33.0% of emission', hoursAgo: 2 },
    { kind: 'owner', label: 'Owner lock fell', detail: '82.0%, more than decay allows', hoursAgo: 9 },
    { kind: 'red', label: 'Emission burn high', hoursAgo: 2 },
  ],
  16: [{ kind: 'turning', label: 'Turning up', detail: '−36.1% over 30d, +7.3% over 7d', hoursAgo: 2 }],
  47: [{ kind: 'lending', label: 'Net shorts opened', detail: '6.8% of the Pool', hoursAgo: 5 }],
  60: [{ kind: 'lending', label: 'Net shorts opened', detail: '5.2% of the Pool', hoursAgo: 6 }],
  66: [{ kind: 'turning', label: 'Turning down', detail: '+157.2% over 30d, −21.0% over 7d', hoursAgo: 14 }],
  70: [{ kind: 'red', label: 'Emission burn high', hoursAgo: 11 }],
  74: [{ kind: 'turning', label: 'Turning down', detail: '+38.5% over 30d, −27.8% over 7d', hoursAgo: 17 }],
  100: [{ kind: 'owner', label: 'Owner changed', hoursAgo: 3 }],
  140: [{ kind: 'lending', label: 'Net shorts closed', detail: '7.7% of the Pool', hoursAgo: 8 }],
}
// The public JSON has no owner events, lending or signals for past days. These only fill the layout.
const STAND_IN: Record<number, Reason[]> = {
  41: [{ kind: 'owner', label: 'Owner outflow', detail: '4.1% of the Pool, sold the same day', hoursAgo: 7, standIn: true }],
  9: [
    { kind: 'red', label: 'Gate fell below 0.9', detail: '0.94 to 0.71', hoursAgo: 4, standIn: true },
    { kind: 'lending', label: 'Net shorts opened', detail: '8.3% of the Pool', hoursAgo: 5, standIn: true },
  ],
}
const CAPS: [string, string][] = [
  ['Short cap', '20% to 30%'],
  ['Long cap', '10% to 20%'],
]

const change = (from?: number | null, to?: number | null) => (from && to ? (to / from - 1) * 100 : undefined)
const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b)
  const half = sorted.length >> 1
  return sorted.length % 2 ? sorted[half] : (sorted[half - 1] + sorted[half]) / 2
}
const isLeverage = (label: string) => label === 'Held up by longs' || label === 'Shorts at the cap'

export function look(pass: Pass, day: Day): Look {
  const taken = Date.parse(pass.pass!.time!)
  const now = day === 'busy' ? Date.parse('2026-12-29T20:00:00Z') : day === 'calm' ? Date.parse('2026-12-25T20:00:00Z') : taken
  const isPast = now !== taken
  const hourly = pass.times!.hourly!.map((time) => Date.parse(time))
  const daily = pass.times!.daily!.map((time) => Date.parse(time))
  const given = isPast ? (day === 'busy' ? STAND_IN : {}) : REAL

  const listed: Listed[] = []
  const subnets = pass.subnets!.flatMap((subnet) => {
    const born = Date.parse(subnet.registered_time ?? '') || 0
    if (born > now) return []
    const line = (name: 'alpha_price' | 'pool_tao') => {
      const of = (times: number[], values?: (number | null)[]) =>
        times.flatMap((time, i) => (values?.[i] && time <= now ? [{ time, price: values[i]! }] : []))
      const hours = of(hourly, subnet.series?.hourly?.[name])
      const days = of(daily, subnet.series?.daily?.[name])
      const end = subnet.figures?.[name]?.value
      if (!isPast && end) hours.push({ time: now, price: end })
      return { hours, days, points: [...days.filter(({ time }) => time < (hours[0]?.time ?? now)), ...hours] }
    }
    const price = line('alpha_price')
    const pool = line('pool_tao')
    const at = (points: Point[], time: number, reach: number) => {
      const near = points.reduce<Point | undefined>((best, one) => (!best || Math.abs(one.time - time) < Math.abs(best.time - time) ? one : best), undefined)
      return near && Math.abs(near.time - time) <= reach ? near.price : undefined
    }
    const end = price.points.at(-1)?.price
    const from = at(price.points, now - DAY, 2 * HOUR)
    const move = change(from, end)

    const before = price.days.filter(({ time }) => time <= now - DAY).slice(-31)
    const steps = before.slice(1).map((one, i) => Math.abs(change(before[i].price, one.price)!))
    const usual = steps.length >= 13 ? median(steps) : undefined
    const limit = usual === undefined ? Infinity : Math.max(5, 3 * usual)
    // Listed from the limit, and held until the move falls below half of it.
    let holds = false
    let since: number | undefined
    for (const { time, price: then } of price.hours) {
      const size = Math.abs(change(at(price.points, time - DAY, 2 * HOUR), then) ?? 0)
      if (!holds && size >= limit) [holds, since] = [true, time]
      else if (holds && size < limit / 2) holds = false
    }

    const reasons = [...(given[subnet.netuid!] ?? [])]
    if (holds && move !== undefined && usual)
      reasons.push({
        kind: 'price',
        label: move > 0 ? 'Price up' : 'Price down',
        detail: `usual day ${usual < 0.1 ? 'under 0.1' : usual.toFixed(1)}%`,
        hoursAgo: Math.min(24, (now - since!) / HOUR),
      })
    if (born > now - DAY) reasons.push({ kind: 'registered', label: 'New subnet', detail: 'registered', hoursAgo: (now - born) / HOUR })
    reasons.sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind))

    const figures = { ...subnet.figures }
    if (isPast) {
      figures.alpha_price = { value: end, status: 'ok' }
      figures.pool_tao = { value: pool.points.at(-1)?.price, status: 'ok' }
      figures.change_7d = { value: change(at(price.points, now - 7 * DAY, DAY), end), status: 'ok' }
      figures.change_30d = { value: change(at(price.points, now - 30 * DAY, DAY), end), status: 'ok' }
      for (const name of ['change_7d_longs_out', 'change_30d_longs_out', 'net_flow_7d', 'long_held_premium', 'short_held_discount'] as const)
        delete figures[name]
    }
    const premium = figures.long_held_premium?.value ?? 0
    const discount = figures.short_held_discount?.value ?? 0
    const small = Math.max(pool.points.at(-1)?.price ?? 0, at(pool.points, now - DAY, 2 * HOUR) ?? 0) < FLOOR && !reasons.some(({ kind }) => kind === 'registered')
    const isListed = reasons.length > 0 && day !== 'none' && day !== 'nopass'
    const shown: Subnet = {
      ...subnet,
      figures,
      turning_points: [],
      red_signals: subnet.red_signals?.filter(({ label }) => !isLeverage(label)),
      // Only this gives a subnet its logo on the map.
      changes: isListed && !small ? [{ order: 0, label: '', detail: null, red: false }] : [],
    }
    if (isListed)
      listed.push({
        subnet: shown,
        reasons,
        first: reasons.some(({ kind }) => kind === 'owner' || kind === 'red'),
        move,
        usual,
        times: usual && move !== undefined ? Math.abs(move) / usual : undefined,
        points: price.points.filter(({ time }) => time >= now - 7 * DAY),
        from,
        tag: premium >= 5 ? `Held up by longs ${premium.toFixed(0)}%` : discount >= 5 ? `Held down by shorts ${discount.toFixed(0)}%` : undefined,
        small,
      })
    return [shown]
  })
  listed.sort((a, b) => Number(b.first) - Number(a.first) || (b.times ?? -1) - (a.times ?? -1))
  const capTime = Date.parse('2026-12-29T19:59:36Z')
  return {
    pass: { ...pass, pass: { ...pass.pass, time: new Date(now).toISOString() }, subnets },
    now,
    since: day === 'nopass' ? undefined : now - DAY,
    all: listed,
    main: listed.filter(({ small }) => !small),
    news: day === 'busy' ? CAPS.map(([text, detail]) => ({ text, detail, time: capTime })) : [],
  }
}
