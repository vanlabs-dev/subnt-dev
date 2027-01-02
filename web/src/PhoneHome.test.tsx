// The phone's head and its front page: Changed and the four quadrants, one page at a time.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import App from './App.tsx'
import olderJson from './fixtures/pass-older.json'
import passJson from './fixtures/pass.json'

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
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }))
  vi.stubGlobal('IntersectionObserver', class {
    observe() {}
    disconnect() {}
  })
  history.replaceState(null, '', path)
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify(body)))
  render(<App />)
  await screen.findByRole('main')
  await act(async () => {})
}

const main = () => within(screen.getByRole('main'))
const pages = () => main().getAllByRole('radio', { name: / [\d–]+$/ }).map((page) => page.closest('label')!.textContent)
const shown = () => main().getByRole('radio', { name: / [\d–]+$/, checked: true }).closest('label')!.textContent
const turnTo = (name: string) => fireEvent.click(main().getByRole('radio', { name: new RegExp(`^${name} `) }))
const rows = () => main().queryAllByRole('listitem').filter((row) => !row.closest('[popover]'))
const names = () => rows().map((row) => within(row).getByRole('link').textContent)
const row = (name: string) => rows()[names().indexOf(name)]

const FIRST = ['Horde', 'MoirAI', 'Noah', 'NIOME', 'Desearch', 'cascade']
const REST = ['REAX', 'Bitsec.ai', 'Liquidity', 'Targon', 'Leadpoet', 'Almanac', 'Actual', 'hoτfloaτ', 'Tidepool']

test('the phone opens on Changed, the first of five pages with their counts, and a tap reaches each', async () => {
  await open()
  expect(pages()).toEqual(['Changed 15', 'Turning up 30', 'Strong 11', 'Turning down 12', 'Weak 75'])
  expect(shown()).toBe('Changed 15')
  for (const [name, count] of [['Turning up', 30], ['Strong', 11], ['Turning down', 12], ['Weak', 75]] as const) {
    turnTo(name)
    expect(shown()).toBe(`${name} ${count}`)
    expect(rows()).toHaveLength(count)
    expect(new URLSearchParams(location.search).get('quadrant')).toBe(name)
  }
  turnTo('Changed')
  expect(names()).toEqual(FIRST)
  expect(location.search).toBe('')
})

test('Changed has the first 6 rows in the order of the pass, and "N more" opens the rest', async () => {
  await open()
  expect(names()).toEqual(FIRST)
  fireEvent.click(main().getByRole('button', { name: '9 more' }))
  expect(names()).toEqual([...FIRST, ...REST])
  // The list stays open while the viewer looks at a quadrant.
  turnTo('Weak')
  turnTo('Changed')
  expect(names()).toEqual([...FIRST, ...REST])
  fireEvent.click(main().getByRole('button', { name: 'Show the first 6' }))
  expect(names()).toEqual(FIRST)
})

test('a row has its logo, each reason in short, its 24h chart and its 24h move, and opens the subnet', async () => {
  await open()
  fireEvent.click(main().getByRole('button', { name: '9 more' }))
  const reax = row('REAX')
  expect(reax.querySelector('img')!.getAttribute('src')).toMatch(/\/logos\/b127\w+\.png$/)
  expect(reax.textContent).toBe('REAXPrice up, Net shorts closed, Turning up+16.4%')
  expect(within(reax).getByRole('img', { name: 'Price, 24 hours' })).toBeTruthy()
  expect(row('Horde').querySelector('.red')!.textContent).toBe('Owner sold')
  // With no logo, or one that does not load, its netuid stands in.
  expect(row('MoirAI').textContent).toMatch(/^115MoirAI/)
  fireEvent.error(reax.querySelector('img')!)
  expect(reax.textContent).toMatch(/^92REAX/)
  expect(within(row('Tidepool')).getByRole('button', { name: 'Blank: This subnet was not registered 24 hours ago.' })).toBeTruthy()
  fireEvent.click(within(reax).getByRole('link', { name: 'REAX' }))
  expect(location.pathname).toBe('/sn/92')
})

