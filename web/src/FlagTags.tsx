import { flagsShown, type Flag } from './flags.ts'
import { GLYPHS } from './format.ts'
import type { Subnet } from './pass.ts'
import './FlagTags.css'

/**
 * A subnet's flags in a few words: the owner's in one grey tag, then its Red signals and the other flags, which are
 * cut first.
 * A flag that could not be read is a grey word with a mark.
 */
export function FlagTags({ subnet }: { subnet: Subnet }) {
  const flags = flagsShown(subnet)
  const applies = ({ name }: Flag) => Boolean(subnet.flags?.[name]?.value)
  const owner = flags.filter((flag) => flag.kind === 'owner' && applies(flag))
  const others = flags.filter((flag) => !owner.includes(flag))
  // The Red signals that are not flags.
  const reds = (subnet.red_signals ?? []).filter(({ name }) => !flags.some((flag) => flag.name === name))

  const mark = ({ name }: Flag) => {
    const status = subnet.flags?.[name]?.status ?? 'ok'
    return status === 'ok' ? '' : ` ${GLYPHS[status] ?? '?'}`
  }
  const rules = (shown: Flag[]) =>
    shown
      .map(({ name, label, rule }) => [`${label}: ${rule}`, subnet.flags?.[name]?.reason].filter(Boolean).join('. '))
      .join('\n')

  return (
    <>
      {owner.length > 0 && (
        <span className="owner-tag" title={rules(owner)}>
          {owner.length === 1 ? owner[0].short : `Owner ×${owner.length}`}
          {owner.map(mark).find(Boolean)}
        </span>
      )}
      {others.length + reds.length > 0 && (
        <span
          className="flag-words"
          title={[...reds.map(({ label, rule }) => `${label}: ${rule}`), rules(others)].filter(Boolean).join('\n')}
        >
          {reds.map(({ name, label }) => (
            <span key={name} className="red">
              {label}
            </span>
          ))}
          {others.map((flag) => (
            <span key={flag.name} className={applies(flag) ? flag.kind : undefined}>
              {flag.short}
              {mark(flag)}
            </span>
          ))}
        </span>
      )}
    </>
  )
}
