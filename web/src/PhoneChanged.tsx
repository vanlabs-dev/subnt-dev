import type { ReactNode } from 'react'
import { More, NetworkNews, Rules } from './Changed.tsx'
import { changedIn, dayLine, FIRST_ROWS, starredIn } from './changed.ts'
import { ShareChangedUpright } from './ChangedPost.tsx'
import { FigureValue } from './FigureValue.tsx'
import { signed } from './format.ts'
import { LeverageTags } from './LeverageTags.tsx'
import { Link } from './Link.tsx'
import { Logo } from './Logo.tsx'
import { keyOf, nameOf, type Pass, type Subnet } from './pass.ts'
import { Reasons } from './Reasons.tsx'
import { DaySpark } from './Spark.tsx'
import { viewUrl } from './url.ts'
import { useWatchlist } from './watchlist.ts'

const NONE: Subnet[] = []

/** Changed as a page of a phone. The switch above it has the count. */
export function PhoneChanged({ pass, isOpen, onToggle }: { pass: Pass; isOpen: boolean; onToggle: () => void }) {
  const { network_news: news = [] } = pass
  const { rows, note } = changedIn(pass)
  const starred = starredIn(pass, useWatchlist().watched(pass.subnets ?? NONE))
  return (
    <>
      {(news.length > 0 || starred) && (
        <div className="first-lines">
          {news.length > 0 && <NetworkNews news={news} />}
          {starred && (
            <Link className="starred-line" href={viewUrl('all', { filter: 'watchlist' })}>
              {starred.line}
            </Link>
          )}
        </div>
      )}
      {note && <p>{note}</p>}
      <ul className="rows changed">
        {(isOpen ? rows : rows.slice(0, FIRST_ROWS)).map(({ subnet, reasons }) => (
          <DayRow key={keyOf(subnet)} pass={pass} subnet={subnet}>
            <Reasons reasons={reasons} isShort />
            <LeverageTags subnet={subnet} />
          </DayRow>
        ))}
      </ul>
      <More count={rows.length} isOpen={isOpen} onToggle={onToggle} />
      <div className="phone-strip">
        <Link className="quiet" href={viewUrl('all')}>
          All subnets
        </Link>
        {pass.changed_rules && <Rules rules={pass.changed_rules} />}
        {rows.length > 0 && pass.compared_with && <ShareChangedUpright pass={pass} rows={rows} />}
      </div>
    </>
  )
}

/** A subnet with its price over 24 hours. `children` go under its name. */
export const DayRow = ({ pass, subnet, children }: { pass: Pass; subnet: Subnet; children: ReactNode }) => (
  <li>
    <Logo key={subnet.logo} subnet={subnet} />
    <div>
      <Link href={`/sn/${subnet.netuid}`}>{nameOf(subnet)}</Link>
      {children}
    </div>
    <DaySpark points={dayLine(pass, subnet)} />
    <FigureValue figure={subnet.figures?.change_24h} format={signed} />
  </li>
)
