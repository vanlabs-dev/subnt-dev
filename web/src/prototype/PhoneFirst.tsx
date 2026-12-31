// PROTOTYPE, throwaway (issue 125): how does the phone home show the first look, and where does the quadrant list go?
// Three variants on the phone home, with ?variant=, ?day= and ?stars=.
// A: one shared chart, the rest behind a bottom bar. B: big chart rows, quadrants below. C: a fifth page in the quadrant swipe.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { AxisChoice } from '../AxisChoice.tsx'
import { Choice } from '../Choice.tsx'
import { direction, signed } from '../format.ts'
import { Link } from '../Link.tsx'
import { quadrantOf, type Placed, type Quadrant, type UpAxis } from '../market.ts'
import type { Pass, Subnet } from '../pass.ts'
import { PhoneAllSubnets } from '../PhoneAllSubnets.tsx'
import { Row } from '../PhoneHome.tsx'
import { showStart } from '../scroll.ts'
import { search } from '../search.ts'
import { setQuery } from '../url.ts'
import { useSwipe } from '../useSwipe.ts'
import { useUpAxis } from '../useUpAxis.ts'
import { toggleStar, useWatchlist } from '../watchlist.ts'
import { DAYS, look as lookAt, type Day, type Listed, type Look } from './days.ts'
import { asked, STARS, starsFor, type Stars } from './FirstLook.tsx'
import { Empty, Head, keyOf, Logo, MoveChart, NewsLine, ReasonText, SHOWN, useStarred } from './parts.tsx'
import { nameOf, timesText } from './round3.tsx'
import { Lines } from './round4.tsx'
import { wear } from './tokens.ts'
import { PanelHead } from './TopBar.tsx'
import './PhoneFirst.css'

const VARIANTS = { A: 'One chart', B: 'Big rows', C: 'Fifth tab' } as const
type Variant = keyof typeof VARIANTS
const QUADRANTS: Quadrant[] = ['Turning up', 'Strong', 'Turning down', 'Weak']

/** The picked grey, without the desktop layout that its skin brings. */
export function wearPhone() {
  const off = wear('merged', 6)
  delete document.documentElement.dataset.skin
  return off
}

type Only = 'red' | 'watch'
function allUrl(only?: Only) {
  const query = new URLSearchParams(location.search)
  query.set('view', 'all')
  if (only) query.set('only', only)
  else query.delete('only')
  return `/?${query}`
}

// Outside the component, so that Back from a subnet does not set the stars again.
let seeded = ''

export function PhoneFirst({ pass, view }: { pass: Pass; view: 'home' | 'all' }) {
  const [variant, setVariant] = useState<Variant>(() => asked('variant', VARIANTS, 'A'))
  const [day, setDay] = useState<Day>(() => asked('day', DAYS, 'today'))
  const [stars, setStars] = useState<Stars>(() => asked('stars', STARS, 'some'))
  const look = useMemo(() => lookAt(pass, day), [pass, day])
  const { watched } = useWatchlist()
  useEffect(() => {
    if (seeded === `${day}${stars}`) return
    seeded = `${day}${stars}`
    const want = starsFor(look, stars)
    const have = watched(look.pass.subnets!)
    const differs = (one: Subnet, others: Subnet[]) => !others.some(({ netuid }) => netuid === one.netuid)
    for (const subnet of [...have.filter((one) => differs(one, want)), ...want.filter((one) => differs(one, have))]) toggleStar(subnet)
  }, [look, day, stars])

  if (view === 'all') return <All look={look} />
  const step = (by: number) => {
    const keys = Object.keys(VARIANTS) as Variant[]
    const next = keys[(keys.indexOf(variant) + by + keys.length) % keys.length]
    setQuery('variant', next)
    setQuery('tab')
    setVariant(next)
    scrollTo(0, 0)
  }
  const Shown = { A: VariantA, B: VariantB, C: VariantC }[variant]
  return (
    <>
      {/* At the top and not fixed: at the bottom it would cover variant A's bar. */}
      <div className="p-switcher">
        <button type="button" aria-label="Previous variant" onClick={() => step(-1)}>←</button>
        <strong>{variant} ({VARIANTS[variant]})</strong>
        <button type="button" aria-label="Next variant" onClick={() => step(1)}>→</button>
        <select aria-label="Day" value={day} onChange={(event) => { setQuery('day', event.target.value); setDay(event.target.value as Day) }}>
          {Object.entries(DAYS).map(([key, text]) => <option key={key} value={key}>{text}</option>)}
        </select>
        <select aria-label="Stars" value={stars} onChange={(event) => { setQuery('stars', event.target.value); setStars(event.target.value as Stars) }}>
          {Object.entries(STARS).map(([key, text]) => <option key={key} value={key}>{text}</option>)}
        </select>
      </div>
      <Shown key={`${variant}${day}`} look={look} />
    </>
  )
}

