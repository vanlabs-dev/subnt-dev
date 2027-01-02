import { Fragment } from 'react'
import { CrossCheck } from './CrossCheck.tsx'
import { GLYPHS } from './format.ts'
import { Menu } from './Menu.tsx'
import { NetworkCell } from './NetworkCell.tsx'
import { reviewOf, type Pass } from './pass.ts'
import { PassTime } from './PassTime.tsx'
import './NetworkHead.css'

type Props = { pass: Pass; now: number }

/** The name, the pass and the main Network figures. It heads the panel, and every page that has no panel. */
export function NetworkHead({ pass, now }: Props) {
  const { time } = pass.pass ?? {}
  return (
    <header className="network-head" aria-label="Network figures">
      <h1>subnt.dev</h1>
      <p className="age">{time && <PassTime time={time} now={now} />}</p>
      <div className="main-figures">
        <NetworkCell pass={pass} name="tao" />
        <NetworkCell pass={pass} name="median" />
      </div>
      <SpecInDoubt pass={pass} />
      <NetworkMenu pass={pass} />
    </header>
  )
}

/** The live Spec, when it is not reviewed. */
export function SpecInDoubt({ pass }: { pass: Pass }) {
  const review = reviewOf(pass)
  if (review === undefined || review === 'reviewed') return null
  return (
    <strong className="notice">
      Spec {pass.pass?.spec} {review}
    </strong>
  )
}

const GROUPS = [
  { group: 'Market', names: ['tao', 'median'] },
  { group: 'Lending', names: ['shortCap', 'longCap', 'term', 'longRate'] },
  { group: 'Emission', names: ['gates'] },
  { group: 'Chain', names: ['subnets', 'spec', 'block'] },
] as const

/** Every network figure, in groups. Its button has the mark of each doubt about one of them. */
export function NetworkMenu({ pass }: { pass: Pass }) {
  const doubts = new Set(Object.values(pass.network ?? {}).flatMap(({ status }) => (!status || status === 'ok' || status === 'blank' ? [] : status)))
  return (
    <Menu
      label="Network"
      mark={[...doubts].map((status) => (
        <Fragment key={status}>
          {' '}
          <span role="img" aria-label={status}>
            {GLYPHS[status] ?? '?'}
          </span>
        </Fragment>
      ))}
    >
      <div className="network-groups">
        {GROUPS.map(({ group, names }) => (
          <section key={group}>
            <h2>{group}</h2>
            {names.map((name) => (
              <NetworkCell key={name} pass={pass} name={name} />
            ))}
          </section>
        ))}
        {pass.last_parameter_change && (
          <section className="wide">
            <h2>Parameter change</h2>
            <NetworkCell pass={pass} name="last" />
            <NetworkCell pass={pass} name="lastTime" />
          </section>
        )}
      </div>
      <CrossCheck pass={pass} />
    </Menu>
  )
}
