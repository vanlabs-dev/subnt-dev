// The lists of a phone, and the Watchlist that every star writes.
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
  observe = () => this.report([{ contentRect: { width: 1000, height: 700 }, isIntersecting: true }])
  disconnect() {}
}

beforeEach(() => {
  localStorage.clear()
  dispatchEvent(new StorageEvent('storage', { key: null }))
  vi.stubGlobal('ResizeObserver', FixedSize)
  vi.stubGlobal('IntersectionObserver', FixedSize)
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

async function open(path: string, body: unknown = passJson) {
  cleanup()
  // Only a phone has the lists page.
  const matches = path.includes('view=lists')
  vi.stubGlobal('matchMedia', () => ({ matches, addEventListener() {}, removeEventListener() {} }))
  history.replaceState(null, '', path)
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify(body)))
  render(<App />)
  await screen.findByRole('main')
  // Lets the effects of that render run.
  await act(async () => {})
}

const rail = () => within(screen.getByRole('main'))
const items = () => rail().queryAllByRole('listitem').map((item) => within(item).getByRole('link').textContent ?? '')
const star = (name: string) => screen.getAllByRole('button', { name: `Watch ${name}`, hidden: true })[0]
const stored = () => JSON.parse(localStorage.getItem('watchlist') ?? '[]')
const find = (text: string) => fireEvent.change(screen.getByRole('searchbox'), { target: { value: text } })

test('a star in the table, the rail, the Subnet view and the map writes the one Watchlist', async () => {
  await open('/?view=all')
  fireEvent.click(star('Chutes'))
  expect(stored()).toEqual([{ netuid: 64, registered_at: CHUTES.registered_at }])

  await open('/?view=lists&list=Watchlist')
  expect(items()).toEqual(['Chutes'])
  expect(rail().getByRole('radio', { name: 'Watchlist 1' })).toBeTruthy()

  await open('/')
  expect(await screen.findByRole('link', { name: /^Chutes, .* on the Watchlist$/ })).toBeTruthy()

  // The map names a mark that has the focus, with its star.
  fireEvent.focus(screen.getByRole('link', { name: /^Teutonic,/ }))
  fireEvent.click(star('Teutonic'))
  await open('/?view=lists&list=Watchlist')
  expect(items()).toEqual(['Chutes', 'Teutonic'])

  await open('/sn/3')
  expect(star('Teutonic').getAttribute('aria-pressed')).toBe('true')
  fireEvent.click(star('Teutonic'))
  await open('/?view=lists&list=Watchlist')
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
  await open('/?view=lists&list=Watchlist', { ...passJson, subnets: again })
  expect(items()).toEqual([RENAMED.name])
  expect(stored()).toEqual([{ netuid: 1, registered_at: RENAMED.registered_at }])
})

test('an older pass does not drop a newer star, and a star with no block gets it', async () => {
  localStorage.setItem('watchlist', JSON.stringify([{ netuid: 64, registered_at: CHUTES.registered_at + 1 }, { netuid: 1 }]))
  dispatchEvent(new StorageEvent('storage', { key: null }))
  await open('/?view=lists&list=Watchlist')
  expect(items()).toEqual([RENAMED.name])
  expect(stored()).toEqual([
    { netuid: 64, registered_at: CHUTES.registered_at + 1 },
    { netuid: 1, registered_at: RENAMED.registered_at },
  ])
})

test('a star stays when the pass lacks the subnet or its registration block', async () => {
  await open('/?view=all')
  fireEvent.click(star('Chutes'))

  await open('/?view=lists&list=Watchlist', { ...passJson, subnets: [{ netuid: 64, name: 'Chutes' }] })
  expect(items()).toEqual(['Chutes'])
  await open('/?view=lists&list=Watchlist', { ...passJson, subnets: [{ netuid: 5, name: 'Other' }] })
  expect(items()).toEqual([])
  expect(stored()).toHaveLength(1)
})