test('a row has the grey tag of its standing leverage', async () => {
  await open()
  const tags = (name: string) => [...row(name).querySelectorAll('.leverage-tag')].map((tag) => tag.textContent)
  expect([tags('Noah'), tags('Desearch'), tags('Horde')]).toEqual([['Held down by shorts 6.3%'], ['Held up by longs 16.9%'], []])
})

test('with net lending blank for every subnet, the page claims no quiet day', async () => {
  const blank = { value: null, status: 'blank', reason: 'A block of the last 24 hours was not read.' }
  const subnets = passJson.subnets.map((subnet) => ({ ...subnet, figures: { ...subnet.figures, net_shorts_24h: blank, net_longs_24h: blank } }))
  await open({ ...passJson, subnets, changed: [] })
  expect(shown()).toBe('Changed –')
  expect(main().getByText('Lending cannot be compared yet.')).toBeTruthy()
  expect(main().queryByText(QUIET)).toBeNull()
  expect(main().queryByRole('button', { name: 'Share' })).toBeNull()
})

test('a blank Network figure has the mark that says why', async () => {
  const reason = 'The price service gave no answer.'
  await open({ ...passJson, network: { ...passJson.network, tao_usd: { value: null, status: 'blank', reason } } })
  expect(head().getByRole('button', { name: `Blank: ${reason}`, hidden: true })).toBeTruthy()
})

test('Network news is on Changed only, and the starred line opens All subnets with the Watchlist', async () => {
  await open()
  expect(main().queryByText(/starred/)).toBeNull()
  star(64, 131, 12)
  expect(main().getByRole('region', { name: 'Network news' })).toBeTruthy()
  // Horde, and Unidroid below the Pool floor, which is in no row.
  const line = main().getByRole('link', { name: '2 of your 3 starred subnets changed' })
  expect(names()).toEqual(FIRST)
  turnTo('Strong')
  expect(main().queryByRole('region', { name: 'Network news' })).toBeNull()
  turnTo('Changed')
  expect(line.getAttribute('href')).toBe('/?filter=watchlist&view=all')
  fireEvent.click(main().getByRole('link', { name: /starred subnets changed$/ }))
  expect(names().toSorted()).toEqual(['Chutes', 'Horde', 'Unidroid'])
})

const QUIET = 'No subnet met the rules in the last 24 hours.'
const NOT_YET = 'Red signals, Turning points and owner changes cannot be compared yet.'
const NO_FIELD = 'This pass cannot be compared with the one from 24 hours ago.'
const one = { netuid: 64, group: 2, multiple: 1, below_floor: false, reasons: [{ kind: 'price', label: 'Price up', detail: null, since: null }] }

test.each([
  ['nothing met the rules', { ...passJson, changed: [] }, 'Changed 0', QUIET, 0],
  ['there is no pass to compare with', { ...passJson, changed: [], compared_with: null }, 'Changed –', NOT_YET, 0],
  ['there is none, but a price moved', { ...passJson, changed: [one], compared_with: null }, 'Changed 1', NOT_YET, 1],
  ['the pass has no Changed', { ...passJson, changed: undefined }, 'Changed –', NO_FIELD, 0],
  ['the pass JSON is older', olderJson, 'Changed –', NO_FIELD, 0],
])('when %s, the page says so', async (_, body, title, note, count) => {
  await open(body)
  expect(shown()).toBe(title)
  expect([QUIET, NOT_YET, NO_FIELD].filter((words) => main().queryByText(words))).toEqual([note])
  expect(rows()).toHaveLength(count)
  expect(main().queryByRole('button', { name: /^\d+ more$|^Show/ })).toBeNull()
  expect(document.body.textContent).not.toMatch(/undefined|NaN|null/)
})

const head = () => within(screen.getByRole('banner', { name: 'Network figures' }))
const find = (text: string) => fireEvent.change(screen.getByRole('searchbox'), { target: { value: text } })

