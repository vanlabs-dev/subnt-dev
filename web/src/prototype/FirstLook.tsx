// PROTOTYPE, throwaway (issue 124): how should the desktop first look appear?
// Three variants of the front page, switchable with ?variant=, on real days with ?day= and with ?stars=.
import { useEffect, useMemo, useRef, useState } from 'react'
import { Band } from '../Band.tsx'
import type { Pass, Subnet } from '../pass.ts'
import { setQuery } from '../url.ts'
import { toggleStar, useWatchlist } from '../watchlist.ts'
import { DAYS, look as lookAt, type Day, type Look } from './days.ts'
import { VariantA } from './VariantA.tsx'
import { VariantB } from './VariantB.tsx'
import { VariantC } from './VariantC.tsx'
import './FirstLook.css'

const VARIANTS = { A: ['List beside map', VariantA], B: ['Chart board', VariantB], C: ['One clock', VariantC] } as const
type Key = keyof typeof VARIANTS
const KEYS = Object.keys(VARIANTS) as Key[]
const STARS = { none: 'No stars', some: '5 stars, some changed', calm: '5 stars, none changed' } as const
type Stars = keyof typeof STARS

const asked = <T extends string>(name: string, from: Record<T, unknown>, first: T): T => {
  const value = new URLSearchParams(location.search).get(name)
  return value && Object.hasOwn(from, value) ? (value as T) : first
}

/** The subnets each choice stars. One that changed is small, or far down the list, when there is one. */
function starsFor({ all, main, pass }: Look, stars: Stars): Subnet[] {
  if (stars === 'none') return []
  const calm = pass.subnets!.filter((subnet) => !all.some((item) => item.subnet === subnet)).slice(8, 13)
  if (stars === 'calm') return calm
  const changed = [main[1], main[7] ?? main[3], all.find(({ small }) => small)].flatMap((item) => (item ? [item.subnet] : []))
  return [...changed, ...calm].slice(0, 5)
}

export function FirstLook({ pass }: { pass: Pass }) {
  const [variant, setVariant] = useState<Key>(() => asked<Key>('variant', VARIANTS, 'A'))
  const [day, setDay] = useState<Day>(() => asked('day', DAYS, 'today'))
  const [stars, setStars] = useState<Stars>(() => asked('stars', STARS, 'some'))
  const look = useMemo(() => lookAt(pass, day), [pass, day])
  const { watched } = useWatchlist()

  const seeded = useRef('')
  useEffect(() => {
    if (seeded.current === `${day}${stars}`) return
    seeded.current = `${day}${stars}`
    const want = starsFor(look, stars)
    const have = watched(look.pass.subnets!)
    const differs = (one: Subnet, others: Subnet[]) => !others.some(({ netuid }) => netuid === one.netuid)
    for (const subnet of [...have.filter((one) => differs(one, want)), ...want.filter((one) => differs(one, have))]) toggleStar(subnet)
    // Only a new choice sets the stars. The viewer's own clicks stay.
  }, [look, day, stars])

  const step = (by: number) => {
    const next = KEYS[(KEYS.indexOf(variant) + by + KEYS.length) % KEYS.length]
    setQuery('variant', next)
    setVariant(next)
  }
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.target as Element).closest('input, textarea, select, [contenteditable]')) return
      if (event.key === 'ArrowLeft') step(-1)
      if (event.key === 'ArrowRight') step(1)
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  })

  const [name, Variant] = VARIANTS[variant]
  return (
    <>
      <Band pass={look.pass} now={look.now + 12 * 60_000} phone={false} />
      <Variant key={`${variant}${day}`} look={look} />
      {import.meta.env.DEV && (
        <div className="switcher">
          <button type="button" aria-label="Previous variant" onClick={() => step(-1)}>←</button>
          <strong>{variant} ({name})</strong>
          <button type="button" aria-label="Next variant" onClick={() => step(1)}>→</button>
          <select aria-label="Day" value={day} onChange={(event) => { setQuery('day', event.target.value); setDay(event.target.value as Day) }}>
            {Object.entries(DAYS).map(([key, text]) => <option key={key} value={key}>{text}</option>)}
          </select>
          <select aria-label="Stars" value={stars} onChange={(event) => { setQuery('stars', event.target.value); setStars(event.target.value as Stars) }}>
            {Object.entries(STARS).map(([key, text]) => <option key={key} value={key}>{text}</option>)}
          </select>
        </div>
      )}
    </>
  )
}
