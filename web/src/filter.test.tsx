// All subnets narrowed to the Red signals or to the Watchlist, as the table and as a phone's list.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import App from './App.tsx'
import type { Subnet } from './pass.ts'
import { go, viewUrl } from './url.ts'

const contested = { name: 'contested', label: 'Contested', rule: 'A rule.', detail: null }
const atCap = { ...contested, name: 'shorts_at_cap', label: 'Shorts at the cap' }
const byLongs = { ...contested, name: 'held_by_longs', label: 'Held up by longs' }
const subnet = (netuid: number, name: string, pool: number, red_signals?: Subnet['red_signals']): Subnet => ({
  netuid,
  name,
  figures: { pool_tao: { value: pool, status: 'ok' }, alpha_price: { value: netuid, status: 'ok' } },
  red_signals,
})
const subnets = [subnet(1, 'beta', 10, [contested]), subnet(2, 'Alpha', 40, []), subnet(3, 'gamma', 30, [contested]), subnet(4, 'Delta', 20, [atCap, byLongs])]

const store = (netuids: number[]) => {
  localStorage.setItem('watchlist', JSON.stringify(netuids.map((netuid) => ({ netuid }))))
  dispatchEvent(new StorageEvent('storage', { key: 'watchlist' }))
}

beforeEach(() => store([]))
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

async function open(path: string, phone: boolean, shown = subnets) {
  vi.stubGlobal('matchMedia', () => ({ matches: phone, addEventListener() {}, removeEventListener() {} }))
  vi.stubGlobal('scrollTo', () => {})
  vi.stubGlobal('IntersectionObserver', class {
    observe() {}
    disconnect() {}
  })
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ subnets: shown })))
  history.replaceState(null, '', path)
  render(<App />)
  await screen.findByRole('main')
}

const names = () =>
  screen
    .getAllByRole('link')
    .filter((link) => link.getAttribute('href')?.startsWith('/sn/'))
    .map((link) => link.textContent)
const pick = (name: string) => fireEvent.click(screen.getByRole('radio', { name }))

for (const [layout, phone] of [['table', false], ['phone', true]] as const) {
  test(`${layout}: each filter has its count, and keeps its own rows in the sort`, async () => {
    store([1, 2])
    await open('/?view=all', phone)
    expect(names()).toEqual(['Alpha', 'gamma', 'Delta', 'beta'])

    // The two lending conditions are no Red signals.
    expect(screen.queryByText(/Shorts at the cap|Held up by longs/)).toBeNull()
    pick('Red signals 2')
    expect(names()).toEqual(['gamma', 'beta'])
    pick('Watchlist 2')
    expect(names()).toEqual(['Alpha', 'beta'])
    expect(screen.getByRole<HTMLInputElement>('radio', { name: 'Red signals 2' }).checked).toBe(false)
    pick('All 4')
    expect(names()).toEqual(['Alpha', 'gamma', 'Delta', 'beta'])
    expect(location.search).toBe('?view=all')
  })

  test(`${layout}: the sort in the address holds under a filter`, async () => {
    await open('/?view=all&sort=pool_tao&filter=red', phone)
    expect(names()).toEqual(['beta', 'gamma'])
  })

  test(`${layout}: Back from a subnet returns to the filter`, async () => {
    await open('/?view=all', phone)
    pick('Red signals 2')
    fireEvent.click(screen.getByRole('link', { name: 'gamma' }))
    expect(location.pathname).toBe('/sn/3')
    fireEvent.click(screen.getByRole('link', { name: /Back/ }))
    await screen.findByRole('radio', { name: 'Red signals 2' })
    expect(names()).toEqual(['gamma', 'beta'])
  })

  test(`${layout}: a link to a filter works while All subnets is open`, async () => {
    store([4])
    await open('/?view=all', phone)
    act(() => go(viewUrl('all', { filter: 'watchlist' })))
    expect(names()).toEqual(['Delta'])
  })

  test(`${layout}: an empty Watchlist says how to fill it`, async () => {
    await open('/?view=all&filter=watchlist', phone)
    expect(names()).toEqual([])
    expect(screen.getByText(/^Your Watchlist is empty\. Pick All, then star a subnet/)).toBeTruthy()
    pick('All 4')
    fireEvent.click(screen.getByRole('button', { name: 'Watch Delta' }))
    pick('Watchlist 1')
    expect(names()).toEqual(['Delta'])
  })

  test(`${layout}: a pass with no Red signals field has no count, and says so`, async () => {
    const older = subnets.map(({ netuid, name, figures }) => ({ netuid, name, figures }))
    await open('/?view=all&filter=red', phone, older)
    expect(names()).toEqual([])
    expect(screen.getByText('Red signals: no data yet.')).toBeTruthy()
    pick('All 4')
    expect(names()).toHaveLength(4)
    expect(screen.getByRole('radio', { name: 'Red signals –' })).toBeTruthy()
  })
}

test('no Red signal in the pass is a 0, and says so', async () => {
  await open('/?view=all', false, [subnets[1]])
  pick('Red signals 0')
  expect(screen.getByText('No subnet has a Red signal in this pass.')).toBeTruthy()
})

test('a filter does not follow to another page, and an unknown one shows every subnet', async () => {
  await open('/?view=all&group=Flow&filter=red', false)
  expect(screen.getByRole('link', { name: 'Market map' }).getAttribute('href')).toBe('/?group=Flow')
  cleanup()
  await open('/?view=all&filter=nonsense', false)
  expect(names()).toHaveLength(4)
})
