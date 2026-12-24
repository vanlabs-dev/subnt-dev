import { useEffect, useRef, useState } from 'react'
import { PassTime } from './Band.tsx'
import type { Pass } from './pass.ts'
import { Rail } from './Rail.tsx'
import { backUrl, goBack } from './url.ts'
import { useUpAxis } from './useUpAxis.ts'

/** Search, the Watchlist and the other lists, as a page of a phone. */
export function PhoneLists({ pass, now, opened }: { pass: Pass; now: number; opened: boolean }) {
  const subnets = pass.subnets ?? []
  const { axis } = useUpAxis(subnets)
  const [isSearch] = useState(() => opened && new URLSearchParams(location.search).has('find'))
  const back = useRef<HTMLAnchorElement>(null)
  useEffect(() => {
    if (opened && !isSearch) back.current?.focus({ preventScroll: true })
  }, [opened, isSearch])
  return (
    <main className="phone lists">
      <div className="page-head">
        <a ref={back} className="quiet back" href={backUrl()} onClick={goBack}>
          ← Back
        </a>
        {pass.pass?.time && (
          <p className="pass-time">
            <PassTime time={pass.pass.time} now={now} />
          </p>
        )}
      </div>
      <Rail subnets={subnets} axis={axis} focusSearch={isSearch} />
    </main>
  )
}
