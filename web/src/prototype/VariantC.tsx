// PROTOTYPE C, "One clock": every subnet is a lane on the same 24 hours, with each reason marked at its time.
// Network news crosses all the lanes. The map is a side panel, and goes under the lanes up to 1024 px.
import { useState } from 'react'
import type { Listed, Look } from './days.ts'
import { Empty, Find, Head, ItemStar, keyOf, MapPane, More, Move, MoveChart, Name, NewsLine, NoneStarred, SHOWN, usePointing, useStarred, type On } from './parts.tsx'

const HOUR = 3_600_000
const TICKS = [24, 18, 12, 6, 0]
const at = (hoursAgo: number) => `${((24 - Math.min(24, Math.max(0, hoursAgo))) / 24) * 100}%`

export function VariantC({ look }: { look: Look }) {
  const [open, setOpen] = useState(false)
  const { pointed, on } = usePointing()
  const starred = useStarred(look)
  const lanes = (items: Listed[]) => <ul className="lanes">{items.map((item) => <Lane key={keyOf(item)} item={item} look={look} on={on} />)}</ul>
  return (
    <main className="look c">
      <div className="clock">
        <Head look={look} />
        <NewsLine look={look} />
        <Empty look={look} />
        {look.since !== undefined && (look.main.length > 0 || starred.changed.length > 0) && (
          <div className="hours" aria-hidden="true">
            <div>
              {TICKS.map((hours) => (
                <span key={hours} style={{ left: at(hours) }}>
                  {hours ? new Date(look.now - hours * HOUR).toISOString().slice(11, 16) : 'now'}
                </span>
              ))}
            </div>
          </div>
        )}
        {look.since !== undefined && starred.count > 0 &&
          (starred.changed.length ? (
            <>
              <h2>Your starred subnets, {starred.changed.length} of {starred.count} changed</h2>
              {lanes(starred.changed)}
              <h2>All subnets</h2>
            </>
          ) : (
            <NoneStarred count={starred.count} />
          ))}
        {lanes(open ? look.main : look.main.slice(0, SHOWN))}
        <More total={look.main.length} open={open} onToggle={() => setOpen(!open)} />
        <Find />
      </div>
      <MapPane look={look} pointed={pointed} />
    </main>
  )
}

/** Marks closer than this share a line badly, so the later one goes to the next line. In hours. */
const CLOSE = 9

function Lane({ item, look, on }: { item: Listed; look: Look; on: On }) {
  // Oldest first, each on the first line with room for its words.
  const ends: number[] = []
  const marks = [...item.reasons]
    .sort((a, b) => (b.hoursAgo ?? 0) - (a.hoursAgo ?? 0))
    .map((reason) => {
      const start = 24 - (reason.hoursAgo ?? 0)
      let line = ends.findIndex((end) => end <= start)
      if (line < 0) line = ends.length
      ends[line] = start + CLOSE
      return { reason, line, late: start > 15 }
    })
  return (
    <li {...on(item.subnet.netuid)}>
      <Name item={item} />
      <div className="lane">
        <div className="marks" style={{ height: ends.length * 16 }}>
          {marks.map(({ reason, line, late }) => (
            <span key={reason.label} className={`cue ${reason.kind} ${late ? 'ends' : ''}`} style={{ left: at(reason.hoursAgo ?? 0), top: line * 16 }} title={reason.detail}>
              {reason.label}
            </span>
          ))}
        </div>
        <div className="plot">
          <MoveChart item={item} now={look.now} hours={24} height={44} />
          {item.reasons.map((reason) => <i key={reason.label} className={reason.kind} style={{ left: at(reason.hoursAgo ?? 0) }} />)}
          {look.news.map(({ text, time }) => <i key={text} className="network" style={{ left: at((look.now - time) / HOUR) }} />)}
        </div>
      </div>
      <Move item={item} />
      <ItemStar item={item} />
    </li>
  )
}