test('a star in another tab shows here, and damaged storage is an empty list', async () => {
  await open('/?view=lists&list=Watchlist')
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
  await open('/?view=lists')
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
  await open('/?view=lists')
  find('a')
  const found = rail().getAllByRole('listitem')
  expect(found.length).toBeGreaterThan(20)
  for (const item of found) expect(within(item).getByRole('img', { name: 'Price, 30 days' })).toBeTruthy()

  // A pass JSON from before the signals.
  await open('/?view=lists', { ...passJson, changes_since: undefined, subnets: [{ netuid: 64, name: 'Chutes' }] })
  for (const tab of ['Turning', 'Red signals', 'Changes']) {
    fireEvent.click(rail().getByRole('radio', { name: tab }))
    expect(rail().getByText(`${tab}: no data yet.`)).toBeTruthy()
  }
  expect(location.search).toBe('?view=lists&list=Changes')
})

test('Red signals are ordered by count, and each rule is behind "Why?"', async () => {
  const signal = (name: string) => ({ name, label: `Label ${name}`, rule: `Rule ${name}.`, detail: `Detail ${name}` })
  const subnets = [
    { netuid: 1, name: 'One', figures: { pool_tao: { value: 900, status: 'ok' } }, red_signals: [signal('a')] },
    { netuid: 2, name: 'None', turning_points: [], red_signals: [] },
    { netuid: 3, name: 'Two', figures: { pool_tao: { value: 5, status: 'ok' } }, red_signals: [signal('a'), signal('b')] },
  ]
  await open('/?view=lists', { ...passJson, subnets })
  expect(rail().getByText('No subnet has a Turning point in this pass.')).toBeTruthy()

  fireEvent.click(rail().getByRole('radio', { name: 'Red signals 2' }))
  expect(items()).toEqual(['Two', 'One'])
  const first = within(rail().getAllByRole('listitem')[0])
  expect(first.getByText('Detail b', { exact: false })).toBeTruthy()
  expect(first.getByText('Why?').closest('details')?.textContent).toContain('Label b: Rule b.')
})

test('the Changes tab lists the owner and Red signals, then settings and leverage, then the rest', async () => {
  const change = (order: number, label: string, red = false) => ({ order, label, detail: `Detail ${label}`, red })
  const subnets = [
    { netuid: 1, name: 'One', changes: [change(2, 'Renamed')] },
    { netuid: 2, name: 'Two', changes: [change(1, 'Short opened')] },
    { netuid: 3, name: 'Three', changes: [change(0, 'Contested: set', true), change(2, 'Renamed')] },
    { netuid: 4, name: 'Four', changes: [] },
  ]
  const setting = { label: 'Short cap', old: '10%', new: '20%', time: '2026-12-23T18:00:00Z' }
  const body = { ...passJson, subnets, changes_since: '2026-12-22T19:00:00Z', parameter_changes: [setting], last_parameter_change: setting }
  await open('/?view=lists&list=Changes', body)
  expect(rail().getByRole('radio', { name: 'Changes 3' })).toBeTruthy()
  const text = screen.getByRole('main').textContent!
  const places = ['What changed since', 'Three', 'Short cap 10% to 20%', 'Two', 'One'].map((words) => text.indexOf(words))
  expect(places).not.toContain(-1)
  expect(places).toEqual([...places].sort((a, b) => a - b))
  expect(rail().getByText('Contested: set').className).toBe('red')
  expect(rail().getByText('Short opened').className).not.toBe('red')

  await open('/?view=lists', { ...body, subnets: [], parameter_changes: [] })
  fireEvent.click(rail().getByRole('radio', { name: 'Changes' }))
  expect(rail().getByText(/^Nothing changed since/)).toBeTruthy()
  // A setting that changed longer ago stays in view.
  expect(rail().getByText('Last setting that changed before that:')).toBeTruthy()
  expect(rail().getAllByRole('listitem').map((item) => item.textContent)).toEqual(['Short cap 10% to 20%2026-12-23 18:00 UTC'])

  await open('/sn/3', body)
  const own = screen.getByRole('heading', { name: /^Changed since/ }).parentElement!
  expect(within(own).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
    'Contested: setDetail Contested: set',
    'RenamedDetail Renamed',
  ])
})

const LOGO = `logos/${'a'.repeat(64)}.png`
const face = (name: RegExp) => screen.getByRole('link', { name })

