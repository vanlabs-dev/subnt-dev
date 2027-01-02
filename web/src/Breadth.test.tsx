// The breadth card: the whole market beside the Market map, one bar for every four subnets.
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import App from './App.tsx'
import olderJson from './fixtures/pass-older.json'
import passJson from './fixtures/pass.json'

beforeEach(() => {
  // jsdom does no layout, so the map gets a fixed size.
  vi.stubGlobal('ResizeObserver', class {
    report: (entries: unknown[]) => void
    constructor(report: (entries: unknown[]) => void) {
      this.report = report
    }
    observe() {
      this.report([{ contentRect: { width: 1200, height: 700 } }])
    }
    disconnect() {}
  })
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

async function open(body: unknown, path = '/') {
  history.replaceState(null, '', path)
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify(body)))
  render(<App />)
  await screen.findByRole('main')
  await act(async () => {})
}

/** A pass JSON whose subnets moved by this much over 7 days. SN1 is the first. SN1 is too new for the map. */
const moved = (...moves: (number | null)[]) => ({
  ...passJson,
  changed: [],
  subnets: moves.map((value, i) => ({
    netuid: i + 1,
    name: `Net ${i + 1}`,
    figures: { change_7d: { value, status: 'ok' }, change_30d: { value: i === 0 ? null : 5, status: 'ok' }, pool_tao: { value: 100, status: 'ok' } },
  })),
})

const card = () => screen.getByRole('img', { name: /subnets up/ })
const bars = () => [...card().querySelectorAll('.bar')]
const lit = () => bars().flatMap((bar, i) => (bar.classList.contains('lit') ? [i] : []))
const range = () => card().querySelector('.range')?.textContent
const number = (element: Element, name: string) => Number(element.getAttribute(name))
const way = (bar: Element) => ['up', 'down', 'flat'].find((name) => bar.classList.contains(name))
/** The marks that stand out while the others are dim. */
const bright = () => [...document.querySelectorAll('.map .marks > g:not(.dim) a')].map((mark) => mark.getAttribute('href')).sort()

// Counted in the committed pass JSON by hand: 139 of its 143 subnets have each figure, and the map places 128. A move that
// reads 0.0% is neither up nor down.
test.each([
  ['/', '7d price: 45 subnets up, 93 down, 1 unchanged'],
  ['/?up=longsout', '7d longs out: 37 subnets up, 101 down, 1 unchanged'],
  ['/?up=flow', 'Net flow 7d: 34 subnets up, 102 down, 3 unchanged'],
])('at %s the card counts every subnet that has the figure', async (path, name) => {
  await open(passJson, path)
  expect(card().getAttribute('aria-label')).toBe(name)
  const [, up, down] = name.match(/(\d+) subnets up, (\d+) down/)!
  expect(within(card()).getByText(`${up} up`)).toBeTruthy()
  expect(within(card()).getByText(`${down} down`)).toBeTruthy()
})

test('a bar is four subnets, risers above fallers, and the height of a colour is its share of the market', async () => {
  // 5 up, 1 at exactly 0, 6 down and 1 without the figure.
  await open(moved(40, 1, 30, 20, 10, 0, -1, -2, -30, -20, -10, -40, null))
  expect(bars().map(way)).toEqual(['up', 'up', 'flat', 'down', 'down'])
  // The short bar of each side is beside the split.
  expect(bars().map((bar) => number(bar.querySelector('rect')!, 'height'))).toEqual([4, 1, 1, 2, 4])
  const sides = [...card().querySelectorAll<HTMLElement>('.side')]
  expect(sides.map((side) => Number(side.style.flexGrow))).toEqual([5, 1, 6])
  // The largest moves are the longest, at the outer ends.
  const lengths = bars().map((bar) => number(bar.querySelector('rect')!, 'width'))
  expect(lengths[0]).toBeGreaterThan(lengths[1])
  expect(lengths[1]).toBeGreaterThan(lengths[2])
  expect(lengths[4]).toBeGreaterThan(lengths[3])
})

test('zoom does not change the card', async () => {
  await open(passJson)
  const [before, place] = [card().outerHTML, () => document.querySelector('.map .marks > g')!.getAttribute('transform')]
  const from = place()
  fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }))
  expect(place()).not.toBe(from)
  expect(card().outerHTML).toBe(before)
})

test('pointing at a bar shows its range and dims every other subnet on the map', async () => {
  await open(moved(40, 1, 30, 20, 10, 0, -1, -2, -30, -20, -10, -40))
  expect(range()).toBeUndefined()
  expect(bright()).toHaveLength(11)

  // SN1 is in the bar, but too new for the map.
  fireEvent.pointerEnter(bars()[0])
  expect(range()).toBe('+40.0% to +10.0%')
  expect(lit()).toEqual([0])
  expect(bright()).toEqual(['/sn/3', '/sn/4', '/sn/5'])

  fireEvent.pointerEnter(bars()[2])
  expect(range()).toBe('0.0%')
  expect(bright()).toEqual(['/sn/6'])

  fireEvent.pointerEnter(bars()[4])
  expect(range()).toBe('−10.0% to −40.0%')

  fireEvent.pointerLeave(card().querySelector('.bars')!)
  expect(range()).toBeUndefined()
  expect(lit()).toEqual([])
  expect(bright()).toHaveLength(11)
})

test('pointing at a row in the panel or at a mark lights its bar, and dims nothing', async () => {
  await open(moved(40, 1, 30, 20, 10, 0, -1, -2, -30, -20, -10, -40), '/')
  vi.useFakeTimers()
  const all = bright().length
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Net 7' } })
  const row = screen.getByRole('button', { name: 'Watch Net 7' }).closest('li')!
  fireEvent.pointerEnter(row, { pointerType: 'mouse' })
  act(() => void vi.advanceTimersByTime(200))
  expect(lit()).toEqual([3])
  expect(range()).toBeUndefined()
  expect(bright()).toHaveLength(all)
  fireEvent.pointerLeave(row)
  act(() => void vi.advanceTimersByTime(400))
  expect(lit()).toEqual([])

  fireEvent.pointerEnter(screen.getByRole('link', { name: /^Net 2, / }), { pointerType: 'mouse' })
  expect(lit()).toEqual([1])
})

test('with no figure there is no card, so no false split', async () => {
  await open(olderJson)
  expect(screen.getByRole('group', { name: 'Market map' })).toBeTruthy()
  expect(screen.queryByRole('img', { name: /subnets up/ })).toBeNull()
})

test('a post of the map has no card', async () => {
  HTMLDialogElement.prototype.showModal ??= () => {}
  // Only a phone has one, of a quadrant.
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }))
  await open(passJson, '/?quadrant=Weak')
  fireEvent.click(screen.getByRole('button', { name: 'Share' }))
  expect(document.querySelectorAll('.post .map')).toHaveLength(1)
  expect(document.querySelectorAll('.breadth')).toHaveLength(0)
})
