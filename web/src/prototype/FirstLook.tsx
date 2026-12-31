// PROTOTYPE, throwaway (issue 129): which look replaces the near-black, monochrome one?
// The chosen chart board (issue 124) in four directions and as it is today, with ?variant=, ?day=, ?stars= and ?corners=.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Band } from '../Band.tsx'
import type { Pass, Subnet } from '../pass.ts'
import { setQuery } from '../url.ts'
import { toggleStar, useWatchlist } from '../watchlist.ts'
import { DAYS, look as lookAt, type Day, type Look } from './days.ts'
import { MapFloor, OneAtATime, OneChart } from './round3.tsx'
import { Merged } from './round4.tsx'
import { PanelHead, STRIPS, type Strip, TopBar } from './TopBar.tsx'
import { VariantB } from './VariantB.tsx'
import { ROUND, SKINS, wear, type SkinKey } from './tokens.ts'
import './FirstLook.css'
import './skins.css'
import './round3.css'
import './round4.css'

const KEYS = ROUND
const CORNERS = { own: 'Its own corners', square: 'Square', round: 'Rounded, 6 px' } as const
type Corners = keyof typeof CORNERS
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
  const [variant, setVariant] = useState<SkinKey>(() => asked<SkinKey>('variant', SKINS, 'merged'))
  const [corners, setCorners] = useState<Corners>(() => asked('corners', CORNERS, 'own'))
  const [day, setDay] = useState<Day>(() => asked('day', DAYS, 'today'))
  const [stars, setStars] = useState<Stars>(() => asked('stars', STARS, 'some'))
  const [strip, setStrip] = useState<Strip>(() => asked('strip', STRIPS, 'breadth'))
  const look = useMemo(() => lookAt(pass, day), [pass, day])
  const { watched } = useWatchlist()

  const skin = SKINS[variant]
  const radius = corners === 'own' ? skin.radius : corners === 'round' ? 6 : 0
  useLayoutEffect(() => wear(variant, radius), [variant, radius])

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
    if (variant === 'merged') {
      const strips = Object.keys(STRIPS) as Strip[]
      const next = strips[(strips.indexOf(strip) + by + strips.length) % strips.length]
      setQuery('strip', next)
      return setStrip(next)
    }
    const next = KEYS[(Math.max(0, KEYS.indexOf(variant)) + by + KEYS.length) % KEYS.length]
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

  const hues = look.all.filter(({ reasons }) => ['owner', 'lending', 'turning'].includes(reasons[0].kind))
  return (
    <>
      {variant === 'merged' ? strip !== 'float' && <TopBar pass={look.pass} now={look.now + 12 * 60_000} strip={strip} /> : <Band pass={look.pass} now={look.now + 12 * 60_000} phone={false} />}
      {/* On the map, a listed subnet's ring takes the hue of its tile. An amber ring is there already. */}
      {['fields', 'raised', 'blocks', 'stage'].includes(variant) && (
        <style>{hues.map(({ subnet, reasons }) => `.map .marks a[href="/sn/${subnet.netuid}"] :is(.disc, .edge) { stroke: var(--${reasons[0].kind}); stroke-width: 2.5; }`).join('\n')}</style>
      )}
      {variant === 'merged' ? <Merged key={day} look={look} brand={strip === 'float' && <PanelHead pass={look.pass} now={look.now + 12 * 60_000} />} />
        : variant === 'floor' ? <MapFloor key={day} look={look} />
        : variant === 'record' ? <OneAtATime key={day} look={look} />
        : variant === 'onechart' ? <OneChart key={day} look={look} />
        : <VariantB key={day} look={look} fillTo={'fillTo' in skin ? skin.fillTo : undefined} />}
      {import.meta.env.DEV && (
        <div className="switcher">
          <button type="button" aria-label="Previous variant" onClick={() => step(-1)}>←</button>
          <strong>{variant === 'merged' ? `Strip ${Object.keys(STRIPS).indexOf(strip) + 1} (${STRIPS[strip]})` : skin.name}</strong>
          <button type="button" aria-label="Next variant" onClick={() => step(1)}>→</button>
          <select aria-label="Corners" value={corners} onChange={(event) => { setQuery('corners', event.target.value); setCorners(event.target.value as Corners) }}>
            {Object.entries(CORNERS).map(([key, text]) => <option key={key} value={key}>{text}</option>)}
          </select>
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
