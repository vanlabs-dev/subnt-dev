import type { Signal } from './pass.ts'
import './Signals.css'

type Props = { signals: Signal[]; red?: boolean }

/** What fired for a subnet, with the figures behind each. The rules open under "Why?". */
export function Signals({ signals, red }: Props) {
  return (
    <div className="signals">
      {signals.map(({ name, label, detail }) => (
        <p key={name}>
          <span className={red ? 'red' : 'turn'}>{label}</span>
          {detail && ` ${detail}`}
        </p>
      ))}
      <details>
        <summary>Why?</summary>
        {signals.map(({ name, label, rule }) => (
          <p key={name}>
            <b>{label}:</b> {rule}
          </p>
        ))}
      </details>
    </div>
  )
}
