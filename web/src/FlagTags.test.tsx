// The flags beside a subnet's name, and on its own page.
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'
import { FlagTags } from './FlagTags.tsx'
import type { FlagName, Subnet } from './pass.ts'
import { SubnetView } from './SubnetView.tsx'

const withFlags = (...on: FlagName[]): Subnet => ({
  netuid: 4,
  name: 'Targon',
  flags: Object.fromEntries(on.map((name) => [name, { value: 1, status: 'ok' }])),
})
const CONTESTED = { name: 'contested', label: 'Contested', rule: 'A rule.', detail: null }

afterEach(cleanup)

test.each([
  [['owner_share_high'], 'Owner share'],
  [['owner_free_alpha_high'], 'Owner free alpha'],
  [['owner_share_high', 'owner_free_alpha_high'], 'Owner ×2'],
] as [FlagName[], string][])('%s show as one grey tag, before the red words', (on, tag) => {
  const { container } = render(<FlagTags subnet={{ ...withFlags('contested', ...on), red_signals: [CONTESTED] }} />)

  expect(container.textContent).toBe(`${tag}Contested`)
  expect(screen.getByText(tag).title).toContain('Owner ')
  expect(screen.getByText(tag).className).toBe('owner-tag')
  expect(screen.getByText('Contested').className).toBe('red')
})

test('a flag that is not a red signal is never amber', () => {
  render(<FlagTags subnet={withFlags('null_consensus', 'new_subnet', 'registration_off')} />)

  for (const word of ['Null consensus', 'New', 'Registration off']) expect(screen.getByText(word).className).toBe('')
})

test('a flag of 0 does not show, and an older pass JSON has none', () => {
  const off = { ...withFlags(), flags: { contested: { value: 0, status: 'ok' } } }
  const { container } = render(<FlagTags subnet={off} />)
  render(<FlagTags subnet={{ netuid: 1, name: 'Old' }} />, { container })

  expect(container.textContent).toBe('')
})

test('a stale flag and one that could not be read are marked', () => {
  const flags = {
    contested: { value: 1, status: 'stale', reason: 'Old.' },
    owner_share_high: { value: null, status: 'blank', reason: 'No answer.' },
    owner_free_alpha_high: { value: 1, status: 'ok' },
  }
  render(<FlagTags subnet={{ netuid: 4, flags, red_signals: [CONTESTED] }} />)

  expect(screen.getByText('Owner free alpha').className).toBe('owner-tag')
  expect(screen.getByText('Owner share ?').className).toBe('')
  expect(screen.getByText('Contested ◷').className).toBe('red')
  expect(screen.getByText('Contested ◷').parentElement?.title).toContain('No answer.')
})

test('the Subnet view gives each flag with its rule, and says which could not be read', () => {
  const targon = withFlags('contested')
  const flags = { ...targon.flags, emission_off: { value: null, status: 'blank', reason: 'No answer.' } }
  render(<SubnetView pass={{ subnets: [{ ...targon, flags }] }} netuid={4} opened={false} now={0} />)

  expect(screen.getByText('Contested').closest('li')?.textContent).toContain('is not the owner')
  expect(screen.getByRole('heading', { name: 'Flags' })).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Blank: No answer.' }).closest('li')?.textContent).toContain('Emission off')
  expect(screen.queryByText('Transfers off')).toBeNull()
})

test('a flag that is a Red signal is listed once on the Subnet view', () => {
  const targon = { ...withFlags('contested', 'new_subnet'), red_signals: [CONTESTED] }
  render(<SubnetView pass={{ subnets: [targon] }} netuid={4} opened={false} now={0} />)

  expect(screen.getAllByText('Contested')).toHaveLength(1)
  expect(screen.getByRole('heading', { name: 'Other flags' }).parentElement?.textContent).toContain('New subnet')
})
