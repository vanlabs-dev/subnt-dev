import type { Subnet } from './pass.ts'

/** The subnets that match a name, a netuid or `SN64`. An exact netuid is first, then its longer ones, then names. */
export function search(subnets: Subnet[], text: string): Subnet[] {
  const wanted = text.trim().toLowerCase()
  if (!wanted) return []
  const number = /^(?:sn)?\s*(\d+)$/.exec(wanted)?.[1]
  const rank = ({ netuid, name }: Subnet) => {
    if (number && netuid === Number(number)) return 0
    if (number && String(netuid).startsWith(number)) return 1
    return name?.toLowerCase().includes(wanted) ? 2 : 3
  }
  return subnets
    .map((subnet) => ({ subnet, rank: rank(subnet) }))
    .filter((found) => found.rank < 3)
    .sort((a, b) => a.rank - b.rank)
    .map(({ subnet }) => subnet)
}
