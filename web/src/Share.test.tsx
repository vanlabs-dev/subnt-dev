// The posts: what the viewer opens with Share, to screenshot.
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import App from './App.tsx'
import olderJson from './fixtures/pass-older.json'
import passJson from './fixtures/pass.json'

beforeEach(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true
  }
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    disconnect() {}
  })
})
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

const onPhone = () => vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }))
const share = () => fireEvent.click(screen.getByRole('button', { name: 'Share' }))
const post = () => within(screen.getByRole('dialog', { name: 'Post view' }))
const frame = () => screen.getByRole('dialog', { name: 'Post view' }).querySelector<HTMLElement>('.frame')!
const showAll = () => fireEvent.click(post().getByRole('radio', { name: /^All \d+ together$/ }))
const texts = (selector: string) => [...frame().querySelectorAll(selector)].map((one) => one.textContent!.trim())

const reason = (kind: string, label: string, since: string | null, detail: string | null = null) => ({ kind, label, detail, since })
/** The pass JSON with only Horde in Changed, for these reasons. Its pass is of 2026-12-23T18:59:24Z. */
const horde = (...reasons: ReturnType<typeof reason>[]) => ({
  ...passJson,
  changed: [{ netuid: 12, group: 1, reasons, multiple: 1, below_floor: false }],
})

test('the panel shares the picked subnet, with the pass time and the watermark', async () => {
  await open()
  fireEvent.click(screen.getByRole('button', { name: 'Show Noah' }))
  share()
  expect(post().getByRole('heading').textContent).toBe('Noah')
  expect(frame().querySelector('.move')!.textContent).toBe('−3.5%')
  expect(frame().textContent).toContain('Owner outflow 4.7% of the pool')
  expect(frame().textContent).toContain('2026-12-23 18:59 UTC')
  expect(frame().textContent).toContain('subnt.dev')
  expect(frame().querySelector('.map')).toBeNull()
})

test('each numbered mark is at the time its signal started, and has the note of its number', async () => {
  await open(
    horde(
      reason('price', 'Price down', null, '−54.1% in 24h'),
      reason('turning_point', 'Turning up', '2026-12-23T12:59:24Z'),
      reason('red_signal', 'Owner sold', '2026-12-23T00:59:24Z'),
      reason('red_cleared', 'Near deregistration cleared', '2026-12-22T14:00:00Z'),
    ),
  )
  share()
  const marks = [...frame().querySelectorAll<HTMLElement>('.mark')]
  // 18 and 6 of the 24 hours before the pass.
  expect(marks.map((mark) => [mark.textContent, parseFloat(mark.style.left)])).toEqual([['1', 25], ['2', 75]])
  expect(marks.map((mark) => mark.classList.contains('red'))).toEqual([true, false])
  // Without a start, or with one from before the line, a note has no number.
  expect(texts('.notes li')).toEqual([
    '1Owner sold 00:59 UTC',
    '2Turning up 12:59 UTC',
    'Price down −54.1% in 24h',
    'Near deregistration cleared 2026-12-22 14:00 UTC',
  ])
})

test('signals that started close together share one mark', async () => {
  await open(horde(reason('owner', 'Owner sale', '2026-12-23T12:59:24Z'), reason('turning_point', 'Turning up', '2026-12-23T13:20:00Z')))
  share()
  expect(texts('.mark')).toEqual(['1'])
  expect(texts('.notes li')).toEqual(['1Owner sale 12:59 UTCTurning up 13:20 UTC'])
})

test('the post of all changed subnets names every one of the main list with its move', async () => {
  await open()
  share()
  showAll()
  expect(post().getByRole('heading').textContent).toBe('15 subnets changed in 24 hours')
  expect(frame().textContent).toContain('Price: 5 up, 8 down')
  expect(texts('.end-name').sort()).toEqual(
    [
      'Horde−54.1%', '115MoirAI−4.7%', 'Noah−3.5%', '55NIOME+0.2%', 'Desearch+22.8%', 'cascade+12.2%', 'REAX+16.4%', '60Bitsec.ai−12.9%',
      'Liquidity−5.2%', 'Targon−5.1%', 'Leadpoet−6.4%', 'Almanac+7.9%', '95Actual−3.9%', 'hoτfloaτ0.0%', '143Tidepool– blank',
    ].sort(),
  )
  expect(frame().textContent).toContain('2026-12-23 18:59 UTC')
  expect(frame().textContent).toContain('subnt.dev')
})

