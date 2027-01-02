import { useRef } from 'react'
import { Choice } from './Choice.tsx'
import { FilterChoice } from './FilterChoice.tsx'
import { Item } from './Item.tsx'
import { Link } from './Link.tsx'
import type { Subnet } from './pass.ts'
import { showStart } from './scroll.ts'
import { inOrder, startsDown } from './sort.ts'
import { viewUrl } from './url.ts'
import { useFilter } from './useFilter.ts'
import { useGroupAndSort } from './useGroupAndSort.ts'
import { useUpAxis } from './useUpAxis.ts'

/** All subnets on a phone: one figure at a time, which also sorts the list. */
export function PhoneAllSubnets({ subnets }: { subnets: Subnet[] }) {
  const { groups, group, own, sort, pickGroup, pickSort } = useGroupAndSort(subnets)
  const filter = useFilter(subnets)
  const figure = own.find(({ name }) => name === sort.by) ?? own[0]
  const { axis } = useUpAxis(subnets)
  const pinned = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const fromStart = () => showStart(list.current!, pinned.current!)
  const down = figure.name === sort.by ? sort.down : startsDown(figure.name)
  return (
    <main className="phone">
      <div className="phone-strip">
        <h2>All subnets</h2>
        <Link className="quiet" href={viewUrl()}>
          Front page
        </Link>
        <FilterChoice {...filter} />
      </div>
      <div ref={pinned} className="pinned pickers">
        <Choice
          name="group"
          legend="Column group"
          value={group}
          onPick={(next) => {
            pickGroup(next)
            fromStart()
          }}
          options={groups.map((value) => ({ value, label: value }))}
        />
        <Choice
          name="figure"
          legend="Figure"
          value={figure.name}
          onPick={(by) => {
            pickSort({ by, down: startsDown(by) })
            fromStart()
          }}
          options={own.map(({ name, short }) => ({ value: name, label: short }))}
        />
        <p>
          <span>
            {figure.label}: {figure.help}
          </span>
          <button
            type="button"
            onClick={() => {
              pickSort({ by: figure.name, down: !down })
              fromStart()
            }}
          >
            {down ? '↓ Largest first' : '↑ Smallest first'}
          </button>
        </p>
      </div>
      <ul ref={list} className="items badges">
        {inOrder(filter.rows, { by: figure.name, down }).map((subnet) => (
          <Item key={`${subnet.netuid}-${subnet.registered_at}`} subnet={subnet} axis={axis} column={figure} showFlags />
        ))}
      </ul>
      {filter.empty && <p className="message">{filter.empty}</p>}
    </main>
  )
}
