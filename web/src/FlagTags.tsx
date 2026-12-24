import { flagsOn, type Flag } from './flags.ts'
import type { Subnet } from './pass.ts'
import './FlagTags.css'

const rules = (flags: Flag[]) => flags.map(({ label, rule }) => `${label}: ${rule}`).join('\n')

/** A subnet's flags in a few words: the owner's in one grey tag, then the others, which are cut first. */
export function FlagTags({ subnet }: { subnet: Subnet }) {
  const flags = flagsOn(subnet)
  const owner = flags.filter(({ kind }) => kind === 'owner')
  const others = flags.filter(({ kind }) => kind !== 'owner')
  return (
    <>
      {owner.length > 0 && (
        <span className="owner-tag" title={rules(owner)}>
          {owner.length === 1 ? owner[0].short : `Owner ×${owner.length}`}
        </span>
      )}
      {others.length > 0 && (
        <span className="flag-words" title={rules(others)}>
          {others.map(({ name, short, kind }) => (
            <span key={name} className={kind}>
              {short}
            </span>
          ))}
        </span>
      )}
    </>
  )
}
