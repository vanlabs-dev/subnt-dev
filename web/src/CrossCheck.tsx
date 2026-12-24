import './CrossCheck.css'
import { utcMinute } from './format.ts'
import type { Pass } from './pass.ts'

/** The time of the last Cross-check. An older pass JSON has none. */
export function CrossCheck({ pass }: { pass: Pass }) {
  const checked = pass.pass?.cross_checked
  if (checked === undefined) return null
  return (
    <footer className="cross-check">
      {checked ? (
        <>
          Cross-checked with TaoStats <time dateTime={checked}>{utcMinute(checked)}</time>
        </>
      ) : (
        'Not cross-checked with TaoStats yet'
      )}
    </footer>
  )
}