// ---------- shared parts ----------

const Top = ({ look, children }: { look: Look; children?: ReactNode }) => (
  <div className="p-head">
    <PanelHead pass={look.pass} now={look.now + 12 * 60_000} strip="edge" />
    {children}
  </div>
)

/** With nothing to compare with, the count is not known. */
const countText = ({ since, main }: Look) => (since === undefined ? '–' : main.length)

const StarIcon = () => <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 2.2l2.35 4.9 5.35.7-3.9 3.73.97 5.32L10 14.3l-4.77 2.55.97-5.32L2.3 7.8l5.35-.7z" /></svg>
const FindIcon = () => <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M14 8.5a5.5 5.5 0 1 1-11 0a5.5 5.5 0 0 1 11 0M12.5 12.5l5 5" /></svg>

/** The starred subnets that changed. It opens the full Watchlist. */
function StarredLine({ look }: { look: Look }) {
  const { count, changed } = useStarred(look)
  if (!count || look.since === undefined) return null
  return (
    <div className="p-starred">
      <Link href={allUrl('watch')}>{changed.length ? `★ ${changed.length} of ${count} changed` : `★ None of your ${count} changed`} ›</Link>
      {changed.map((item) => (
        <Link key={keyOf(item)} href={`/sn/${item.subnet.netuid}`}>{nameOf(item)} <b className={direction(item.move)}>{signed(item.move)}</b></Link>
      ))}
    </div>
  )
}

function Name({ item }: { item: Listed }) {
  const starred = useWatchlist().isWatched(item.subnet)
  return <>{nameOf(item)}{starred && <i className="p-star" role="img" aria-label="starred">★</i>}</>
}

const More = ({ look, open, onToggle }: { look: Look; open: boolean; onToggle: () => void }) =>
  look.main.length > SHOWN && (
    <button type="button" className="p-more" aria-expanded={open} onClick={onToggle}>{open ? 'Show the first 6' : `${look.main.length - SHOWN} more`}</button>
  )

const Input = ({ text, onText, focus }: { text: string; onText: (text: string) => void; focus?: boolean }) => (
  <input className="p-input" type="search" autoFocus={focus} value={text} onChange={(event) => onText(event.target.value)} aria-label="Search subnets by name or netuid" placeholder="Search name or netuid" />
)

function Results({ subnets, text }: { subnets: Subnet[]; text: string }) {
  const found = search(subnets, text)
  return (
    <ul className="p-found">
      {found.map((subnet) => (
        <li key={`${subnet.netuid}-${subnet.registered_at}`}>
          <Logo item={{ subnet } as Listed} />
          <Link href={`/sn/${subnet.netuid}`}>{subnet.name || `SN${subnet.netuid}`}</Link>
          <small>SN{subnet.netuid}</small>
          <b className={direction(subnet.figures?.change_7d?.value)}>{signed(subnet.figures?.change_7d?.value ?? undefined)}<small> 7d</small></b>
        </li>
      ))}
      {found.length === 0 && <li className="none">No subnet matches.</li>}
    </ul>
  )
}

const inQuadrant = (placed: Placed[], name: Quadrant) =>
  placed.filter((mark) => quadrantOf(mark) === name).sort((a, b) => Math.abs(b.up) - Math.abs(a.up))

const QuadrantRows = ({ placed, name, axis }: { placed: Placed[]; name: Quadrant; axis: UpAxis }) => (
  <ul className="rows">{inQuadrant(placed, name).map((mark) => <Row key={mark.netuid} mark={mark} axis={axis} />)}</ul>
)

/** The quadrant list as it is on the phone today. */
function Quadrants({ look }: { look: Look }) {
  const { axis, has, pick, placed } = useUpAxis(look.pass.subnets!)
  const [quadrant, setQuadrant] = useState<Quadrant>('Turning up')
  const pinned = useRef<HTMLDivElement>(null)
  const swipe = useSwipe(QUADRANTS.indexOf(quadrant), 4, (page, pane) => {
    setQuadrant(QUADRANTS[page])
    showStart(pane, pinned.current!)
  })
  return (
    <>
      <div className="phone-strip">
        <AxisChoice axis={axis} has={has} onPick={pick} />
        <Link className="quiet" href={allUrl()}>All subnets</Link>
      </div>
      <div ref={pinned} className="pinned">
        <Choice name="quadrant" legend="Quadrant" className="quadrants" value={quadrant} onPick={(name) => swipe.turn(QUADRANTS.indexOf(name))}
          options={QUADRANTS.map((value) => ({ value, label: <>{value} <b>{inQuadrant(placed, value).length}</b></> }))} />
      </div>
      <div className="swiped" {...swipe.handlers}>
        <div ref={swipe.pane} className="pane"><QuadrantRows placed={placed} name={quadrant} axis={axis} /></div>
      </div>
    </>
  )
}

