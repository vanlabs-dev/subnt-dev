// The published flags, with the rule of each. The collector decides which apply.
import type { FlagName, Signal, Subnet } from './pass.ts'

/** An `owner` flag shows in one grey tag. `red_signals` in the pass JSON says which others are amber. */
export type Flag = { name: FlagName; label: string; short: string; rule: string; kind?: 'owner' }

export const FLAGS: Flag[] = [
  { name: 'owner_share_high', label: 'Owner share high', short: 'Owner share', rule: 'The owner takes 30% or more of the emission.', kind: 'owner' },
  {
    name: 'owner_free_alpha_high',
    label: 'Owner free alpha high',
    short: 'Owner free alpha',
    rule: "Over 30% of the owner's alpha is free, and selling it would drop the price 20% or more.",
    kind: 'owner',
  },
  { name: 'gamma_diverted', label: 'Gamma diverted', short: 'Gamma diverted', rule: "Part of the emission buys other subnets' gamma." },
  { name: 'emission_burn_high', label: 'Emission burn high', short: 'Burn high', rule: 'Over 50% of the emission is burned or recycled, miner burn included.' },
  { name: 'emission_off', label: 'Emission off', short: 'Emission off', rule: 'The subnet gets no TAO emission.' },
  { name: 'transfers_off', label: 'Transfers off', short: 'Transfers off', rule: 'Holders cannot transfer the alpha.' },
  { name: 'contested', label: 'Contested', short: 'Contested', rule: "The hotkey with the most conviction is not the owner's." },
  { name: 'registration_off', label: 'Registration off', short: 'Registration off', rule: 'No one can register.' },
  { name: 'null_consensus', label: 'Null consensus', short: 'Null consensus', rule: 'The largest validator alone sets the weights.' },
  { name: 'new_subnet', label: 'New subnet', short: 'New', rule: 'Registered under 90 days ago.' },
]

/** Conditions of lending that the pass JSON still holds as Red signals. Standing leverage has a grey tag instead. */
const NOT_RED = ['shorts_at_cap', 'held_by_longs']

/** The Red signals of a subnet. An older pass JSON has none. */
export const redSignals = ({ red_signals = [] }: Subnet): Signal[] => red_signals.filter(({ name }) => !NOT_RED.includes(name))

/** True when a reason or a signal of a subnet with this label is a Red signal, which is amber. */
export const isRed = (subnet: Subnet, label: string) => redSignals(subnet).some((red) => red.label === label)

/** The flags that apply, and any that could not be read. */
export const flagsShown = ({ flags }: Subnet) =>
  FLAGS.filter(({ name }) => flags?.[name]?.value || flags?.[name]?.status === 'blank')
