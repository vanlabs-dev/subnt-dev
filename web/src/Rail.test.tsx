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

  await open('/')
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
  await open('/')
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
  await open('/', { ...passJson, subnets: again })
  expect(items()).toEqual([RENAMED.name])
  expect(stored()).toEqual([{ netuid: 1, registered_at: RENAMED.registered_at }])
})

test('an older pass does not drop a newer star, and a star with no block gets it', async () => {
  localStorage.setItem('watchlist', JSON.stringify([{ netuid: 64, registered_at: CHUTES.registered_at + 1 }, { netuid: 1 }]))
  dispatchEvent(new StorageEvent('storage', { key: null }))
  await open('/')
  expect(items()).toEqual([RENAMED.name])
  expect(stored()).toEqual([
    { netuid: 64, registered_at: CHUTES.registered_at + 1 },
    { netuid: 1, registered_at: RENAMED.registered_at },
  ])
})

test('a star stays when the pass lacks the subnet or its registration block', async () => {
  await open('/?view=all')
  fireEvent.click(star('Chutes'))

  await open('/', { ...passJson, subnets: [{ netuid: 64, name: 'Chutes' }] })
  expect(items()).toEqual(['Chutes'])
  await open('/', { ...passJson, subnets: [{ netuid: 5, name: 'Other' }] })
  expect(items()).toEqual([])
  expect(stored()).toHaveLength(1)
})

test('a star in another tab shows here, and damaged storage is an empty list', async () => {
  await open('/')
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

  for (const tab of ['Turning', 'Red signals', 'Changes']) {
    fireEvent.click(rail().getByRole('radio', { name: tab }))
    expect(rail().getByText(`${tab}: no data yet.`)).toBeTruthy()
  }
  expect(location.search).toBe('?list=Changes')
})
