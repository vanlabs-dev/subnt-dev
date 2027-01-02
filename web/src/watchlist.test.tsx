// The Watchlist that every star writes, and the marks that the map gives to subnets.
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
  history.replaceState(null, '', path)
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify(body)))
  render(<App />)
  await screen.findByRole('main')
  // Lets the effects of that render run.
  await act(async () => {})
}

const WATCHLIST = '/?view=all&filter=watchlist'
/** The rows of All subnets. */
const items = () => screen.queryAllByRole('link').filter((link) => link.closest('tbody')).map((link) => link.textContent)
const star = (name: string) => screen.getAllByRole('button', { name: `Watch ${name}`, hidden: true })[0]
const stored = () => JSON.parse(localStorage.getItem('watchlist') ?? '[]')

test('a star in the table, the Subnet view and the map writes the one Watchlist', async () => {
  await open('/?view=all')
  fireEvent.click(star('Chutes'))
  expect(stored()).toEqual([{ netuid: 64, registered_at: CHUTES.registered_at }])

  await open(WATCHLIST)
  expect(items()).toEqual(['Chutes'])
  expect(screen.getByRole('radio', { name: 'Watchlist 1' })).toBeTruthy()

  await open('/')
  expect(await screen.findByRole('link', { name: /^Chutes, .* on the Watchlist$/ })).toBeTruthy()

  // The map names a mark that has the focus, with its star.
  fireEvent.focus(screen.getByRole('link', { name: /^Teutonic,/ }))
  fireEvent.click(star('Teutonic'))
  await open(WATCHLIST)
  expect(items()).toEqual(['Chutes', 'Teutonic'])

  await open('/sn/3')
  expect(star('Teutonic').getAttribute('aria-pressed')).toBe('true')
  fireEvent.click(star('Teutonic'))
  await open(WATCHLIST)
  fireEvent.click(star('Chutes'))
  expect(items()).toEqual([])
  expect(screen.getByText(/Your Watchlist is empty/)).toBeTruthy()
  expect(stored()).toEqual([])
})

test('a star drops when its netuid is registered again', async () => {
  await open('/?view=all')
  fireEvent.click(star('Chutes'))
  fireEvent.click(star(RENAMED.name!))

  const again = passJson.subnets.map((s) => (s.netuid === 64 ? { ...s, registered_at: 9_787_000, name: 'Another' } : s))
  await open(WATCHLIST, { ...passJson, subnets: again })
  expect(items()).toEqual([RENAMED.name])
  expect(stored()).toEqual([{ netuid: 1, registered_at: RENAMED.registered_at }])
})

test('an older pass does not drop a newer star, and a star with no block gets it', async () => {
  localStorage.setItem('watchlist', JSON.stringify([{ netuid: 64, registered_at: CHUTES.registered_at + 1 }, { netuid: 1 }]))
  dispatchEvent(new StorageEvent('storage', { key: null }))
  await open(WATCHLIST)
  expect(items()).toEqual([RENAMED.name])
  expect(stored()).toEqual([
    { netuid: 64, registered_at: CHUTES.registered_at + 1 },
    { netuid: 1, registered_at: RENAMED.registered_at },
  ])
})

test('a star stays when the pass lacks the subnet or its registration block', async () => {
  await open('/?view=all')
  fireEvent.click(star('Chutes'))

  await open(WATCHLIST, { ...passJson, subnets: [{ netuid: 64, name: 'Chutes' }] })
  expect(items()).toEqual(['Chutes'])
  await open(WATCHLIST, { ...passJson, subnets: [{ netuid: 5, name: 'Other' }] })
  expect(items()).toEqual([])
  expect(stored()).toHaveLength(1)
})

test('a star in another tab shows here, and damaged storage is an empty list', async () => {
  await open(WATCHLIST)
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

test('the Subnet view has its Change log, with a Red signal in amber', async () => {
  const change = (label: string, red = false) => ({ label, detail: `Detail ${label}`, red })
  const subnets = [{ netuid: 3, name: 'Three', changes: [change('Contested: set', true), change('Renamed')] }]
  await open('/sn/3', { ...passJson, subnets, changes_since: '2026-12-22T19:00:00Z' })
  const own = screen.getByRole('heading', { name: 'Changed since 2026-12-22 19:00 UTC' }).parentElement!
  expect(within(own).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
    'Contested: setDetail Contested: set',
    'RenamedDetail Renamed',
  ])
  expect(within(own).getByText('Contested: set').className).toBe('red')
  expect(within(own).getByText('Renamed').className).not.toBe('red')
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
