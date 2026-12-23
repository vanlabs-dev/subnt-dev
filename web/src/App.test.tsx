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
  expect(await cells('No figures')).toEqual(['7', 'No figures', '', ''])
  expect(await cells('No price')).toEqual(['8', 'No price', '', '12'])
  expect(await cells('9')).toEqual(['9', '', '', ''])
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
