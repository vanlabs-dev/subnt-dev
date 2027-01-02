// The front page on a wide screen: Changed and search, in the panel over the map.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import App from './App.tsx'
import olderJson from './fixtures/pass-older.json'
import passJson from './fixtures/pass.json'

beforeEach(() =>
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    disconnect() {}
  }),
)
afterEach(() => {
  star()
  cleanup()
  vi.unstubAllGlobals()
})

/** Stars these subnets and no other, as another tab does. */
function star(...netuids: number[]) {
  localStorage.setItem('watchlist', JSON.stringify(netuids.map((netuid) => ({ netuid }))))
  act(() => void dispatchEvent(new StorageEvent('storage', { key: 'watchlist' })))
}

async function open(body: unknown = passJson, path = '/') {
  cleanup()
  history.replaceState(null, '', path)
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify(body)))
  render(<App />)
  await screen.findByRole('main')
  await act(async () => {})
}

const panel = () => within(screen.getByRole('complementary', { name: 'Changed' }))
const rows = () => panel().queryAllByRole('listitem').filter((row) => !row.closest('[popover], section'))
const names = () => rows().map((row) => within(row).getByRole('link').textContent)
const heading = () => panel().getByRole('heading', { level: 2 }).textContent
const more = () => panel().getByRole('button', { name: /^\d+ more$/ })
const find = (text: string) => fireEvent.change(screen.getByRole('searchbox'), { target: { value: text } })

const ok = (value: number) => ({ value, status: 'ok' })
const reason = (kind: string, label: string, detail: string | null = null, red?: boolean) => ({ kind, label, detail, since: null, red })
const entry = (netuid: number, reasons = [reason('price', 'Price up', '+9.0% in 24h')], below_floor = false) => ({
  netuid, group: 2, reasons, multiple: 1, below_floor,
})

const FIRST = ['Horde', 'MoirAI', 'Noah', 'NIOME', 'Desearch', 'cascade']
const REST = ['REAX', 'Bitsec.ai', 'Liquidity', 'Targon', 'Leadpoet', 'Almanac', 'Actual', 'hoτfloaτ', 'Tidepool']

test('the page opens on Changed: the first 6 in the order of the pass, and "N more" opens the rest', async () => {
  await open()
  expect(names()).toEqual(FIRST)
  // All of the list, without the three below the Pool floor.
  expect(heading()).toBe('Changed 15')
  expect(more().textContent).toBe('9 more')
  fireEvent.click(more())
  expect(names()).toEqual([...FIRST, ...REST])
  expect(heading()).toBe('Changed 15')
  fireEvent.click(panel().getByRole('button', { name: 'Show the first 6' }))
  expect(names()).toEqual(FIRST)
})

test('a row has its 24h chart, its 24h move and every reason, and its name opens the Subnet view', async () => {
  await open()
  fireEvent.click(more())
  const reax = rows()[names().indexOf('REAX')]
  expect(within(reax).getByRole('img', { name: 'Price, 24 hours' })).toBeTruthy()
  expect(reax.querySelector('.fact')!.textContent).toBe('+16.4%24h')
  expect([...reax.querySelectorAll('.reasons p')].map((line) => line.textContent)).toEqual([
    'Price up +16.4% in 24h, Usual move 2.4%',
    'Net shorts closed 6.2% of the Pool in 24h',
    'Turning up −25.4% over 30d, +32.4% over 7d, longs out',
  ])
  fireEvent.click(within(reax).getByRole('link', { name: 'REAX' }))
  expect(location.pathname).toBe('/sn/92')
})

test('a Red signal is amber, also when its owner did it, and nothing else is', async () => {
  await open()
  fireEvent.click(more())
  const amber = rows().flatMap((row) => [...row.querySelectorAll('.red')].map((one) => one.textContent))
  expect(amber).toEqual(['Owner sold', 'Near deregistration'])
})

