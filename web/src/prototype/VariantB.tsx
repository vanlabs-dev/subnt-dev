// PROTOTYPE B, "Chart board": six large 24h charts across the top, the full-width map under them. The page scrolls.
import { useState } from 'react'
import { Link } from '../Link.tsx'
import type { Listed, Look } from './days.ts'
import { Empty, Find, Head, ItemStar, keyOf, Logo, MapPane, More, Move, MoveChart, Name, NewsLine, NoneStarred, ReasonText, SHOWN, usePointing, useStarred, type On } from './parts.tsx'
import { signed, direction } from '../format.ts'

export function VariantB({ look, fillTo }: { look: Look; fillTo?: 'floor' | 'start' }) {
  const [open, setOpen] = useState(false)
  const { pointed, on } = usePointing()
  const starred = useStarred(look)
  return (
    <main className="look b">
      <Head look={look}>
        <Find />
      </Head>
      <NewsLine look={look} />
      {look.since !== undefined && starred.count > 0 && (
        <section className="b-starred">
          {starred.changed.length ? (
            <>
              <h2>Starred, {starred.changed.length} of {starred.count} changed</h2>
              <ul>
                {starred.changed.map((item) => (
                  <li key={keyOf(item)} {...on(item.subnet.netuid)}>
                    <MoveChart item={item} now={look.now} hours={24} height={26} fillTo={fillTo} />
                    <Link href={`/sn/${item.subnet.netuid}`}>{item.subnet.name || `SN${item.subnet.netuid}`}</Link>
                    <b className={direction(item.move)}>{signed(item.move)}</b>
                    <ReasonText {...item.reasons[0]} detail={undefined} />
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <NoneStarred count={starred.count} />
          )}
        </section>
      )}
      <Empty look={look} />
      {look.main.length > 0 && (
        <ul className="board">{(open ? look.main : look.main.slice(0, SHOWN)).map((item) => <Tile key={keyOf(item)} item={item} look={look} on={on} fillTo={fillTo} />)}</ul>
      )}
      <More total={look.main.length} open={open} onToggle={() => setOpen(!open)} />
      <MapPane look={look} pointed={pointed} />
    </main>
  )
}

const Tile = ({ item, look, on, fillTo }: { item: Listed; look: Look; on: On; fillTo?: 'floor' | 'start' }) => (
  <li data-kind={item.reasons[0].kind} data-way={direction(item.move)} {...on(item.subnet.netuid)}>
    <div className="top">
      <Logo item={item} />
      <Name item={item} />
      <ItemStar item={item} />
    </div>
    <Move item={item} />
    <MoveChart item={item} now={look.now} hours={24} height={84} fillTo={fillTo} />
    <div className="what">{item.reasons.map((reason) => <ReasonText key={reason.label} {...reason} />)}</div>
  </li>
)
