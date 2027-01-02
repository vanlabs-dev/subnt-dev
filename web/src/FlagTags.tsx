import { flagsShown, redSignals, type Flag } from './flags.ts'
import { GLYPHS } from './format.ts'
import type { FlagName, Subnet } from './pass.ts'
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
  const reds = redSignals(subnet)
  const others = flags.filter((flag) => !owner.includes(flag) && !reds.some(({ name }) => name === flag.name))

  const mark = ({ name }: { name: string }) => {
    const status = subnet.flags?.[name as FlagName]?.status ?? 'ok'
    return status === 'ok' ? '' : ` ${GLYPHS[status] ?? '?'}`
  }
  const rules = (shown: { name: string; label: string; rule: string }[]) =>
    shown
      .map(({ name, label, rule }) => {
        const reason = subnet.flags?.[name as FlagName]?.reason
        return `${label}: ${rule}${reason ? ` ${reason}` : ''}`
      })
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
        <span className="flag-words" title={rules([...reds, ...others])}>
          {reds.map(({ name, label }) => (
            <span key={name} className="red">
              {label}
              {mark({ name })}
            </span>
          ))}
          {others.map((flag) => (
            <span key={flag.name}>
              {flag.short}
              {mark(flag)}
            </span>
          ))}
        </span>
      )}
    </>
  )
}