test('the pass says which owner change is a Red signal, and the label does not matter', async () => {
  const reds = [
    reason('owner', 'Owner transfer', '8.0% of the pool, sold the same day', true),
    reason('owner', 'Owner sold', '3.0% of the pool', false),
    reason('red_signal', 'Contested'),
    // An older pass JSON does not say.
    reason('owner', 'Owner sold'),
  ]
  await open({ ...passJson, changed: [entry(12, reds)] })
  expect([...rows()[0].querySelectorAll('.red')].map((one) => one.textContent)).toEqual(['Owner transfer', 'Contested'])
})

const tags = (within: Element) => [...within.querySelectorAll('.leverage-tag')].map((tag) => tag.textContent)

test('standing leverage of 5% or more is a grey tag with its size, and nothing under 5% is', async () => {
  const one = (netuid: number, premium?: object, discount?: object) => ({
    netuid, name: `Number ${netuid}`, figures: { long_held_premium: premium, short_held_discount: discount },
    red_signals: [{ name: 'held_by_longs', label: 'Held up by longs', rule: 'A rule.', detail: null }],
  })
  const subnets = [
    one(1, ok(5), ok(4.99)),
    one(2, ok(4.99), ok(5)),
    one(3, { value: 12.34, status: 'stale', reason: 'Old.' }, ok(0)),
    one(4, { value: null, status: 'blank', reason: 'No answer.' }),
  ]
  await open({ compared_with: 'x', changed: subnets.map(({ netuid }) => entry(netuid)), subnets })
  expect(rows().map(tags)).toEqual([['Held up by longs 5.0%'], ['Held down by shorts 5.0%'], ['Held up by longs 12.3%◷Stale: Old.'], []])
  // The picked subnet has it too, and nothing of it is amber.
  expect(tags(screen.getByRole('region', { name: 'Picked subnet' }))).toEqual(['Held up by longs 5.0%'])
  expect(panel().queryByText(/./, { selector: '.red' })).toBeNull()
})

test('the 24h chart runs from 24 hours ago to the pass, over an hour with no reading', async () => {
  const hourly = Array.from({ length: 168 }, (_, i) => new Date(Date.UTC(2026, 11, 16, 20 + i)).toISOString())
  const prices: (number | null)[] = Array(168).fill(5)
  prices[150] = null
  // Just before the 24 hours.
  prices[142] = 1
  const one = { netuid: 7, name: 'Charted', figures: { alpha_price: ok(10) }, series: { hourly: { alpha_price: prices } } }
  await open({ pass: { time: '2026-12-23T18:59:24Z' }, times: { hourly }, compared_with: 'x', changed: [entry(7)], subnets: [one] })
  const points = rows()[0].querySelectorAll('polyline')[1].getAttribute('points')!.split(' ')
  // 24 hours and now, less the one with no reading.
  expect(points).toHaveLength(24)
  expect(points[0]).toBe('1.0,28.0')
  expect(points.at(-1)).toBe('95.0,2.0')
})

test('a blank 24h move says why', async () => {
  await open()
  fireEvent.click(more())
  const why = 'Blank: This subnet was not registered 24 hours ago.'
  expect(within(rows().at(-1)!).getByRole('button', { name: why })).toBeTruthy()
})

test('the rules and the order are in the words of the pass', async () => {
  const rules = { ...passJson.changed_rules, order: 'The order, in words.', floor: 'The floor, in words.' }
  await open({ ...passJson, changed_rules: rules })
  const words = panel().getByLabelText('Rules').textContent
  for (const { rule } of rules.reasons) expect(words).toContain(rule)
  for (const text of [rules.order, rules.floor, rules.hold, rules.network]) expect(words).toContain(text)
})

const lead = () => panel().queryByRole('region', { name: 'Picked subnet' })
const pick = (name: string) => within(rows()[names().indexOf(name)]).getByRole('button', { name: `Show ${name}` })
/** The subnets whose lines are on the shared chart. */
const lines = () => [...panel().getByRole('img', { name: /^Price change over 24 hours/ }).querySelectorAll('path')]

