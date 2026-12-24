// A pass JSON goes in, the rendered page comes out. The figures expected here were decoded by
// hand from the chain bytes in collector/tests/fixtures/spec-602.json.gz.
import { act, cleanup, render, screen, within } from '@testing-library/react'
import Ajv from 'ajv/dist/2020'
import { afterEach, expect, test, vi } from 'vitest'
import schema from '../../collector/src/collector/pass.schema.json'
import App from './App.tsx'
import passJson from './fixtures/pass.json'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function serve(body: unknown, status = 200) {
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify(body), { status }))
}

/** Fixes the page's clock, and leaves its timers running. */
const at = (time: string) => vi.useFakeTimers({ now: Date.parse(time), toFake: ['Date'] })

const row = async (name: string) => within((await screen.findByText(name)).closest('tr')!)

test('the committed pass JSON matches the schema', () => {
  const validate = new Ajv().compile(schema)
  validate(passJson)
  expect(validate.errors).toBeNull()
})

test('lists every subnet of the pass with its figures', async () => {
  serve(passJson)
  render(<App />)

  const chutes = await row('Chutes')
  expect(chutes.getByText('64')).toBeTruthy()
  expect(chutes.getByText('0.05515')).toBeTruthy()
  expect(chutes.getByText('179,119')).toBeTruthy()
  expect(screen.getAllByRole('row')).toHaveLength(1 + 142)
  expect(screen.getByText(/9,787,326/)).toBeTruthy()
})

const cell = (label: string) => screen.findByRole('group', { name: label })

test('the band shows the pass and the network figures', async () => {
  at('2026-12-23T19:11:30Z')
  serve(passJson)
  render(<App />)

  expect((await cell('Spec')).textContent).toBe('Spec602')
  expect((await cell('TAO price')).textContent).toBe('TAO price$167.14')
  expect((await cell('Median 7d change')).textContent).toBe('Median 7d change−2.3%')
  expect((await cell('Subnets')).textContent).toBe('Subnets142 of 160')
  expect(screen.getByText('2026-12-23 18:59 UTC')).toBeTruthy()
  expect(screen.getByText('12 min ago')).toBeTruthy()
})

test('a band cell with no figure stays, blank, and says why when it knows', async () => {
  const reason = 'The chain read failed.'
  serve({ network: { tao_usd: { value: null, status: 'blank', reason } }, subnets: [] })
  render(<App />)

  const price = await cell('TAO price')
  expect([price.textContent, price.title]).toEqual(['TAO price', reason])
  expect((await cell('Median 7d change')).textContent).toBe('Median 7d change')
  expect((await cell('Spec')).textContent).toBe('Spec')
  expect((await cell('Subnets')).textContent).toBe('Subnets0')
  expect(screen.queryByText('Late')).toBeNull()
})

test('a band figure that is not ok still shows, with its status word', async () => {
  const reason = 'The last pass is over an hour old.'
  serve({
    network: {
      tao_usd: { value: 160, status: 'stale', reason },
      median_change_7d: { value: -0.04, status: 'ok' },
    },
  })
  render(<App />)

  const price = await cell('TAO price')
  expect([price.textContent, price.title]).toEqual(['TAO pricestale$160.00', reason])
  const flat = within(await cell('Median 7d change')).getByText('0.0%')
  expect(flat.className).toBe('')
})

test.each([
  ['2026-12-23T20:29:24Z', '1 h ago', false],
  ['2026-12-23T20:29:25Z', '1 h ago', true],
  ['2026-12-26T18:59:24Z', '3 d ago', true],
])('at %s the pass is %s, Late: %s', async (time, age, late) => {
  at(time)
  serve(passJson)
  render(<App />)

  expect(await screen.findByText(age)).toBeTruthy()
  expect(screen.queryByText('Late') !== null).toBe(late)
})