// ---------- A: one chart ----------

const TABS = { changed: 'Changed', market: 'Market', search: 'Search' } as const
type Tab = keyof typeof TABS

/** Every changed subnet shares one pinned chart. A tap on a row brings its line to the front. */
function VariantA({ look }: { look: Look }) {
  const [tab, setTab] = useState<Tab>(() => asked('tab', TABS, 'changed'))
  const [more, setMore] = useState(false)
  const [picked, setPicked] = useState<string>()
  const [text, setText] = useState('')
  const shown = more ? look.main : look.main.slice(0, SHOWN)
  const lead = shown.find((item) => keyOf(item) === picked) ?? shown[0]
  const open = (next: Tab) => {
    setQuery('tab', next === 'changed' ? undefined : next)
    setTab(next)
    scrollTo(0, 0)
  }
  return (
    <main className="phone p p-a">
      <Top look={look} />
      {tab === 'changed' && (
        <>
          <Head look={look} />
          <NewsLine look={look} />
          <StarredLine look={look} />
          <Empty look={look} />
          {lead && (
            <section className="p-lead">
              <Link href={`/sn/${lead.subnet.netuid}`}>
                <Logo item={lead} />
                <strong><Name item={lead} /> ›</strong>
                <b className={direction(lead.move)}>{signed(lead.move)}</b>
              </Link>
              <p>{lead.reasons.map((reason) => <ReasonText key={reason.label} {...reason} />)}</p>
              <Lines items={look.main} lead={lead} now={look.now} width={Math.min(innerWidth, 600) - 16} height={172} />
              <small>{timesText(lead)}{lead.tag && `. ${lead.tag}`}</small>
            </section>
          )}
          <ul className="p-compact">
            {shown.map((item) => (
              <li key={keyOf(item)}>
                <button type="button" aria-current={item === lead} onClick={() => setPicked(keyOf(item))}>
                  <Logo item={item} />
                  <strong><Name item={item} /></strong>
                  <ReasonText {...item.reasons[0]} detail={undefined} />
                  <b className={direction(item.move)}>{signed(item.move)}</b>
                </button>
              </li>
            ))}
          </ul>
          <More look={look} open={more} onToggle={() => setMore(!more)} />
          {!lead && <Quadrants look={look} />}
        </>
      )}
      {tab === 'market' && <Quadrants look={look} />}
      {tab === 'search' && (
        <>
          <div className="p-search"><Input text={text} onText={setText} focus /></div>
          {text.trim() ? <Results subnets={look.pass.subnets!} text={text} /> : <p className="p-hint">Every subnet, by name or netuid. <Link href={allUrl()}>All subnets</Link></p>}
        </>
      )}
      <nav className="p-bar">
        <button type="button" aria-current={tab === 'changed'} onClick={() => open('changed')}><b>{countText(look)}</b>Changed</button>
        <button type="button" aria-current={tab === 'market'} onClick={() => open('market')}>
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 2.5v15M2.5 10h15M5.5 6h.01M14 5h.01M6 14.5h.01M14.5 13.5h.01" /></svg>Market
        </button>
        <button type="button" aria-current={tab === 'search'} onClick={() => open('search')}><FindIcon />Search</button>
        <Link href={allUrl('watch')}><StarIcon />Watchlist</Link>
      </nav>
    </main>
  )
}

// ---------- B: big rows ----------

/** Search first, then one wide chart for each changed subnet, then the quadrant list on the same page. */
function VariantB({ look }: { look: Look }) {
  const [more, setMore] = useState(false)
  const [text, setText] = useState('')
  const shown = more ? look.main : look.main.slice(0, SHOWN)
  return (
    <main className="phone p p-b">
      <Top look={look} />
      <div className="p-search"><Input text={text} onText={setText} /></div>
      {text.trim() ? <Results subnets={look.pass.subnets!} text={text} /> : (
        <>
          <Head look={look} />
          <NewsLine look={look} />
          <StarredLine look={look} />
          <Empty look={look} />
          <ul className="p-big">
            {shown.map((item) => (
              <li key={keyOf(item)}>
                <div className="line">
                  <Logo item={item} />
                  <Link href={`/sn/${item.subnet.netuid}`}><Name item={item} /></Link>
                  <b className={direction(item.move)}>{signed(item.move)}</b>
                </div>
                <MoveChart item={item} now={look.now} hours={24} height={76} fillTo="start" />
                <div className="why">
                  {item.reasons.map((reason) => <ReasonText key={reason.label} {...reason} />)}
                  {item.tag && <span className="reason">{item.tag}</span>}
                </div>
              </li>
            ))}
          </ul>
          <More look={look} open={more} onToggle={() => setMore(!more)} />
          <h2 className="p-h2">The whole market</h2>
          <Quadrants look={look} />
        </>
      )}
    </main>
  )
}