test('the first row leads the panel with its star, 24h move, every reason and the shared chart', async () => {
  await open()
  const horde = within(lead()!)
  expect(horde.getByRole('link', { name: 'Horde' }).getAttribute('href')).toBe('/sn/12')
  expect(horde.getByRole('button', { name: 'Watch Horde' })).toBeTruthy()
  expect(lead()!.querySelector('.figure')!.textContent).toBe('−54.1%')
  expect([...lead()!.querySelectorAll('.reasons p')].map((line) => line.textContent)).toEqual([
    'Owner sold 59.1% of the pool',
    'Price down −54.1% in 24h, Usual move 0.3%',
  ])
  expect(horde.getByRole('img', { name: 'Price change over 24 hours, Horde in front of 14 other subnets' })).toBeTruthy()
  expect(pick('Horde').getAttribute('aria-pressed')).toBe('true')
})

test('a row picks its subnet, and the name of the picked one opens the Subnet view', async () => {
  await open()
  // A button, so that Enter and Space pick it too.
  fireEvent.click(pick('Desearch'))
  expect(location.pathname).toBe('/')
  expect(rows().map((row) => within(row).getByRole('button', { name: /^Show / }).getAttribute('aria-pressed'))).toEqual(
    FIRST.map((name) => String(name === 'Desearch')),
  )
  expect(panel().getByRole('img', { name: /Desearch in front/ })).toBeTruthy()
  // Drawn last, so that it is in front.
  expect(lines().at(-1)!.getAttribute('class')).toBe('front up')
  fireEvent.click(within(lead()!).getByRole('link', { name: 'Desearch' }))
  expect(location.pathname).toBe('/sn/22')
})

test('the shared chart has a line for each listed subnet, and none for one below the floor', async () => {
  await open()
  // 15 in the count, 6 in view, and 3 below the floor.
  expect(lines()).toHaveLength(15)
  expect(lines().filter((line) => line.classList.contains('front'))).toHaveLength(1)
})

/** A made-up subnet at 10, with a price for each of the 24 hours before the pass. */
const charted = (netuid: number, prices: (number | null)[], change_24h: unknown = ok(0)) => ({
  netuid, name: `Made ${netuid}`, figures: { alpha_price: ok(10), change_24h }, series: { hourly: { alpha_price: prices } },
})
const made = (...subnets: { netuid: number }[]) => ({
  pass: { time: '2026-12-23T18:59:24Z' },
  times: { hourly: Array.from({ length: 24 }, (_, i) => new Date(Date.UTC(2026, 11, 22, 19 + i)).toISOString()) },
  compared_with: 'x',
  changed: subnets.map(({ netuid }) => entry(netuid)),
  subnets,
})
const heights = (line: Element) => [...line.getAttribute('d')!.matchAll(/,([\d.]+)/g)].map(([, y]) => Number(y))

test('missing hours break the line', async () => {
  const gaps: (number | null)[] = Array(24).fill(10)
  gaps[5] = gaps[6] = gaps[20] = null
  await open(made(charted(1, gaps), charted(2, Array(24).fill(10))))
  const [whole, broken] = lines().map((line) => line.getAttribute('d')!.match(/M/g)!.length)
  expect([whole, broken]).toEqual([1, 3])
})

test('every line is on one scale, from its price 24 hours ago', async () => {
  // From 20 to 10, and from 8 to 10.
  await open(made(charted(1, Array(24).fill(20), ok(-50)), charted(2, Array(24).fill(8), ok(25))))
  const [riser, faller] = lines().map(heights)
  // Both start level, at 0%.
  expect(riser[0]).toBe(faller[0])
  expect(riser.at(-1)).toBe(0)
  expect(faller.at(-1)).toBe(100)
  expect(riser[0]).toBeCloseTo(100 / 3, 1)
})