test('with more subnets than it can name, the post says so', async () => {
  const subnets = passJson.subnets.slice(0, 40)
  await open({
    ...passJson,
    changed: subnets.map(({ netuid }) => ({ netuid, group: 2, reasons: [reason('price', 'Price up', null)], multiple: 1, below_floor: false })),
  })
  share()
  showAll()
  expect(texts('.end-name')).toHaveLength(30)
  expect(frame().textContent).toContain('10 more lines have no name')
})

test('no post shows a star or what the viewer starred', async () => {
  // Unidroid is below the Pool floor, and is on the page only for a viewer who starred it.
  star(12, 131)
  await open()
  expect(screen.getByText('2 of your 2 starred subnets changed')).toBeTruthy()
  share()
  for (const show of [() => {}, showAll]) {
    show()
    expect(frame().querySelector('.star')).toBeNull()
    expect(frame().textContent).not.toMatch(/starred|Unidroid/)
  }
  await open(passJson, '/sn/12')
  share()
  expect(frame().querySelector('.star')).toBeNull()
})

test('a phone shares every subnet of the main list, in the order of the line ends', async () => {
  onPhone()
  // Unidroid is below the Pool floor.
  star(12, 131)
  await open()
  share()
  expect(post().getByRole('heading').textContent).toBe('15 subnets changed in 24 hours')
  expect(frame().textContent).toContain('Price: 5 up, 8 down')
  expect(post().getByRole('img', { name: /^Price change over 24 hours, Horde in front of 1[34] other subnets$/ })).toBeTruthy()
  expect(texts('.all-names li')).toEqual([
    'Desearch+22.8%', 'REAX+16.4%', 'cascade+12.2%', 'Almanac+7.9%', '55NIOME+0.2%', 'hoτfloaτ0.0%', 'Noah−3.5%', '95Actual−3.9%',
    '115MoirAI−4.7%', 'Targon−5.1%', 'Liquidity−5.2%', 'Leadpoet−6.4%', '60Bitsec.ai−12.9%', 'Horde−54.1%', '143Tidepool– blank',
  ])
  expect(frame().querySelector('.star')).toBeNull()
  expect(frame().textContent).not.toMatch(/starred|Unidroid/)
  expect(frame().textContent).toContain('2026-12-23 18:59 UTC')
  expect(frame().textContent).toContain('subnt.dev')
})

test("a phone's post of one changed subnet counts it as one", async () => {
  onPhone()
  await open(horde(reason('price', 'Price down', null)))
  share()
  expect(post().getByRole('heading').textContent).toBe('1 subnet changed in 24 hours')
  expect(texts('.all-names li')).toEqual(['Horde−54.1%'])
})

test("a phone's Changed page has no Share with nothing listed, or nothing to compare with", async () => {
  onPhone()
  for (const body of [{ ...passJson, changed: [] }, olderJson, { ...passJson, compared_with: null }]) {
    await open(body)
    expect(screen.queryByRole('button', { name: 'Share' })).toBeNull()
  }
})

test('the panel has no Share with nothing listed, or nothing to compare with', async () => {
  for (const body of [{ ...passJson, changed: [] }, olderJson, { ...passJson, compared_with: null }]) {
    await open(body)
    expect(screen.queryByRole('button', { name: 'Share' })).toBeNull()
  }
})

test("the Subnet view's post keeps the picked period", async () => {
  await open(passJson, '/sn/64')
  share()
  expect(frame().textContent).toContain('alpha price over 7 days')
  expect(frame().querySelector('.move')!.textContent).toBe('−2.4%')
  await open(passJson, '/sn/64')
  fireEvent.click(screen.getByRole('radio', { name: '90d' }))
  share()
  expect(frame().textContent).toContain('alpha price over 90 days')
  expect(frame().querySelector('.move')!.textContent).toBe('−18.5%')
  expect(post().getByRole('img', { name: /^Alpha price, 90d/ })).toBeTruthy()
  expect(frame().textContent).toContain('0.05515 TAO per alpha')
})
