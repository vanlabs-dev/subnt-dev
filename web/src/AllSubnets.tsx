import { useLayoutEffect, useRef, useState } from 'react'
import { Choice } from './Choice.tsx'
import { COLUMNS, groupsIn } from './columns.ts'
import { FigureValue } from './FigureValue.tsx'
import { Link } from './Link.tsx'
import type { FigureName, Subnet } from './pass.ts'
import { defaultSort, readSort, sortBy, sortText, type Sort } from './sort.ts'
import { Spark } from './Spark.tsx'
import { Star } from './Star.tsx'
import { setQuery, viewUrl } from './url.ts'
import './AllSubnets.css'

// These stay in every group.
const KEPT = COLUMNS.filter(({ name }) => name === 'alpha_price' || name === 'change_7d')

// How far the table was scrolled when the viewer left it.
let leftAt = 0

/** Returns the table to where it was, unless the viewer `opened` it anew by a link. */
function useScrollKept(opened: boolean) {
  const table = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const box = table.current!
    box.scrollTop = opened ? 0 : leftAt
    return () => {
      leftAt = box.scrollTop
    }
  }, [opened])
  return table
}

/** All subnets: the table for checking figures, one column group at a time. */
export function AllSubnets({ subnets, opened }: { subnets: Subnet[]; opened: boolean }) {
  const table = useScrollKept(opened)
  const query = new URLSearchParams(location.search)
  const [picked, setPicked] = useState(query.get('group'))
  const [sort, setSort] = useState(() => readSort(query.get('sort')))
  const groups = groupsIn(subnets)
  const group = groups.find((name) => name === picked) ?? COLUMNS[0].group
  const own = COLUMNS.filter((column) => column.group === group)
  const kept = KEPT.some((column) => own.includes(column)) ? [] : KEPT
  const columns = [...kept, ...own]
  const sorted = COLUMNS.find(({ name }) => name === sort.by)

  const pickGroup = (next: string) => {
    setQuery('group', next === COLUMNS[0].group ? undefined : next)
    setPicked(next)
  }
  const pickSort = (by: Sort['by']) => {
    // A name reads best from A, a figure from its largest.
    const next = { by, down: sort.by === by ? !sort.down : by !== 'name' }
    setQuery('sort', sortText(next) === sortText(defaultSort) ? undefined : sortText(next))
    setSort(next)
  }
  const direction = sort.down ? 'descending' : 'ascending'
  const header = (by: Sort['by']) => ({ 'aria-sort': sort.by === by ? direction : undefined }) as const
  // The first column of the group has a line on its left.
  const cellClass = (name: FigureName) => (name === own[0].name ? 'number first' : 'number')
  const arrow = (by: Sort['by']) => (
    <span className="arrow" aria-hidden="true">
      {sort.by === by ? (sort.down ? '↓' : '↑') : ''}
    </span>
  )

  return (
    <main className="all">
      <div className="all-bar">
        <Link className="quiet" href={viewUrl()}>
          Market map
        </Link>
        <Choice
          name="group"
          legend="Column group"
          value={group}
          onPick={pickGroup}
          options={groups.map((value) => ({ value, label: value }))}
        />
        {sorted && !columns.includes(sorted) && (
          <span>
            Sorted by {sorted.label}, in {sorted.group}
          </span>
        )}
      </div>
      <div ref={table} className="table">
        <table>
          <thead>
            <tr>
              <th className="name" rowSpan={2} {...header('name')}>
                <button type="button" onClick={() => pickSort('name')}>
                  Subnet{arrow('name')}
                </button>
              </th>
              <th rowSpan={2}>30 days</th>
              {kept.length > 0 && (
                <th className="group" colSpan={kept.length} scope="colgroup">
                  {kept[0].group}
                </th>
              )}
              <th className="group" colSpan={own.length} scope="colgroup">
                {group}
              </th>
            </tr>
            <tr>
              {columns.map(({ name, label, short, help }) => (
                <th key={name} className={cellClass(name)} title={help} {...header(name)}>
                  <button type="button" aria-label={label} onClick={() => pickSort(name)}>
                    {arrow(name)}
                    <span className="long">{label}</span>
                    <span className="short">{short}</span>
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sortBy(subnets, sort).map((subnet) => {
              const { netuid, registered_at, name, figures, series } = subnet
              return (
                <tr key={`${netuid}-${registered_at}`}>
                  <th className="name" scope="row">
                    <div>
                      <Star subnet={subnet} />
                      <span>
                        {netuid === undefined ? name : <Link href={`/sn/${netuid}`}>{name || `SN${netuid}`}</Link>}
                        {name && netuid !== undefined && <small>SN{netuid}</small>}
                      </span>
                    </div>
                  </th>
                  <td>
                    <Spark label="Price" days={series?.daily?.alpha_price} now={figures?.alpha_price} />
                  </td>
                  {columns.map((column) => (
                    <td key={column.name} className={cellClass(column.name)}>
                      <FigureValue figure={figures?.[column.name]} format={column.format} />
                    </td>
                  ))}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </main>
  )
}
