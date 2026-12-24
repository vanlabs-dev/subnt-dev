// The lists beside the map, and the Watchlist that every star writes.
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import App from './App.tsx'
import passJson from './fixtures/pass.json'

const [RENAMED, CHUTES] = [1, 64].map((netuid) => passJson.subnets.find((subnet) => subnet.netuid === netuid)!)

/** A map of 1000 by 700 px. */
class FixedSize {
  report: (entries: unknown[]) => void
  constructor(report: (entries: unknown[]) => void) {
    this.report = report
  }
  observe = () => this.report([{ contentRect: { width: 1000, height: 700 } }])
  disconnect() {}
}

beforeEach(() => {
  localStorage.clear()
  dispatchEvent(new StorageEvent('storage', { key: null }))
  vi.stubGlobal('ResizeObserver', FixedSize)
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

async function open(path: string, body: unknown = passJson) {
  cleanup()
  history.replaceState(null, '', path)
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify(body)))
  render(<App />)
  await screen.findByRole('main')
  // Lets the effects of that render run.
  await act(async () => {})
}

const rail = () => within(screen.getByRole('complementary', { name: 'Lists' }))
const items = () => rail().queryAllByRole('listitem').map((item) => within(item).getByRole('link').textContent ?? '')
const star = (name: string) => screen.getAllByRole('button', { name: `Watch ${name}`, hidden: true })[0]
const stored = () => JSON.parse(localStorage.getItem('watchlist') ?? '[]')
const find = (text: string) => fireEvent.change(screen.getByRole('searchbox'), { target: { value: text } })

test('a star in the table, the rail, the Subnet view and the map writes the one Watchlist', async () => {
  await open('/?view=all')
  fireEvent.click(star('Chutes'))
  expect(stored()).toEqual([{ netuid: 64, registered_at: CHUTES.registered_at }])

  await open('/?list=Watchlist')
  expect(items()).toEqual(['Chutes'])
  expect(rail().getByRole('radio', { name: 'Watchlist 1' })).toBeTruthy()
  expect(await screen.findByRole('link', { name: /^Chutes, .* on the Watchlist$/ })).toBeTruthy()

  // The map names a mark that has the focus, with its star.
  fireEvent.focus(screen.getByRole('link', { name: /^Teutonic,/ }))
  fireEvent.click(star('Teutonic'))
  expect(items()).toEqual(['Chutes', 'Teutonic'])

  await open('/sn/3')
  expect(star('Teutonic').getAttribute('aria-pressed')).toBe('true')
  fireEvent.click(star('Teutonic'))
  await open('/?list=Watchlist')
  fireEvent.click(rail().getByRole('button', { name: 'Watch Chutes' }))
  expect(items()).toEqual([])
  expect(rail().getByText(/Your Watchlist is empty/)).toBeTruthy()
  expect(stored()).toEqual([])
})

test('a star drops when its netuid is registered again', async () => {
  await open('/?view=all')
  fireEvent.click(star('Chutes'))
  fireEvent.click(star(RENAMED.name!))

  const again = passJson.subnets.map((s) => (s.netuid === 64 ? { ...s, registered_at: 9_787_000, name: 'Another' } : s))
  await open('/?list=Watchlist', { ...passJson, subnets: again })
  expect(items()).toEqual([RENAMED.name])
  expect(stored()).toEqual([{ netuid: 1, registered_at: RENAMED.registered_at }])
})

test('an older pass does not drop a newer star, and a star with no block gets it', async () => {
  localStorage.setItem('watchlist', JSON.stringify([{ netuid: 64, registered_at: CHUTES.registered_at + 1 }, { netuid: 1 }]))
  dispatchEvent(new StorageEvent('storage', { key: null }))
  await open('/?list=Watchlist')
  expect(items()).toEqual([RENAMED.name])
  expect(stored()).toEqual([
    { netuid: 64, registered_at: CHUTES.registered_at + 1 },
    { netuid: 1, registered_at: RENAMED.registered_at },
  ])
})

