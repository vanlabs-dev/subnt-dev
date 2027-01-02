import { keyOf } from './changed.ts'
import type { Pass, Subnet } from './pass.ts'
import { PassTime } from './PassTime.tsx'
import { DayRow } from './PhoneChanged.tsx'
import { Search } from './Search.tsx'
import { backUrl, goBack } from './url.ts'
import { useSearch } from './useSearch.ts'

const NONE: Subnet[] = []

/** Search as a page of a phone. It covers every subnet. `opened` is true when the viewer came here by a tap. */
export function PhoneSearch({ pass, now, opened }: { pass: Pass; now: number; opened: boolean }) {
  const search = useSearch(pass.subnets ?? NONE)
  const wanted = search.text.trim()
  return (
    <main className="phone">
      <div className="page-head">
        <a className="quiet back" href={backUrl()} onClick={goBack}>
          ← Back
        </a>
        <Search {...search} focus={opened} />
      </div>
      {pass.pass?.time && (
        <p className="pass-time">
          <PassTime time={pass.pass.time} now={now} />
        </p>
      )}
      <ul className="rows changed">
        {search.found.map((subnet) => (
          <DayRow key={keyOf(subnet)} pass={pass} subnet={subnet}>
            <small>SN{subnet.netuid}</small>
          </DayRow>
        ))}
      </ul>
      {wanted && search.found.length === 0 && <p className="message">No subnet matches “{wanted}”.</p>}
    </main>
  )
}
