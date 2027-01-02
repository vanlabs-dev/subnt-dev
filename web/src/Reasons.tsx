import { Fragment } from 'react'
import { isRed } from './flags.ts'
import type { Reason } from './pass.ts'
import './Reasons.css'

type Props = { reasons: Reason[]; isShort?: boolean }

/** Why a subnet is in Changed. A Red signal is amber, also when the reason is what its owner did. In short, it is only
 * the name of each reason, in one line. */
export function Reasons({ reasons, isShort }: Props) {
  return (
    <div className="reasons">
      {reasons.map((reason, i) => {
        const { label, detail } = reason
        const name = <span className={isRed(reason) ? 'red' : 'turn'}>{label}</span>
        if (isShort) return <Fragment key={i}>{i > 0 && ', '}{name}</Fragment>
        return <p key={i}>{name}{detail && ` ${detail}`}</p>
      })}
    </div>
  )
}
