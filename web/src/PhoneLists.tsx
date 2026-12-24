import { useEffect, useRef, useState } from 'react'
import type { Subnet } from './pass.ts'
import { Rail } from './Rail.tsx'
import { backUrl, goBack } from './url.ts'
import { useUpAxis } from './useUpAxis.ts'

/** Search, the Watchlist and the other lists, as a page of a phone. */
export function PhoneLists({ subnets, opened }: { subnets: Subnet[]; opened: boolean }) {
  const { axis } = useUpAxis(subnets)
  const [isSearch] = useState(() => opened && new URLSearchParams(location.search).has('find'))
  const back = useRef<HTMLAnchorElement>(null)
  useEffect(() => {
    if (opened && !isSearch) back.current?.focus({ preventScroll: true })
  }, [opened, isSearch])
  return (
    <main className="phone lists">
      <a ref={back} className="quiet back" href={backUrl()} onClick={goBack}>
        ← Back
      </a>
      <Rail subnets={subnets} axis={axis} focusSearch={isSearch} />
    </main>
  )
}