test('a subnet with no price 24 hours ago starts from its first one, and one with no price has no line', async () => {
  const young = [...Array(20).fill(null), 5, 5, 5, 5]
  const blank = { netuid: 2, name: 'Blank', figures: {} }
  await open(made(charted(1, young, { value: null, status: 'blank', reason: 'Too new.' }), blank))
  expect(lines()).toHaveLength(1)
  expect(heights(lines()[0]).at(-1)).toBe(0)
  await open(made(blank))
  expect(lead()).toBeTruthy()
  expect(panel().queryByRole('img', { name: /^Price change/ })).toBeNull()
})

test('the pointer reads the picked line at that hour', async () => {
  await open()
  const plot = lines()[0].closest('div')!
  plot.getBoundingClientRect = () => ({ left: 0, width: 240 }) as DOMRect
  fireEvent.pointerMove(plot, { clientX: 120 })
  expect(lead()!.textContent).toContain('07:00 UTC −53.8%')
  fireEvent.pointerLeave(plot)
  expect(lead()!.textContent).not.toContain('UTC')
})

test('a new pass keeps the picked subnet while it is listed, and then picks the first', async () => {
  vi.useFakeTimers()
  const reload = async (changed: unknown) => {
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ ...passJson, changed })))
    await act(() => vi.advanceTimersByTimeAsync(5 * 60_000))
  }
  const title = () => within(lead()!).getByRole('heading').textContent
  try {
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify(passJson)))
    render(<App />)
    await act(() => vi.advanceTimersByTimeAsync(0))
    expect(title()).toBe('Horde')
    // Also the one that the page picked itself.
    await reload([entry(22), entry(91), entry(12)])
    expect(title()).toBe('Horde')
    fireEvent.click(pick('cascade'))
    await reload([entry(22), entry(12), entry(91)])
    expect(title()).toBe('cascade')
    await reload([entry(22), entry(12)])
    expect(title()).toBe('Desearch')
    await reload([])
    expect(lead()).toBeNull()
  } finally {
    vi.useRealTimers()
  }
})

test('Back to the Screener keeps the picked subnet and the opened list', async () => {
  await open()
  fireEvent.click(more())
  fireEvent.click(pick('Targon'))
  fireEvent.click(within(rows()[names().indexOf('REAX')]).getByRole('link', { name: 'REAX' }))
  expect(location.pathname).toBe('/sn/92')
  fireEvent.click(screen.getByRole('link', { name: /Back/ }))
  await waitFor(() => expect(within(lead()!).getByRole('heading').textContent).toBe('Targon'))
  expect(names()).toEqual([...FIRST, ...REST])
})

test('matches take the place of the picked subnet too', async () => {
  await open()
  find('chut')
  expect(lead()).toBeNull()
  fireEvent.click(rows()[0].querySelector('a')!)
  expect(location.pathname).toBe('/sn/64')
})

const QUIET = 'No subnet met the rules in the last 24 hours.'
const NOT_YET = 'Red signals, Turning points and owner changes cannot be compared yet.'
const NO_FIELD = 'This pass cannot be compared with the one from 24 hours ago.'

test.each([
  ['nothing met the rules', { changed: [] }, 'Changed 0', [QUIET], 0],
  ['only subnets below the floor did', { changed: [entry(131, undefined, true)] }, 'Changed 0', [QUIET], 0],
  ['there is no pass to compare with', { changed: [], compared_with: null }, 'Changed –', [NOT_YET], 0],
  ['there is none, but a price moved', { changed: [entry(64)], compared_with: null }, 'Changed 1', [NOT_YET], 1],
  ['the pass has no Changed', { changed: undefined, compared_with: undefined }, 'Changed –', [NO_FIELD], 0],
])('when %s, the page says so', async (_, fields, title, notes, count) => {
  await open({ ...passJson, ...fields })
  expect(heading()).toBe(title)
  expect([QUIET, NOT_YET, NO_FIELD].filter((note) => panel().queryByText(note))).toEqual(notes)
  expect(rows()).toHaveLength(count)
  expect(Boolean(lead())).toBe(count > 0)
  expect(panel().queryAllByRole('img', { name: /^Price change/ })).toHaveLength(count)
  expect(panel().queryByRole('button', { name: /^\d+ more$/ })).toBeNull()
})

