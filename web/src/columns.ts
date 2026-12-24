// Every figure of a subnet, declared once: All subnets and the Subnet view both read this list.
import { percent, price, signed, whole, type Format } from './format.ts'
import type { FigureName } from './pass.ts'

export type Column = { name: FigureName; label: string; group: string; format: Format; help: string }

export const COLUMNS: Column[] = [
  { name: 'alpha_price', label: 'Alpha price, TAO', group: 'Price', format: price, help: 'TAO per alpha' },
  { name: 'change_7d', label: '7d change', group: 'Price', format: signed, help: 'Price change over 7 days' },
  { name: 'change_30d', label: '30d change', group: 'Price', format: signed, help: 'Price change over 30 days' },
  {
    name: 'against_median_7d',
    label: '7d against median',
    group: 'Price',
    format: signed,
    help: '7d change less the median 7d change of all subnets',
  },
  {
    name: 'drawdown_90d',
    label: '90d drawdown',
    group: 'Price',
    format: percent,
    help: 'How far the price is below its highest daily price of 90 days',
  },
  { name: 'pool_tao', label: 'Pool TAO', group: 'Price', format: whole, help: 'TAO in the pool' },
]

export const GROUPS = [...new Set(COLUMNS.map(({ group }) => group))]
