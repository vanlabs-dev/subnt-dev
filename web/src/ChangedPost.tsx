import { Fragment, useState } from 'react'
import { dayChange, dayScale, keyOf, type DayLine, type Row } from './changed.ts'
import { Choice } from './Choice.tsx'
import { DayChart } from './DayChart.tsx'
import { isRed } from './flags.ts'
import { direction, percent, show, signed, utcMinute } from './format.ts'
import { Logo } from './Logo.tsx'
import type { Pass, Reason, Subnet } from './pass.ts'
import type { Point } from './points.ts'
import { Reasons } from './Reasons.tsx'
import { Doubt, PostHead, Share } from './Share.tsx'
import './ChangedPost.css'

const nameOf = ({ name, netuid }: Subnet) => name || `SN${netuid}`

/** Shares the picked subnet, or every subnet of the main list together. */
export function ShareChanged({ pass, rows, lead }: { pass: Pass; rows: Row[]; lead: Row }) {
  const [shown, setShown] = useState<'one' | 'all'>('one')
  return (
    <Share
      time={pass.pass?.time}
      isWide
      controls={
        rows.length > 1 && (
          <Choice
            name="post"
            legend="What the post shows"
            value={shown}
            onPick={setShown}
            options={[
              { value: 'one', label: nameOf(lead.subnet) },
              { value: 'all', label: `All ${rows.length} together` },
            ]}
          />
        )
      }
    >
      {shown === 'one' || rows.length === 1 ? <OneSubnet pass={pass} {...lead} /> : <AllSubnets pass={pass} rows={rows} lead={lead.subnet} />}
    </Share>
  )
}

/** Marks closer than this share one, so that none covers another. In percent of the line. */
const APART = 3.5

/** One subnet's day, with a numbered mark where each of its signals started. */
function OneSubnet({ pass, subnet, reasons }: Row & { pass: Pass }) {
  const end = Date.parse(pass.pass?.time ?? '')
  const line = dayChange(pass, subnet)
  const points = line.parts.flat()
  const { from, x, y } = dayScale([line], end)

  // Without a start on the line, a reason gets a note only.
  const startOf = ({ since }: Reason) => Date.parse(since ?? '')
  const isOnLine = (reason: Reason) => points.length > 0 && startOf(reason) >= from && startOf(reason) <= end
  const unmarked = reasons.filter((reason) => !isOnLine(reason))
  const marks: { at: number; reasons: Reason[] }[] = []
  for (const reason of reasons.filter(isOnLine).sort((a, b) => startOf(a) - startOf(b))) {
    const at = startOf(reason)
    const last = marks.at(-1)
    if (last && x(at) - x(last.at) < APART) last.reasons.push(reason)
    else marks.push({ at, reasons: [reason] })
  }
  const redClass = (name: string, of: Reason[]) => (of.some(({ label }) => isRed(subnet, label)) ? `${name} red` : name)
  const note = (reason: Reason, i: number) => (
    <div key={i}>
      <Reasons subnet={subnet} reasons={[reason]} />
      {reason.since && <time dateTime={reason.since}> {startOf(reason) >= from ? `${reason.since.slice(11, 16)} UTC` : utcMinute(reason.since)}</time>}
    </div>
  )

  const { change_24h, usual_move } = subnet.figures ?? {}
  return (
    <>
      <PostHead
        subnet={subnet}
        name={nameOf(subnet)}
        under={`SN${subnet.netuid}`}
        change={change_24h?.value}
        caption={
          <>
            price in 24 hours{usual_move?.value != null && `, Usual move ${show(usual_move, percent)}`} <Doubt figure={change_24h} />
          </>
        }
      />
      <DayChart lines={[line]} front={subnet} end={end}>
        {marks.map(({ at, reasons: started }, i) => {
          const place = { left: `${x(at)}%`, top: `${y(valueAt(points, at))}%` }
          return (
            <Fragment key={at}>
              <i className={redClass('stem', started)} style={place} />
              <span className={redClass('mark', started)} style={place}>
                {i + 1}
              </span>
            </Fragment>
          )
        })}
      </DayChart>
      <ol className="notes">
        {marks.map(({ reasons: started }, i) => (
          <li key={i}>
            <span className={redClass('number', started)}>{i + 1}</span>
            <div>{started.map(note)}</div>
          </li>
        ))}
        {unmarked.map((reason, i) => (
          <li key={`unmarked${i}`}>{note(reason, i)}</li>
        ))}
      </ol>
    </>
  )
}

/** The line's value at a time between two readings. Outside them it is the nearest reading's. */
function valueAt(points: Point[], time: number) {
  const next = points.findIndex((point) => point.time >= time)
  if (next <= 0) return points.at(next)!.value
  const [a, b] = [points[next - 1], points[next]]
  return a.value + ((b.value - a.value) * (time - a.time)) / (b.time - a.time)
}

