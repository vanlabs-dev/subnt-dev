import { useMemo, useState } from 'react'
import { AXES, place, type UpAxis } from './market.ts'
import type { Subnet } from './pass.ts'
import { setQuery } from './url.ts'

const isAxis = (up: string | null): up is UpAxis => up !== null && Object.hasOwn(AXES, up)

/** The up axis, kept in `?up=`, and the subnets it places. The default leaves the query clean. */
export function useUpAxis(subnets: Subnet[]) {
  const [asked, setAsked] = useState<UpAxis>(() => {
    const up = new URLSearchParams(location.search).get('up')
    return isAxis(up) ? up : 'price'
  })
  const has = (axis: UpAxis) => axis === 'price' || place(subnets, axis).length > 0
  // A shared link can ask for an axis that this pass has no figures for.
  const axis = has(asked) ? asked : 'price'
  const pick = (next: UpAxis) => {
    setQuery('up', next === 'price' ? undefined : next)
    setAsked(next)
  }
  const placed = useMemo(() => place(subnets, axis), [subnets, axis])
  return { axis, has, pick, placed }
}
