// The order of the All subnets table.
import { TABLE_COLUMNS } from './columns.ts'
import type { FigureName, Subnet } from './pass.ts'

export type Sort = { by: FigureName | 'name'; down: boolean }

export const defaultSort: Sort = { by: 'pool_tao', down: true }

/** The sort as the address holds it: `name`, or `-pool_tao` for largest first. */
export const sortText = ({ by, down }: Sort) => (down ? '-' : '') + by

export function readSort(text: string | null): Sort {
  const down = text?.startsWith('-') ?? false
  const key = down ? text?.slice(1) : text
  const by = key === 'name' ? key : TABLE_COLUMNS.find(({ name }) => name === key)?.name
  return by ? { by, down } : defaultSort
}

/** The way a figure sorts when the viewer picks it: from its best or largest. */
export const startsDown = (by: Sort['by']) => by !== 'name' && !TABLE_COLUMNS.find(({ name }) => name === by)?.lowFirst

/** The subnets in order. One with no value comes last in both directions, and ties go by netuid. */
export function inOrder(subnets: Subnet[], { by, down }: Sort): Subnet[] {
  const way = down ? -1 : 1
  const value = (subnet: Subnet) => (by === 'name' ? subnet.name || undefined : (subnet.figures?.[by]?.value ?? undefined))
  const compare = (a: string | number, b: string | number) =>
    typeof a === 'string' ? a.localeCompare(String(b), 'en', { sensitivity: 'base' }) : a - Number(b)
  return subnets.toSorted((one, other) => {
    const [a, b] = [value(one), value(other)]
    const ties = (one.netuid ?? 0) - (other.netuid ?? 0)
    if (a === undefined || b === undefined) return Number(a === undefined) - Number(b === undefined) || ties
    return way * compare(a, b) || ties
  })
}
