// The front page on a wide screen: Changed and search, in the panel over the map.
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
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
  cleanup()
  vi.unstubAllGlobals()
})

async function open(body: unknown = passJson, path = '/') {
  cleanup()
  history.replaceState(null, '', path)
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify(body)))
  render(<App />)
  await screen.findByRole('main')
  await act(async () => {})
}

const panel = () => within(screen.getByRole('complementary', { name: 'Changed' }))
const rows = () => panel().queryAllByRole('listitem').filter((row) => !row.closest('[popover]'))
const names = () => rows().map((row) => within(row).getByRole('link').textContent)
const heading = () => panel().getByRole('heading', { level: 2 }).textContent
const more = () => panel().getByRole('button', { name: /^\d+ more$/ })
const find = (text: string) => fireEvent.change(screen.getByRole('searchbox'), { target: { value: text } })

const ok = (value: number) => ({ value, status: 'ok' })
const reason = (kind: string, label: string, detail: string | null = null) => ({ kind, label, detail, since: null })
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
  expect([...reax.querySelectorAll('.signals p')].map((line) => line.textContent)).toEqual([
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
  expect(panel().queryByRole('button', { name: /more$/ })).toBeNull()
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

test.each(['/?list=Watchlist', '/?list=Red+signals', '/?view=lists'])('%s opens the front page, with no tabs', async (path) => {
  await open(passJson, path)
  expect(names()).toEqual(FIRST)
  expect(panel().queryAllByRole('radio')).toEqual([])
  expect(panel().getAllByRole('link').filter((link) => !link.getAttribute('href')!.startsWith('/sn/')).map((link) => link.textContent)).toEqual(['All subnets'])
})
