// PROTOTYPE A, "List beside map": the list leads on the left, the map keeps the rest. Up to 1024 px the list is the sheet.
import { useState } from 'react'
import { direction, signed } from '../format.ts'
import { Sheet, type Snap } from '../Sheet.tsx'
import type { Listed, Look } from './days.ts'
import { Empty, Find, Head, ItemStar, keyOf, MapPane, More, Move, MoveChart, Name, NewsLine, NoneStarred, ReasonText, SHOWN, usePointing, useStarred, type On } from './parts.tsx'

export function VariantA({ look }: { look: Look }) {
  const [snap, setSnap] = useState<Snap>('half')
  const [open, setOpen] = useState(false)
  const { pointed, on } = usePointing()
  const starred = useStarred(look)
  const rows = (items: Listed[]) => <ul className="a-rows">{items.map((item) => <Row key={keyOf(item)} item={item} look={look} on={on} />)}</ul>
  return (
    <main className="screener look a" data-snap={snap}>
      <Sheet snap={snap} onSnap={setSnap}>
        <Head look={look} />
        <div className="rail-body">
          <NewsLine look={look} />
          {look.since !== undefined && starred.count > 0 && (
            <section className="starred">
              {starred.changed.length ? (
                <>
                  <h2>Your starred subnets, {starred.changed.length} of {starred.count} changed</h2>
                  <ul className="a-starred">{starred.changed.map((item) => <Short key={keyOf(item)} item={item} look={look} on={on} />)}</ul>
                  <h2>All subnets</h2>
                </>
              ) : (
                <NoneStarred count={starred.count} />
              )}
            </section>
          )}
          <Empty look={look} />
          {rows(open ? look.main : look.main.slice(0, SHOWN))}
          <More total={look.main.length} open={open} onToggle={() => setOpen(!open)} />
          <Find />
        </div>
      </Sheet>
      <MapPane look={look} pointed={pointed} />
    </main>
  )
}

const Row = ({ item, look, on }: { item: Listed; look: Look; on: On }) => (
  <li {...on(item.subnet.netuid)}>
    <div className="what">
      <Name item={item} />
      {item.reasons.map((reason) => <ReasonText key={reason.label} {...reason} />)}
    </div>
    <MoveChart item={item} now={look.now} hours={168} height={52} />
    <Move item={item} />
    <ItemStar item={item} />
  </li>
)

/** A starred subnet in one line. Its full row is in the main list, unless its Pool is under the floor. */
const Short = ({ item, look, on }: { item: Listed; look: Look; on: On }) => (
  <li {...on(item.subnet.netuid)}>
    <Name item={{ ...item, tag: undefined }} />
    <span className="labels">{item.reasons.map(({ kind, label }) => <b key={label} className={kind}>{label}</b>)}</span>
    <MoveChart item={item} now={look.now} hours={168} height={24} />
    <b className={direction(item.move)}>{signed(item.move)}</b>
    <ItemStar item={item} />
  </li>
)