/** The pass with no net lending on any subnet, as when a block of the day is not read. */
const noLending = () => {
  const blank = { value: null, status: 'blank', reason: 'A block of the last 24 hours was not read.' }
  const subnets = passJson.subnets.map((subnet) => ({ ...subnet, figures: { ...subnet.figures, net_shorts_24h: blank, net_longs_24h: blank } }))
  return { ...passJson, subnets }
}
const NO_LENDING = 'Lending cannot be compared yet.'

test.each([
  ['nothing is listed', { changed: [] }, 'Changed –', NO_LENDING],
  ['a price moved', { changed: [entry(64)] }, 'Changed 1', NO_LENDING],
  ['there is no pass to compare with', { changed: [], compared_with: null }, 'Changed –', `${NOT_YET} ${NO_LENDING}`],
  ['the pass has no Changed', { changed: undefined, compared_with: undefined }, 'Changed –', NO_FIELD],
])('with net lending blank for every subnet and %s, the page claims no quiet day', async (_, fields, title, note) => {
  await open({ ...noLending(), ...fields })
  expect(heading()).toBe(title)
  expect(panel().getByText(note)).toBeTruthy()
  expect(panel().queryByText(QUIET)).toBeNull()
  // The post needs a listed subnet, and a pass to compare with.
  expect(Boolean(panel().queryByRole('button', { name: 'Share' }))).toBe(title === 'Changed 1')
})

test('net lending that is blank for some subnets only, or has no field, adds no words', async () => {
  const [first, ...rest] = noLending().subnets
  await open({ ...passJson, changed: [], subnets: [first, ...passJson.subnets.slice(1)] })
  expect(panel().getByText(QUIET)).toBeTruthy()
  const older = [first, ...rest].map((subnet) => ({ ...subnet, figures: { ...subnet.figures, net_shorts_24h: undefined, net_longs_24h: undefined } }))
  await open({ ...passJson, changed: [], subnets: older })
  expect(heading()).toBe('Changed 0')
  expect(panel().getByText(QUIET)).toBeTruthy()
})

test('the older pass JSON opens, and can be searched', async () => {
  await open(olderJson)
  expect(heading()).toBe('Changed –')
  expect(panel().getByText(NO_FIELD)).toBeTruthy()
  expect(panel().queryByRole('button', { name: 'Rules' })).toBeNull()
  find('chutes')
  expect(names()).toEqual(['Chutes'])
  expect(document.body.textContent).not.toMatch(/undefined|NaN|null/)
})

test('matches replace the list as the viewer types, and clearing brings it back', async () => {
  await open()
  // Not in Changed.
  find('chut')
  expect(names()).toEqual(['Chutes'])
  expect(panel().queryByRole('heading', { level: 2 })).toBeNull()
  // Below the Pool floor.
  find('sn131')
  expect(names()).toEqual(['Unidroid'])
  find('nothing like this')
  expect(names()).toEqual([])
  expect(panel().getByText('No subnet matches “nothing like this”.')).toBeTruthy()
  find('')
  expect(names()).toEqual(FIRST)
})

test('Enter opens the first match', async () => {
  await open()
  find('4')
  // Netuid 4 itself, then the longer netuids that start with it.
  expect(names()[0]).toBe('Targon')
  expect(names().length).toBeGreaterThan(1)
  fireEvent.submit(screen.getByRole('search'))
  expect(location.pathname).toBe('/sn/4')
})

test.each(['/?list=Watchlist', '/?list=Red+signals', '/?view=lists', '/?view=lists&find=chut'])('%s opens the front page, with no tabs', async (path) => {
  await open(passJson, path)
  expect(names()).toEqual(FIRST)
  expect(panel().queryAllByRole('radio')).toEqual([])
  expect((screen.getByRole('searchbox') as HTMLInputElement).value).toBe('')
  expect(panel().getAllByRole('link').filter((link) => !link.getAttribute('href')!.startsWith('/sn/')).map((link) => link.textContent)).toEqual(['All subnets'])
})

