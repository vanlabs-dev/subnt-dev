import { redSignals } from './flags.ts'
import type { Reason, Subnet } from './pass.ts'
import './Signals.css'

/** Why a subnet is in Changed. A Red signal is amber, also when the reason is what its owner did. */
export const Reasons = ({ subnet, reasons }: { subnet: Subnet; reasons: Reason[] }) => (
  <div className="signals">
    {reasons.map(({ label, detail }, i) => (
      <p key={i}>
        <span className={redSignals(subnet).some((signal) => signal.label === label) ? 'red' : 'turn'}>{label}</span>
        {detail && ` ${detail}`}
      </p>
    ))}
  </div>
)