test('the map shows a logo for the changed subnets, the starred ones and the 12 largest pools, and no other', async () => {
  const subnets = passJson.subnets.map((subnet) => ({ ...subnet, logo: subnet.netuid === 12 ? null : LOGO }))
  // REAX is below the Pool floor here.
  const entries = passJson.changed.map((entry) => ({ ...entry, below_floor: entry.below_floor || entry.netuid === 92 }))
  await open('/', { ...passJson, subnets, changed: entries })
  const pool = ({ figures }: (typeof subnets)[number]) => figures.pool_tao.value ?? 0
  const largest = [...subnets].sort((a, b) => pool(b) - pool(a)).slice(0, 12).map(({ netuid }) => netuid)
  const changed = entries.filter(({ below_floor }) => !below_floor).map(({ netuid }) => netuid)
  const faces = () => [...document.querySelectorAll('.map .face')].map((mark) => Number(mark.getAttribute('href')!.slice(4))).sort((a, b) => a - b)
  // Tidepool, 143, is too new for the map.
  const expected = [...new Set([...largest, ...changed])].filter((netuid) => netuid !== 143)
  expect(faces()).toEqual(expected.sort((a, b) => a - b))
  // Actual is behind "N more", and Data Universe has only standing leverage.
  expect(faces()).toContain(95)
  expect(faces()).not.toContain(13)

  // Chutes is large, and Horde has no logo.
  const image = face(/^Chutes,/).querySelector('image')!
  expect(image.getAttribute('href')).toBe(new URL(`/${LOGO}`, location.href).href)
  expect(face(/^Horde,/).querySelector('image')).toBeNull()
  expect(face(/^Horde,/).textContent).toContain('12')

  // A plain dot has its logo while it is starred.
  const plain = face(/^REAX,/)
  expect(plain.querySelector('image')).toBeNull()
  fireEvent.focus(plain)
  fireEvent.click(star('REAX'))
  expect(plain.querySelector('image')).toBeTruthy()

  // A file that does not load gives the netuid.
  fireEvent.error(image)
  expect(face(/^Chutes,/).querySelector('image')).toBeNull()
  expect(face(/^Chutes,/).textContent).toContain('64')
})

test('a Red signal is one ring with no count, also on a plain dot', async () => {
  await open('/')
  // Two of them on a subnet with a logo, and one on a dot.
  const horde = screen.getByRole('link', { name: /^Horde, .*, 2 Red signals/ })
  const witness = screen.getByRole('link', { name: /^Witness, .*, 1 Red signal$/ })
  expect(horde.classList).toContain('face')
  expect(witness.classList).not.toContain('face')
  for (const mark of [horde, witness]) expect(mark.querySelectorAll('.ring')).toHaveLength(1)
  expect(witness.textContent).toBe('')
  expect(face(/^Chutes,/).querySelector('.ring')).toBeNull()
})

test('Held up by longs and Shorts at the cap are no Red signals on the map and the Subnet view', async () => {
  const signal = (name: string, label: string) => ({ name, label, rule: 'A rule.', detail: null })
  const lending = [signal('shorts_at_cap', 'Shorts at the cap'), signal('held_by_longs', 'Held up by longs')]
  const subnets = passJson.subnets.map((subnet) => (subnet.netuid === 13 ? { ...subnet, red_signals: lending } : subnet))
  await open('/', { ...passJson, subnets })
  const mark = face(/^Data Universe, /)
  expect(mark.querySelector('.ring')).toBeNull()
  expect(mark.getAttribute('aria-label')).not.toContain('Red signal')
  fireEvent.focus(mark)
  const tip = document.querySelector('.tip')!
  expect(tip.textContent).toContain('Longs hold the price up 16.8%')
  expect(tip.querySelector('.red')).toBeNull()

  await open('/sn/13', { ...passJson, subnets })
  expect(screen.queryByText(/Held up by longs|Shorts at the cap/)).toBeNull()

  await open('/sn/3')
  const why = screen.getByRole('heading', { name: 'Turning points and Red signals' }).parentElement!
  expect(why.textContent).toContain('Emission burn high')
  expect(why.textContent).not.toContain('Held up by longs')
})