const news = (label: string, detail: string | null = null) => ({
  kind: 'upgrade', label, detail, time: '2026-12-23T07:59:36Z', event: null,
})
const newsLine = () => panel().queryByRole('region', { name: 'Network news' })

test('Network news is one line with the newest, which opens all of it, and is never in the count', async () => {
  await open({ ...passJson, network_news: [news('Upgrade to spec 602'), news('Gate closed on 5 subnets', 'In the same pass as: Upgrade to spec 602')] })
  const line = within(newsLine()!)
  expect(line.getByRole('button').textContent).toBe('Upgrade to spec 6021 more')
  // jsdom does not hide a closed menu.
  const all = line.getByLabelText('All Network news').textContent
  expect(all).toContain('2026-12-23 07:59 UTC')
  expect(all).toContain('Gate closed on 5 subnets In the same pass as: Upgrade to spec 602')
  expect(heading()).toBe('Changed 15')
  find('chut')
  expect(newsLine()).toBeNull()
})

test('one entry of Network news has its detail in the line', async () => {
  await open({ ...passJson, network_news: [news('Short cap', '10% to 20%')] })
  expect(within(newsLine()!).getByRole('button').textContent).toBe('Short cap 10% to 20%Details')
})

test.each([[[]], [undefined]])('with no Network news there is no line: %s', async (network_news) => {
  await open({ ...passJson, network_news })
  expect(newsLine()).toBeNull()
  expect(heading()).toBe('Changed 15')
})

const group = () => panel().queryByRole('region', { name: 'Starred subnets' })
const starredNames = () => within(group()!).queryAllByRole('listitem').map((row) => within(row).getByRole('link').textContent)
const starredLine = () => within(group()!).getAllByRole('link')[0]

test('starred subnets that changed are in a group, also below the floor, and the main list stays the same', async () => {
  await open()
  expect(group()).toBeNull()
  const before = names()
  // Horde, Unidroid below the floor, and Chutes, which did not change.
  star(64, 131, 12)
  expect(starredLine().textContent).toBe('2 of your 3 starred subnets changed')
  // In the order of the pass.
  expect(starredNames()).toEqual(['Horde', 'Unidroid'])
  const [horde] = within(group()!).getAllByRole('listitem')
  expect(horde.textContent).toBe('HordeOwner sold, Price down−54.1%')
  expect(horde.querySelector('.red')!.textContent).toBe('Owner sold')
  expect(heading()).toBe('Changed 15')
  expect(names()).toEqual(before)
  expect(lines()).toHaveLength(15)
  const marked = rows().filter((row) => within(row).getByRole('button', { name: /^Watch / }).getAttribute('aria-pressed') === 'true')
  expect(marked).toEqual([rows()[0]])
  fireEvent.click(more())
  expect(names()).toEqual([...FIRST, ...REST])
  fireEvent.click(within(group()!).getByRole('link', { name: 'Unidroid' }))
  expect(location.pathname).toBe('/sn/131')
})

test('with stars but no change, one line says so and opens All subnets with the Watchlist', async () => {
  await open()
  star(64, 3, 1, 2, 5)
  expect(starredLine().textContent).toBe('None of your 5 starred subnets changed')
  expect(starredNames()).toEqual([])
  fireEvent.click(starredLine())
  expect(location.search).toBe('?filter=watchlist&view=all')
})

test('a star updates the group at once', async () => {
  await open()
  fireEvent.click(within(rows()[1]).getByRole('button', { name: 'Watch MoirAI' }))
  expect(starredLine().textContent).toBe('Your starred subnet changed')
  expect(starredNames()).toEqual(['MoirAI'])
  fireEvent.click(within(group()!).getByRole('button', { name: 'Watch MoirAI' }))
  expect(group()).toBeNull()
})