test('search is a page with one field, finds every subnet by name or netuid, and Back returns', async () => {
  await open(passJson, '/?quadrant=Weak')
  fireEvent.click(head().getByRole('link', { name: 'Search' }))
  const field = screen.getByRole('searchbox')
  expect(document.activeElement).toBe(field)
  expect([...document.querySelectorAll('input')]).toEqual([field])
  expect(rows()).toHaveLength(0)

  find('chut')
  expect(names()).toEqual(['Chutes'])
  for (const text of ['64', 'sn64', ' SN 64 ']) {
    find(text)
    expect(names()[0]).toBe('Chutes')
  }
  // Below the Pool floor, so in no other list of the front page.
  find('sn131')
  expect(names()).toEqual(['Unidroid'])
  expect(within(row('Unidroid')).getByRole('img', { name: 'Price, 24 hours' })).toBeTruthy()
  find('nothing like this')
  expect(main().getByText('No subnet matches “nothing like this”.')).toBeTruthy()

  // Back from a match returns to the search, and then to the page before it.
  find('chut')
  fireEvent.click(main().getByRole('link', { name: 'Chutes' }))
  expect(location.pathname).toBe('/sn/64')
  fireEvent.click(screen.getByRole('link', { name: /Back/ }))
  await waitFor(() => expect(names()).toEqual(['Chutes']))
  fireEvent.click(main().getByRole('link', { name: /Back/ }))
  await waitFor(() => expect(shown()).toBe('Weak 75'))
})

test('Enter on the search page opens the first match', async () => {
  await open(passJson, '/?view=search')
  // A cold load leaves the focus alone.
  expect(document.activeElement).toBe(document.body)
  find('4')
  // Netuid 4 itself, then the longer netuids that start with it.
  expect(names()[0]).toBe('Targon')
  fireEvent.submit(screen.getByRole('search'))
  expect(location.pathname).toBe('/sn/4')
})

test('the star in the head opens All subnets with the Watchlist, also from All subnets', async () => {
  for (const path of ['/', '/?view=all']) {
    star(64)
    await open(passJson, path)
    fireEvent.click(head().getByRole('link', { name: 'Watchlist' }))
    expect(location.search).toBe(path === '/' ? '?filter=watchlist&view=all' : '?view=all&filter=watchlist')
    expect(names()).toEqual(['Chutes'])
  }
})

test('the Network button holds every network figure, the last Parameter change and the Cross-check', async () => {
  await open()
  expect(head().getByRole('button', { name: 'Network' })).toBeTruthy()
  const menu = within(screen.getByLabelText('Network'))
  const figures = menu.getAllByRole('group', { hidden: true }).map((one) => one.getAttribute('aria-label'))
  expect(figures).toEqual([
    'TAO price', 'Median 7d change', 'Short cap', 'Long cap', 'Lending term', 'Long rate', 'Gates', 'Subnets', 'Spec', 'Block', 'Last change', 'When',
  ])
  expect(menu.getByText(/^Cross-checked with TaoStats/)).toBeTruthy()
  // They are nowhere else.
  for (const words of ['TAO price', /^Cross-checked/]) expect(screen.getAllByText(words)).toHaveLength(1)
})

test.each(['/', '/?view=all'])('%s says Late, and marks a stale or an unreviewed figure', async (path) => {
  const flow = { value: 0, status: 'stale', reason: 'The last pass is over an hour old.' }
  const pass = { ...passJson.pass, spec: 603, reviewed_spec: 602, unreviewed: 12 }
  await open({ ...passJson, pass, network: { ...passJson.network, flow_gate_on: flow } }, path)
  expect(head().getByText('Late')).toBeTruthy()
  expect(head().getByRole('button', { name: 'Network stale' })).toBeTruthy()
  expect(screen.getByText('Spec 603 12 unreviewed')).toBeTruthy()
})

test.each(['/?view=search', '/sn/64'])('%s says Late', async (path) => {
  await open(passJson, path)
  expect(screen.getByText('Late')).toBeTruthy()
})

test.each([['rows', passJson], ['nothing listed', { ...passJson, changed: [] }]])('Changed with %s has its rules and a link to All subnets', async (_, body) => {
  await open(body)
  expect(main().getByRole('button', { name: 'Rules' })).toBeTruthy()
  expect(main().getByText(passJson.changed_rules.order)).toBeTruthy()
  expect(main().getByRole('link', { name: 'All subnets' }).getAttribute('href')).toBe('/?view=all')
})

test.each(['/?list=Watchlist', '/?view=lists', '/?view=lists&list=Changes', '/?view=lists&find=chut'])('%s opens the front page', async (path) => {
  await open(passJson, path)
  expect(shown()).toBe('Changed 15')
  expect(names()).toEqual(FIRST)
})
