import './PassTime.css'
import { ago, utcMinute } from './format.ts'

const LATE_MS = 90 * 60_000

/** The time of the pass, and Late when it is old. Every page shows it. */
export function PassTime({ time, now }: { time: string; now: number }) {
  const age = now - Date.parse(time)
  return (
    <>
      <time dateTime={time}>{utcMinute(time)}</time>
      <span>{ago(age)}</span>
      <Late time={time} now={now} />
    </>
  )
}

/** Late, when the pass is old. */
export const Late = ({ time, now }: { time: string; now: number }) =>
  now - Date.parse(time) > LATE_MS && (
    <strong className="notice" title="The newest pass is over 90 minutes old.">
      Late
    </strong>
  )
