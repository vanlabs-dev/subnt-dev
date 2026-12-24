// Every figure of a subnet, declared once: All subnets and the Subnet view both read this list.
import { percent, price, share, signed, whole, type Format } from './format.ts'
import type { FigureName, Subnet } from './pass.ts'

/** `short` is the table's header on a narrow window. */
export type Column = {
  name: FigureName
  label: string
  short: string
  group: string
  format: Format
  help: string
  /** The Subnet view shows it, and All subnets does not. */
  viewOnly?: true
  /** The table starts from its lowest value, such as rank 1. */
  lowFirst?: true
}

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
  {
    name: 'long_held_premium',
    label: 'Long-held premium',
    short: 'Longs hold',
    group: 'Leverage',
    format: percent,
    help: 'How far the price would fall if every buying long closed now',
  },
  {
    name: 'short_held_discount',
    label: 'Short-held discount',
    short: 'Shorts hold',
    group: 'Leverage',
    format: percent,
    help: 'How far the price would rise if every short bought back now',
  },
  {
    name: 'change_7d_longs_out',
    label: '7d change, longs out',
    short: '7d longs out',
    group: 'Leverage',
    format: signed,
    help: 'Price change over 7 days with the buying longs taken out at both ends',
  },
  {
    name: 'leverage_out',
    label: 'Longs and shorts out',
    short: 'Both out',
    group: 'Leverage',
    format: signed,
    help: 'How far the price would move if every buying long closed, then every short bought back',
    viewOnly: true,
  },
  {
    name: 'top_long_holder',
    label: 'Largest long holder',
    short: 'Top long',
    group: 'Leverage',
    format: percent,
    help: 'Share of the TAO lifted by buying longs that one holder has',
    viewOnly: true,
  },
  {
    name: 'net_flow_7d',
    label: 'Net flow 7d',
    short: 'Flow 7d',
    group: 'Flow',
    format: signed,
    help: 'TAO that investors moved into or out of the pool over 7 days, as a share of it',
  },
  {
    name: 'net_flow_30d',
    label: 'Net flow 30d',
    short: 'Flow 30d',
    group: 'Flow',
    format: signed,
    help: 'TAO that investors moved into or out of the pool over 30 days, as a share of it',
  },
  {
    name: 'flow_rank',
    label: 'Flow rank',
    short: 'Rank',
    group: 'Flow',
    format: whole,
    help: 'Place among all subnets by credited flow against pool size. 1 is best',
    lowFirst: true,
  },
  {
    name: 'gate_multiplier',
    label: 'Gate multiplier',
    short: 'Gates',
    group: 'Flow',
    format: share,
    help: 'Share of its price-based emission weight a subnet keeps after the emission gates, 0 to 1',
  },
  {
    name: 'short_cap_used',
    label: 'Short cap used',
    short: 'Short cap',
    group: 'Lending',
    format: percent,
    help: 'How much of the short lending cap is taken',
  },
  {
    name: 'long_cap_used',
    label: 'Long cap used',
    short: 'Long cap',
    group: 'Lending',
    format: percent,
    help: 'How much of the long lending cap is taken',
  },
  {
    name: 'open_shorts',
    label: 'Open shorts',
    short: 'Shorts',
    group: 'Lending',
    format: percent,
    help: 'TAO that open shorts took out of the pool, as a share of it',
  },
  {
    name: 'short_rate',
    label: 'Short rate, a year',
    short: 'Short rate',
    group: 'Lending',
    format: percent,
    help: 'What a short pays a year',
    viewOnly: true,
  },
]

export const TABLE_COLUMNS = COLUMNS.filter(({ viewOnly }) => !viewOnly)

/** The column groups that have a figure in this pass. An older pass JSON can lack a whole group. */
export const groupsIn = (columns: Column[], subnets: Subnet[]) => [
  ...new Set(
    columns.filter(({ name }) => subnets.some(({ figures }) => figures?.[name])).map(({ group }) => group),
  ),
]