test('an open page turns Late by itself, then follows a new pass', async () => {
  vi.useFakeTimers({ now: Date.parse('2026-12-23T20:27:00Z') })
  serve(passJson)
  render(<App />)
  await act(() => vi.advanceTimersByTimeAsync(60_000))
  expect(screen.queryByText('Late')).toBeNull()

  serve({}, 503)
  await act(() => vi.advanceTimersByTimeAsync(5 * 60_000))
  expect(screen.getByText('Late')).toBeTruthy()
  expect(screen.getByText('Chutes')).toBeTruthy()

  serve({ ...passJson, pass: { ...passJson.pass, time: '2026-12-23T20:29:30Z' } })
  await act(() => vi.advanceTimersByTimeAsync(5 * 60_000))
  expect(screen.queryByText('Late')).toBeNull()
})

test('a missing field renders blank, not an error', async () => {
  serve({
    version: 1,
    subnets: [
      { netuid: 7, registered_at: 1, name: 'No figures' },
      { netuid: 8, registered_at: 1, name: 'No price', figures: { pool_tao: { value: 12, status: 'ok' } } },
      { netuid: 9, registered_at: 1, figures: {} },
    ],
  })
  render(<App />)

  const cells = async (name: string) =>
    (await row(name)).getAllByRole('cell').map((cell) => cell.textContent)
  const blanks = (count: number) => Array(count).fill('')
  expect(await cells('No figures')).toEqual(['7', 'No figures', ...blanks(8)])
  expect(await cells('No price')).toEqual(['8', 'No price', ...blanks(7), '12'])
  expect(await cells('9')).toEqual(['9', ...blanks(9)])
  expect(screen.queryAllByRole('img')).toEqual([])
  expect(document.body.textContent).not.toMatch(/undefined|NaN|null/)
})

test('a blank figure shows no value and says why', async () => {
  const reason = 'The chain read failed.'
  serve({
    subnets: [{ netuid: 7, name: 'Damaged', figures: { pool_tao: { value: null, status: 'blank', reason } } }],
  })
  render(<App />)

  expect((await row('Damaged')).getByTitle(reason).textContent).toBe('')
})

test('says so when the pass cannot be loaded', async () => {
  serve({}, 404)
  render(<App />)

  expect(await screen.findByText('The latest pass could not be loaded.')).toBeTruthy()
})

const ok = (value: number) => ({ value, status: 'ok' })

test('window figures show their sign, and a blank one says why', async () => {
  const reason = 'This subnet was not registered 30 days ago.'
  serve({
    subnets: [
      {
        netuid: 7,
        name: 'Moved',
        figures: {
          change_7d: ok(12.34),
          change_30d: { value: null, status: 'blank', reason },
          against_median_7d: ok(-3.21),
          drawdown_90d: ok(40.04),
        },
      },
      { netuid: 8, name: 'Flat', figures: { change_7d: ok(-0.04) } },
    ],
  })
  render(<App />)

  const moved = await row('Moved')
  expect(moved.getByText('+12.3%')).toBeTruthy()
  expect(moved.getByText('−3.2%')).toBeTruthy()
  expect(moved.getByText('40.0%')).toBeTruthy()
  expect(moved.getByTitle(reason).textContent).toBe('')
  expect((await row('Flat')).getByText('0.0%')).toBeTruthy()
})

const lines = (chart: HTMLElement) =>
  [...chart.querySelectorAll('polyline')].map((line) => line.getAttribute('points')!.split(' '))

test('the price chart covers 30 days up to now and skips days with no reading', async () => {
  // 90 days at 5, then 10 now. Two of the last 30 days have no reading.
  const days: (number | null)[] = Array(90).fill(5)
  days[70] = days[88] = null
  serve({
    subnets: [
      {
        netuid: 7,
        name: 'Charted',
        figures: { alpha_price: ok(10), pool_tao: ok(4) },
        series: { daily: { alpha_price: days, pool_tao: Array(90).fill(null) } },
      },
    ],
  })
  render(<App />)

  const charted = await row('Charted')
  const [older, recent] = lines(charted.getByRole('img', { name: 'Price, 30 days' }))
  // 30 days and now are 31 points, less the 2 missing, plus the one both lines share.
  expect(older.length + recent.length).toBe(31 - 2 + 1)
  expect(older[0]).toBe('1.0,28.0')
  expect(older.at(-1)).toBe(recent[0])
  expect(recent.at(-1)).toBe('95.0,2.0')
  // The pool has one value only, which makes no line.
  expect(charted.queryByRole('img', { name: 'Pool, 30 days' })).toBeNull()
})
