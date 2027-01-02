import { Choice } from './Choice.tsx'
import type { useFilter } from './useFilter.ts'

type Props = Pick<ReturnType<typeof useFilter>, 'value' | 'counts' | 'onPick'>

/** Narrows All subnets to the Red signals or the Watchlist, each with its count. */
export const FilterChoice = ({ value, counts, onPick }: Props) => (
  <Choice
    name="filter"
    legend="Filter"
    value={value}
    onPick={onPick}
    options={[
      { value: 'all', label: `All ${counts.all}` },
      { value: 'red', label: `Red signals ${counts.red}` },
      { value: 'watchlist', label: `Watchlist ${counts.watchlist}` },
    ]}
  />
)
