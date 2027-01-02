import { Fragment } from 'react'
import { isRed } from './flags.ts'
import type { Reason, Subnet } from './pass.ts'
import './Reasons.css'

type Props = { subnet: Subnet; reasons: Reason[]; isShort?: boolean }

/** Why a subnet is in Changed. A Red signal is amber, also when the reason is what its owner did. In short, it is only
 * the name of each reason, in one line. */
export function Reasons({ subnet, reasons, isShort }: Props) {
  return (
    <div className="signals">
      {reasons.map(({ label, detail }, i) => {
        const name = <span className={isRed(subnet, label) ? 'red' : 'turn'}>{label}</span>
        if (isShort) return <Fragment key={i}>{i > 0 && ', '}{name}</Fragment>
        return <p key={i}>{name}{detail && ` ${detail}`}</p>
      })}
    </div>
  )
}
