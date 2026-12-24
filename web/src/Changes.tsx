import { utcMinute } from './format.ts'
import type { Change, ParameterChange } from './pass.ts'
import './Signals.css'

/** What changed on one subnet in about 24 hours. */
export const Changes = ({ changes }: { changes: Change[] }) => (
  <div className="signals">
    {changes.map(({ label, detail, red }) => (
      <p key={`${label}${detail}`}>
        <span className={red ? 'red' : 'turn'}>{label}</span>
        {detail && ` ${detail}`}
      </p>
    ))}
  </div>
)

/** The chain settings that changed, for the whole network. */
export const ParameterChanges = ({ changes }: { changes: ParameterChange[] }) => (
  <ul className="parameters" aria-label="Parameter changes">
    {changes.map(({ label, old, new: now, time }) => (
      <li key={`${label}${time}`}>
        <span>
          {label} <span className="quiet-text">{old} to</span> {now}
        </span>
        <small>{utcMinute(time)}</small>
      </li>
    ))}
  </ul>
)