// ---------- C: fifth tab ----------

const PAGES = ['Changed', ...QUADRANTS] as const

/** What changed is the first page of the swipe that the quadrants already have. */
function VariantC({ look }: { look: Look }) {
  const { axis, has, pick, placed } = useUpAxis(look.pass.subnets!)
  const [page, setPage] = useState(() => Math.max(0, PAGES.indexOf((new URLSearchParams(location.search).get('tab') ?? 'Changed') as Quadrant)))
  const [more, setMore] = useState(false)
  const [text, setText] = useState<string>()
  const { count } = useStarred(look)
  const pinned = useRef<HTMLDivElement>(null)
  const swipe = useSwipe(page, PAGES.length, (next, pane) => {
    setQuery('tab', next ? PAGES[next] : undefined)
    setPage(next)
    showStart(pane, pinned.current!)
  })
  const shown = more ? look.main : look.main.slice(0, SHOWN)
  if (text !== undefined)
    return (
      <main className="phone p p-c">
        <div className="p-head p-finding"><Input text={text} onText={setText} focus /><button type="button" onClick={() => setText(undefined)}>Cancel</button></div>
        {text.trim() && <Results subnets={look.pass.subnets!} text={text} />}
      </main>
    )
  return (
    <main className="phone p p-c">
      <Top look={look}>
        <Link className="p-icon" aria-label={`Watchlist, ${count}`} href={allUrl('watch')}><StarIcon /></Link>
        <button type="button" className="p-icon" aria-label="Search" onClick={() => setText('')}><FindIcon /></button>
      </Top>
      <div ref={pinned} className="pinned">
        <Choice name="page" legend="Page" className="quadrants five" value={PAGES[page]} onPick={(name) => swipe.turn(PAGES.indexOf(name))}
          options={PAGES.map((value) => ({ value, label: <>{value} <b>{value === 'Changed' ? countText(look) : inQuadrant(placed, value).length}</b></> }))} />
      </div>
      <div className="swiped" {...swipe.handlers}>
        <div ref={swipe.pane} className="pane">
          {page === 0 ? (
            <>
              <Head look={look} />
              <NewsLine look={look} />
              <StarredLine look={look} />
              <Empty look={look} />
              <ul className="p-mid">
                {shown.map((item) => (
                  <li key={keyOf(item)}>
                    <Logo item={item} />
                    <div>
                      <Link href={`/sn/${item.subnet.netuid}`}><Name item={item} /></Link>
                      {item.reasons.map((reason) => <ReasonText key={reason.label} {...reason} detail={undefined} />)}
                    </div>
                    <MoveChart item={item} now={look.now} hours={24} height={40} fillTo="start" />
                    <b className={direction(item.move)}>{signed(item.move)}</b>
                  </li>
                ))}
              </ul>
              <More look={look} open={more} onToggle={() => setMore(!more)} />
            </>
          ) : (
            <>
              <div className="phone-strip">
                <AxisChoice axis={axis} has={has} onPick={pick} />
                <Link className="quiet" href={allUrl()}>All subnets</Link>
              </div>
              <QuadrantRows placed={placed} name={PAGES[page] as Quadrant} axis={axis} />
            </>
          )}
        </div>
      </div>
    </main>
  )
}

// ---------- All subnets with its two filters ----------

function All({ look }: { look: Look }) {
  const [only, setOnly] = useState(() => new URLSearchParams(location.search).get('only') ?? 'all')
  const { watched } = useWatchlist()
  const subnets = look.pass.subnets!
  const sets: Record<string, Subnet[]> = { all: subnets, red: subnets.filter(({ red_signals }) => red_signals?.length), watch: watched(subnets) }
  const home = () => {
    const query = new URLSearchParams(location.search)
    query.delete('view')
    query.delete('only')
    return `/?${query}`
  }
  return (
    <div className="phone p">
      <div className="p-head p-all">
        <Link href={home()}>← Back</Link>
        <Choice name="only" legend="Show" value={only} onPick={(next) => { setQuery('only', next === 'all' ? undefined : next); setOnly(next) }}
          options={[['all', 'All'], ['red', 'Red signals'], ['watch', 'Watchlist']].map(([value, text]) => ({ value, label: `${text} ${sets[value].length}` }))} />
      </div>
      {sets[only].length ? <PhoneAllSubnets key={only} subnets={sets[only]} /> : <p className="p-hint">You have no starred subnets.</p>}
    </div>
  )
}
