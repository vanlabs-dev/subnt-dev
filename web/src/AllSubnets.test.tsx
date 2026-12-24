// The table with a second column group, declared in one place as a later figure would be.
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { AllSubnets } from './AllSubnets.tsx'
import type { Subnet } from './pass.ts'
import { SubnetView } from './SubnetView.tsx'

vi.mock(import('./columns.ts'), async (load) => {
  const { COLUMNS, TABLE_COLUMNS, groupsIn } = await load()
  const { signed } = await import('./format.ts')
  const flow = { name: 'net_flow_7d', label: 'Net flow 7d', short: 'Flow 7d', group: 'Flow', format: signed, help: '' } as const
  // The lists themselves grow, since `groupsIn` reads one.
  COLUMNS.push(flow)
  TABLE_COLUMNS.push(flow)
  return { COLUMNS, TABLE_COLUMNS, groupsIn }
})

const ok = (value: number | null) => ({ value, status: value === null ? 'blank' : 'ok' })
const subnet = (netuid: number, name: string, pool: number | null, flow: number | null): Subnet => ({
  netuid,
  name,
  figures: { alpha_price: ok(netuid), change_7d: ok(-netuid), pool_tao: ok(pool), net_flow_7d: ok(flow) },
})
const subnets = [subnet(1, 'beta', 10, 3), subnet(2, 'Alpha', null, 1), subnet(3, 'gamma', 30, null), subnet(4, 'Delta', 20, 2)]

beforeEach(() => history.replaceState(null, '', '/?view=all'))
afterEach(cleanup)

const names = () => screen.getAllByRole('rowheader').map((cell) => within(cell).getByRole('link').textContent)
const sortBy = (label: string) => fireEvent.click(screen.getByRole('button', { name: label }))
const headers = () => screen.getAllByRole('columnheader').map((cell) => cell.textContent)

test('starts with the largest pool, and a blank is last in both directions', () => {
  render(<AllSubnets subnets={subnets} opened />)

  expect(names()).toEqual(['gamma', 'Delta', 'beta', 'Alpha'])
  sortBy('Pool TAO')
  expect(names()).toEqual(['beta', 'Delta', 'gamma', 'Alpha'])
  expect(screen.getByRole('button', { name: 'Pool TAO' }).closest('th')?.getAttribute('aria-sort')).toBe('ascending')
})

test('a name sorts from A, in any case', () => {
  render(<AllSubnets subnets={subnets} opened />)

  sortBy('Subnet')
  expect(names()).toEqual(['Alpha', 'beta', 'Delta', 'gamma'])
})

test('every figure of every group sorts', () => {
  render(<AllSubnets subnets={subnets} opened />)

  for (const group of ['Price', 'Flow']) {
    fireEvent.click(screen.getByRole('radio', { name: group }))
    for (const label of screen.getAllByRole('columnheader').flatMap((cell) => within(cell).queryAllByRole('button'))) {
      fireEvent.click(label)
      expect(label.closest('th')?.getAttribute('aria-sort')).toMatch(/ascending|descending/)
    }
  }
})

test('another group keeps the name, chart, price and 7d, and the sort', () => {
  render(<AllSubnets subnets={subnets} opened />)

  fireEvent.click(screen.getByRole('radio', { name: 'Flow' }))
  expect(headers().join('|')).toBe('Subnet|30 days|Price|Flow|Alpha price, TAOPrice|7d change7d|Net flow 7dFlow 7d')
  expect(names()).toEqual(['gamma', 'Delta', 'beta', 'Alpha'])
  expect(screen.getByText('Sorted by Pool TAO, in Price')).toBeTruthy()
})

test('the group and the sort are in the address, so Back returns to them', () => {
  const { unmount } = render(<AllSubnets subnets={subnets} opened />)
  fireEvent.click(screen.getByRole('radio', { name: 'Flow' }))
  sortBy('Net flow 7d')
  expect(location.search).toBe('?view=all&group=Flow&sort=-net_flow_7d')

  unmount()
  render(<AllSubnets subnets={subnets} opened />)
  expect(names()).toEqual(['beta', 'Delta', 'Alpha', 'gamma'])
})

test('a group with no figures in the pass is not shown', () => {
  history.replaceState(null, '', '/?view=all&group=Flow&sort=nonsense')
  const older = subnets.map(({ figures, ...rest }) => ({ ...rest, figures: { ...figures, net_flow_7d: undefined } }))
  render(<AllSubnets subnets={older} opened />)

  expect(screen.queryByRole('radio', { name: 'Flow' })).toBeNull()
  expect(names()).toEqual(['gamma', 'Delta', 'beta', 'Alpha'])

  cleanup()
  render(<SubnetView pass={{ subnets: older }} netuid={1} opened={false} now={0} />)
  expect(screen.queryByRole('heading', { name: 'Flow' })).toBeNull()
})

test('a declared figure shows in the Subnet view too', () => {
  render(<SubnetView pass={{ subnets }} netuid={1} opened={false} now={0} />)

  expect(screen.getByRole('heading', { name: 'Flow' })).toBeTruthy()
  expect(screen.getByText('Net flow 7d').nextElementSibling?.textContent).toBe('+3.0%')
})

test('a figure for the Subnet view alone is no column', () => {
  const lent = subnets.map((one) => ({ ...one, figures: { ...one.figures, open_shorts: ok(2), short_rate: ok(51.5) } }))
  render(<AllSubnets subnets={lent} opened />)
  fireEvent.click(screen.getByRole('radio', { name: 'Lending' }))
  expect(screen.getByRole('button', { name: 'Open shorts' })).toBeTruthy()
  expect(screen.queryByRole('button', { name: /Short rate/ })).toBeNull()

  cleanup()
  render(<SubnetView pass={{ subnets: lent }} netuid={1} opened={false} now={0} />)
  expect(screen.getByText('Short rate, a year').nextElementSibling?.textContent).toBe('51.5%')
})
