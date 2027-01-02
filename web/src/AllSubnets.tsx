import { useLayoutEffect, useRef } from 'react'
import { Choice } from './Choice.tsx'
import { TABLE_COLUMNS } from './columns.ts'
import { FigureValue } from './FigureValue.tsx'
import { FilterChoice } from './FilterChoice.tsx'
import { FlagTags } from './FlagTags.tsx'
import { Link } from './Link.tsx'
import type { FigureName, Subnet } from './pass.ts'
import { inOrder, startsDown, type Sort } from './sort.ts'
import { Spark } from './Spark.tsx'
import { Star } from './Star.tsx'
import { viewUrl } from './url.ts'
import { useFilter } from './useFilter.ts'
import { useGroupAndSort } from './useGroupAndSort.ts'
import './AllSubnets.css'

// These stay in every group.
const KEPT = TABLE_COLUMNS.filter(({ name }) => name === 'alpha_price' || name === 'change_7d')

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
  const { groups, group, own, sort, pickGroup, pickSort } = useGroupAndSort(subnets)
  const filter = useFilter(subnets)
  const kept = KEPT.some((column) => own.includes(column)) ? [] : KEPT
  const columns = [...kept, ...own]
  const sorted = TABLE_COLUMNS.find(({ name }) => name === sort.by)
  const sortBy = (by: Sort['by']) => pickSort({ by, down: sort.by === by ? !sort.down : startsDown(by) })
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
        <FilterChoice
          {...filter}
          onPick={(next) => {
            filter.onPick(next)
            table.current!.scrollTop = 0
          }}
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
                <button type="button" onClick={() => sortBy('name')}>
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
                  <button type="button" aria-label={label} onClick={() => sortBy(name)}>
                    {arrow(name)}
                    <span className="long">{label}</span>
                    <span className="short">{short}</span>
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {inOrder(filter.rows, sort).map((subnet) => {
              const { netuid, registered_at, name, figures, series } = subnet
              return (
                <tr key={`${netuid}-${registered_at}`}>
                  <th className="name" scope="row">
                    <div>
                      <Star subnet={subnet} />
                      <span>
                        {netuid === undefined ? name : <Link href={`/sn/${netuid}`}>{name || `SN${netuid}`}</Link>}
                        <span className="flagged">
                          {name && netuid !== undefined && <small>SN{netuid}</small>}
                          <FlagTags subnet={subnet} />
                        </span>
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
        {filter.empty && <p className="message">{filter.empty}</p>}
      </div>
    </main>
  )
}
