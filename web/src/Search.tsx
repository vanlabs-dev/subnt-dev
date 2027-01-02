import type { ReactNode } from 'react'
import { Link } from './Link.tsx'
import { go, viewUrl } from './url.ts'
import type { useSearch } from './useSearch.ts'

type Props = ReturnType<typeof useSearch> & { focus?: boolean; children?: ReactNode }

/** The search field, and the link to All subnets. Enter opens the first match. `children` go beside them. */
export const Search = ({ text, find, found, focus, children }: Props) => (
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
    <Link className="quiet" href={viewUrl('all')}>
      All subnets
    </Link>
    {children}
  </form>
)