/** More names than this are too small to read. */
const MOST_NAMES = 30
/** The height of the plot in the post, as in ChangedPost.css, and the most that one name takes of it. In px. */
const PLOT = 470
const ROW = 34

/** Every subnet of the main list on one scale, with its name at the end of its line. The picked one is in front. */
function AllSubnets({ pass, rows, lead }: { pass: Pass; rows: Row[]; lead: Subnet }) {
  const end = Date.parse(pass.pass?.time ?? '')
  const lines = rows.map(({ subnet }) => dayChange(pass, subnet))
  const named = [...lines.filter(({ subnet }) => subnet === lead), ...lines.filter(({ subnet }) => subnet !== lead)].slice(0, MOST_NAMES)
  const unnamed = lines.length - named.length
  const row = Math.min(ROW, PLOT / named.length)
  const ends = endNames(named, end, row)
  return (
    <>
      <AllHead rows={rows} />
      <div className="all-lines">
        <DayChart lines={lines} front={lead} end={end}>
          <svg className="leaders" viewBox={`0 0 32 ${PLOT}`} aria-hidden="true">
            {ends.map(
              ({ subnet, at, to }) =>
                at !== undefined && <polyline key={keyOf(subnet)} className={subnet === lead ? 'on' : undefined} points={`0,${at} 8,${at} 24,${to} 32,${to}`} />,
            )}
          </svg>
          {ends.map(({ subnet, to }) => (
            <p
              key={keyOf(subnet)}
              className={subnet === lead ? 'end-name on' : 'end-name'}
              style={{ top: to - row / 2, height: row, lineHeight: `${row}px`, fontSize: Math.min(18, row * 0.8) }}
            >
              <NameAndMove subnet={subnet} />
            </p>
          ))}
        </DayChart>
      </div>
      {unnamed > 0 && (
        <p className="unnamed">
          {unnamed} more {unnamed === 1 ? 'line has' : 'lines have'} no name
        </p>
      )}
    </>
  )
}

function AllHead({ rows }: { rows: Row[] }) {
  const moves = rows.map(({ subnet }) => direction(subnet.figures?.change_24h?.value))
  const count = (way: string) => moves.filter((move) => move === way).length
  return (
    <header className="all-head">
      <h2>
        {rows.length}
        {rows.length === 1 ? ' subnet changed in 24 hours' : ' subnets changed in 24 hours'}
      </h2>
      <p>
        Price: {count('up')} up, {count('down')} down
      </p>
    </header>
  )
}

const NameAndMove = ({ subnet }: { subnet: Subnet }) => (
  <>
    <Logo key={subnet.logo} subnet={subnet} />
    <strong>{nameOf(subnet)}</strong>
    <span>
      <b className={direction(subnet.figures?.change_24h?.value)}>{show(subnet.figures?.change_24h, signed) || '–'}</b>{' '}
      <Doubt figure={subnet.figures?.change_24h} />
    </span>
  </>
)

/** More names than this take two columns. */
const ONE_COLUMN = 16

/** Shares every subnet of the main list from a phone, upright. The names are under the chart, in the order of the line
 * ends, and the first row of the list is in front, as on the panel. */
export function ShareChangedUpright({ pass, rows }: { pass: Pass; rows: Row[] }) {
  const lead = rows[0].subnet
  const moveOf = ({ subnet }: Row) => subnet.figures?.change_24h?.value ?? -Infinity
  const names = [...rows].sort((a, b) => moveOf(b) - moveOf(a) || 0)
  return (
    <Share time={pass.pass?.time}>
      <AllHead rows={rows} />
      <DayChart lines={rows.map(({ subnet }) => dayChange(pass, subnet))} front={lead} end={Date.parse(pass.pass?.time ?? '')} />
      <ul className={rows.length > ONE_COLUMN ? 'all-names two' : 'all-names'}>
        {names.map(({ subnet }) => (
          <li key={keyOf(subnet)} className={subnet === lead ? 'on' : undefined}>
            <NameAndMove subnet={subnet} />
          </li>
        ))}
      </ul>
    </Share>
  )
}

/** Where each line ends (`at`) and where its name goes (`to`), from the top down with `row` px for each name. A subnet
 * with no line has its name at the foot. */
function endNames(lines: DayLine[], end: number, row: number) {
  const { y } = dayScale(lines, end)
  const ends = lines
    .map(({ subnet, parts }) => {
      const last = parts.at(-1)?.at(-1)
      const at = last && (y(last.value) / 100) * PLOT
      return { subnet, at, to: at ?? PLOT }
    })
    .sort((a, b) => a.to - b.to)
  // Down until none covers the one above it, then back up into the plot.
  ends.forEach((one, i) => (one.to = Math.max(one.to, i ? ends[i - 1].to + row : row / 2)))
  ends.reverse().forEach((one, i) => (one.to = Math.min(one.to, i ? ends[i - 1].to - row : PLOT - row / 2)))
  return ends.reverse()
}