test.each([
  ['it has no Changed', { changed: undefined, compared_with: undefined }, 'Your 2 starred subnets cannot be compared'],
  ['it has no pass to compare with', { changed: [], compared_with: null }, 'Your 2 starred subnets cannot be compared yet'],
  ['it has none, but a price moved', { changed: [entry(64)], compared_with: null }, 'At least 1 of your 2 starred subnets changed'],
  ['it has no net lending', { ...noLending(), changed: [] }, 'Your 2 starred subnets cannot be compared yet'],
])('the page does not claim that no starred subnet changed when %s', async (_, fields, line) => {
  await open({ ...passJson, ...fields })
  star(64, 3)
  expect(starredLine().textContent).toBe(line)
})

test('one star has its own words', async () => {
  await open()
  star(64)
  expect(starredLine().textContent).toBe('Your starred subnet did not change')
  await open(olderJson)
  expect(starredLine().textContent).toBe('Your starred subnet cannot be compared')
})

const IN_CHANGED = 'Why it is in Changed'
const BELOW_FLOOR = 'Changed in the last 24 hours'
/** The section under a heading of the Subnet view. */
const section = (name: string) => screen.queryByRole('heading', { name })?.parentElement ?? null
const reasonsIn = (of: Element) => [...of.querySelectorAll('.reasons p')].map((line) => line.textContent)

test('the Subnet view gives the reasons of the row, between the price and the Pool', async () => {
  await open()
  fireEvent.click(more())
  const row = rows()[names().indexOf('REAX')]
  const inRow = reasonsIn(row)
  expect(inRow).toHaveLength(3)
  fireEvent.click(within(row).getByRole('link', { name: 'REAX' }))
  const block = section(IN_CHANGED)!
  expect(reasonsIn(block)).toEqual(inRow)
  expect(block.textContent).not.toContain('Not in Changed')
  const order = [...document.querySelectorAll('main h3, main .chart')]
  const pool = screen.getByRole('heading', { name: /^Pool TAO/ })
  const at = order.indexOf(within(block).getByRole('heading'))
  expect(order[at - 1].getAttribute('class')).toContain('chart')
  expect(order[at + 1]).toBe(pool)
})

test.each([[], [137]])('below the Pool floor the Subnet view says why it is not in Changed, with stars %j', async (...stars: number[]) => {
  await open(passJson, '/sn/137')
  star(...stars)
  const block = section(BELOW_FLOOR)!
  expect(reasonsIn(block)).toEqual(['Owner outflow 11.5% of the pool'])
  expect(within(block).getByText('Not in Changed: its Pool is under 1,000 TAO')).toBeTruthy()
  expect(section(IN_CHANGED)).toBeNull()
})

test.each([
  ['a subnet with no reasons', passJson, 64],
  ['an older pass JSON', olderJson, 92],
])('%s has no block of reasons', async (_, body, netuid) => {
  await open(body, `/sn/${netuid}`)
  expect(screen.getByRole('heading', { name: /^Pool TAO/ })).toBeTruthy()
  expect(section(IN_CHANGED)).toBeNull()
  expect(section(BELOW_FLOOR)).toBeNull()
})

test('the Subnet view says since when each Turning point and Red signal is on', async () => {
  const signals = (path: string, body: unknown = passJson) =>
    open(body, path).then(() => [...section('Turning points and Red signals')!.querySelectorAll('li')].map((item) => item.textContent))
  const [turning, red] = await signals('/sn/92')
  expect(turning).toContain('since 2026-12-22 23:29 UTC')
  // It was on at the first live pass.
  expect(red).toContain('Contested')
  expect(red).toContain('since before 24 December')
  // An older pass JSON does not say.
  const undated = (signals: object[] = []) => signals.map((signal) => ({ ...signal, since: undefined }))
  const subnets = passJson.subnets.map((one) => ({ ...one, turning_points: undated(one.turning_points), red_signals: undated(one.red_signals) }))
  const older = await signals('/sn/92', { ...passJson, subnets })
  expect(older).toHaveLength(2)
  expect(older.join()).not.toContain('since')
})