test('a star stays when the pass lacks the subnet or its registration block', async () => {
  await open('/?view=all')
  fireEvent.click(star('Chutes'))

  await open('/?list=Watchlist', { ...passJson, subnets: [{ netuid: 64, name: 'Chutes' }] })
  expect(items()).toEqual(['Chutes'])
  await open('/?list=Watchlist', { ...passJson, subnets: [{ netuid: 5, name: 'Other' }] })
  expect(items()).toEqual([])
  expect(stored()).toHaveLength(1)
})

test('a star in another tab shows here, and damaged storage is an empty list', async () => {
  await open('/?list=Watchlist')
  const other = (value: string) =>
    act(() => {
      localStorage.setItem('watchlist', value)
      dispatchEvent(new StorageEvent('storage', { key: 'watchlist' }))
    })
  other(JSON.stringify([{ netuid: 64, registered_at: CHUTES.registered_at }]))
  expect(items()).toEqual(['Chutes'])
  for (const damaged of ['{', '7', '[null, {"netuid": "64"}]']) {
    other(damaged)
    expect(items()).toEqual([])
  }
})

test('search finds a subnet by name or netuid, and Enter opens the first', async () => {
  await open('/')
  find('chut')
  expect(items()).toEqual(['Chutes'])
  for (const text of ['64', 'sn64', ' SN 64 ']) {
    find(text)
    expect(items()[0]).toBe('Chutes')
  }
  find('nothing like this')
  expect(rail().getByText('No subnet matches “nothing like this”.')).toBeTruthy()
  find('4')
  // Netuid 4 itself, then the longer netuids that start with it.
  expect(items()[0]).toBe('Targon')
  fireEvent.submit(screen.getByRole('search'))
  expect(location.pathname).toBe('/sn/4')
})

test('every item has a mini chart, and a tab with no data says so', async () => {
  await open('/')
  find('a')
  const found = rail().getAllByRole('listitem')
  expect(found.length).toBeGreaterThan(20)
  for (const item of found) expect(within(item).getByRole('img', { name: 'Price, 30 days' })).toBeTruthy()

  // A pass JSON from before the signals.
  await open('/', { ...passJson, subnets: [{ netuid: 64, name: 'Chutes' }] })
  for (const tab of ['Turning', 'Red signals', 'Changes']) {
    fireEvent.click(rail().getByRole('radio', { name: tab }))
    expect(rail().getByText(`${tab}: no data yet.`)).toBeTruthy()
  }
  expect(location.search).toBe('?list=Changes')
})

test('Red signals are ordered by count, and each rule is behind "Why?"', async () => {
  const signal = (name: string) => ({ name, label: `Label ${name}`, rule: `Rule ${name}.`, detail: `Detail ${name}` })
  const subnets = [
    { netuid: 1, name: 'One', figures: { pool_tao: { value: 900, status: 'ok' } }, red_signals: [signal('a')] },
    { netuid: 2, name: 'None', turning_points: [], red_signals: [] },
    { netuid: 3, name: 'Two', figures: { pool_tao: { value: 5, status: 'ok' } }, red_signals: [signal('a'), signal('b')] },
  ]
  await open('/', { ...passJson, subnets })
  expect(rail().getByText('No subnet has a Turning point in this pass.')).toBeTruthy()

  fireEvent.click(rail().getByRole('radio', { name: 'Red signals 2' }))
  expect(items()).toEqual(['Two', 'One'])
  const first = within(rail().getAllByRole('listitem')[0])
  expect(first.getByText('Detail b', { exact: false })).toBeTruthy()
  expect(first.getByText('Why?').closest('details')?.textContent).toContain('Label b: Rule b.')
})

test('the map counts the Red signals of a subnet, and its page says why it is listed', async () => {
  await open('/')
  const teutonic = passJson.subnets.find(({ netuid }) => netuid === 3)!
  expect(teutonic.red_signals).toHaveLength(2)
  const mark = screen.getByRole('link', { name: /^Teutonic, .*, 2 Red signals/ })
  expect(mark.querySelector('.reds text')?.textContent).toBe('2')
  expect(screen.getByRole('link', { name: /^Chutes,/ }).querySelector('.reds')).toBeNull()

  await open('/sn/3')
  const why = screen.getByRole('heading', { name: 'Why it is listed' }).parentElement!
  expect(why.textContent).toContain('Held up by longs Long-held premium 15.0%')
})
