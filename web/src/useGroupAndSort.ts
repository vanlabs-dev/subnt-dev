import { useState } from 'react'
import { TABLE_COLUMNS, groupsIn } from './columns.ts'
import type { Subnet } from './pass.ts'
import { defaultSort, readSort, sortText, type Sort } from './sort.ts'
import { setQuery } from './url.ts'

/** The column group and the sort of All subnets, kept in the address. */
export function useGroupAndSort(subnets: Subnet[]) {
  const query = new URLSearchParams(location.search)
  const [picked, setPicked] = useState(query.get('group'))
  const [sort, setSort] = useState(() => readSort(query.get('sort')))
  const groups = groupsIn(TABLE_COLUMNS, subnets)
  const group = groups.find((name) => name === picked) ?? TABLE_COLUMNS[0].group
  const own = TABLE_COLUMNS.filter((column) => column.group === group)

  const pickGroup = (next: string) => {
    setQuery('group', next === TABLE_COLUMNS[0].group ? undefined : next)
    setPicked(next)
  }
  const pickSort = (next: Sort) => {
    setQuery('sort', sortText(next) === sortText(defaultSort) ? undefined : sortText(next))
    setSort(next)
  }
  return { groups, group, own, sort, pickGroup, pickSort }
}
