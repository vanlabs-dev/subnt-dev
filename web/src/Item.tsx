import { useEffect, useEffectEvent, type ReactNode } from 'react'
import type { Column } from './columns.ts'
import { FigureValue } from './FigureValue.tsx'
import { FlagTags } from './FlagTags.tsx'
import { Link } from './Link.tsx'
import { place, quadrantOf, type UpAxis } from './market.ts'
import type { Subnet } from './pass.ts'
import { Spark } from './Spark.tsx'
import { Star } from './Star.tsx'
import './Item.css'

/** The mouse came to an item, or left it. */
export type Pointing = { onPoint?: (netuid?: number) => void; onLeave?: (netuid?: number) => void }
type Props = Pointing & {
  subnet: Subnet
  axis: UpAxis
  column: Pick<Column, 'name' | 'format'>
  /** In place of the price over 30 days. */
  chart?: ReactNode
  caption?: string
  showFlags?: boolean
  signals?: ReactNode
  /** The row picks its subnet, and only the name opens it. */
  onPick?: () => void
  isPicked?: boolean
}

/** One subnet in a list, with one of its figures. */
export function Item({ subnet, axis, column, chart, caption, showFlags, signals, onPick, isPicked, onPoint, onLeave }: Props) {
  const { netuid, name, figures, series } = subnet
  const [placed] = place([subnet], axis)
  // The mouse does not leave an item that goes from under it.
  const gone = useEffectEvent(() => onLeave?.(netuid))
  useEffect(() => () => gone(), [])
  return (
    <li
      onPointerEnter={(event) => event.pointerType === 'mouse' && onPoint?.(netuid)}
      onPointerLeave={() => onLeave?.(netuid)}
    >
      {onPick && <button type="button" className="pick" aria-label={`Show ${name || `SN${netuid}`}`} aria-pressed={isPicked} onClick={onPick} />}
      {chart ?? <Spark label="Price" days={series?.daily?.alpha_price} now={figures?.alpha_price} />}
      <div>
        <Link href={`/sn/${netuid}`}>{name || `SN${netuid}`}</Link>
        <small>
          SN{netuid} · {placed ? quadrantOf(placed) : 'No quadrant'}
        </small>
        {showFlags && (
          <span className="flagged">
            <FlagTags subnet={subnet} />
          </span>
        )}
      </div>
      <div className="fact">
        <FigureValue figure={figures?.[column.name]} format={column.format} />
        {caption && <small>{caption}</small>}
      </div>
      <Star subnet={subnet} />
      {signals}
    </li>
  )
}
