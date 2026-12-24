// Every figure of a subnet, declared once: All subnets and the Subnet view both read this list.
import { percent, price, signed, whole, type Format } from './format.ts'
import type { FigureName, Subnet } from './pass.ts'

/** `short` is the table's header on a narrow window. */
export type Column = { name: FigureName; label: string; short: string; group: string; format: Format; help: string }

export const COLUMNS: Column[] = [
  { name: 'alpha_price', label: 'Alpha price, TAO', short: 'Price', group: 'Price', format: price, help: 'TAO per alpha' },
  { name: 'change_7d', label: '7d change', short: '7d', group: 'Price', format: signed, help: 'Price change over 7 days' },
  { name: 'change_30d', label: '30d change', short: '30d', group: 'Price', format: signed, help: 'Price change over 30 days' },
  {
    name: 'against_median_7d',
    label: '7d against median',
    short: 'vs median',
    group: 'Price',
    format: signed,
    help: '7d change less the median 7d change of all subnets',
  },
  {
    name: 'drawdown_90d',
    label: '90d drawdown',
    short: 'Drawdown',
    group: 'Price',
    format: percent,
    help: 'How far the price is below its highest daily price of 90 days',
  },
  { name: 'pool_tao', label: 'Pool TAO', short: 'Pool', group: 'Price', format: whole, help: 'TAO in the pool' },
]

/** The column groups that have a figure in this pass. An older pass JSON can lack a whole group. */
export const groupsIn = (subnets: Subnet[]) => [
  ...new Set(
    COLUMNS.filter(({ name }) => subnets.some(({ figures }) => figures?.[name])).map(({ group }) => group),
  ),
]
