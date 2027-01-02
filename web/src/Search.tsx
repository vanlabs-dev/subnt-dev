import { go } from './url.ts'
import type { useSearch } from './useSearch.ts'
import './Search.css'

type Props = ReturnType<typeof useSearch> & { focus?: boolean }

/** The search field. Enter opens the first match. */
export const Search = ({ text, find, found, focus }: Props) => (
  <form
    role="search"
    onSubmit={(event) => {
      event.preventDefault()
      if (found[0]) go(`/sn/${found[0].netuid}`)
    }}
  >
    <input
      type="search"
      // Only when the viewer asked for search by a tap.
      autoFocus={focus}
      aria-label="Search subnets by name or netuid"
      placeholder="Search name or netuid"
      value={text}
      onChange={(event) => find(event.target.value)}
    />
  </form>
)
