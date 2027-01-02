import { useState } from 'react'
import type { Subnet } from './pass.ts'
import { search } from './search.ts'
import { setQuery } from './url.ts'

/** What the viewer searches for, kept in `?find=`, and the subnets it finds. */
export function useSearch(subnets: Subnet[]) {
  const [text, setText] = useState(() => new URLSearchParams(location.search).get('find') ?? '')
  const find = (next: string) => {
    setQuery('find', next || undefined)
    setText(next)
  }
  return { text, find, found: search(subnets, text) }
}
