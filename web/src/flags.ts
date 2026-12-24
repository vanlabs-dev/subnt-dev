// The published flags, with the rule of each. The collector decides which apply.
import type { FlagName, Subnet } from './pass.ts'

/** An `owner` flag shows in one grey tag. A `red` one is a Red signal, and the only kind in amber. */
export type Flag = { name: FlagName; label: string; short: string; rule: string; kind?: 'owner' | 'red' }

export const FLAGS: Flag[] = [
  { name: 'owner_share_high', label: 'Owner share high', short: 'Owner share', rule: 'The owner takes 30% or more of the emission', kind: 'owner' },
  {
    name: 'owner_free_alpha_high',
    label: 'Owner free alpha high',
    short: 'Owner free alpha',
    rule: "Over 30% of the owner's alpha is free, and selling it would drop the price 20% or more",
    kind: 'owner',
  },
  { name: 'gamma_diverted', label: 'Gamma diverted', short: 'Gamma diverted', rule: "Part of the emission buys other subnets' gamma", kind: 'red' },
  { name: 'emission_burn_high', label: 'Emission burn high', short: 'Burn high', rule: 'Over half of the emission is burned or recycled, miner burn included', kind: 'red' },
  { name: 'emission_off', label: 'Emission off', short: 'Emission off', rule: 'The subnet gets no TAO emission', kind: 'red' },
  { name: 'transfers_off', label: 'Transfers off', short: 'Transfers off', rule: 'Holders cannot transfer the alpha', kind: 'red' },
  { name: 'contested', label: 'Contested', short: 'Contested', rule: "The hotkey with the most conviction is not the owner's", kind: 'red' },
  { name: 'registration_off', label: 'Registration off', short: 'Registration off', rule: 'No one can register' },
  { name: 'null_consensus', label: 'Null consensus', short: 'Null consensus', rule: 'The largest validator alone sets the weights' },
  { name: 'new_subnet', label: 'New subnet', short: 'New', rule: 'Registered under 90 days ago' },
]

/** The flags that apply, and any that could not be read. */
export const flagsShown = ({ flags }: Subnet) =>
  FLAGS.filter(({ name }) => flags?.[name]?.value || flags?.[name]?.status === 'blank')
