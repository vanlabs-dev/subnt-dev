// A pass JSON goes in, the rendered page comes out. The figures expected here were decoded by
// hand from the chain bytes in collector/tests/fixtures/spec-602.json.gz.
import { cleanup, render, screen, within } from '@testing-library/react'
import Ajv from 'ajv/dist/2020'
import { afterEach, expect, test, vi } from 'vitest'
import schema from '../../collector/src/collector/pass.schema.json'
import App from './App.tsx'
import passJson from './fixtures/pass.json'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function serve(body: unknown, status = 200) {
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify(body), { status }))
}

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
  expect(screen.getByText(/2026-12-23 18:59 UTC/)).toBeTruthy()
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
