// The geometry of the Market map: marks, ticks, quadrant names and labels for one size and view.
// Positions are in px from the map's top left corner.
import { redSignals } from './flags.ts'
import { signed } from './format.ts'
import { quadrantOf, type Placed, type Quadrant } from './market.ts'
import type { Subnet } from './pass.ts'

/** `margin` is what the cloud leaves free above and below it at zoom 1, for its names and the up-axis picker. */
export type Size = { width: number; height: number; margin: number }

/** `x` and `y` move the cloud's centre from the map's centre, in halves of the frame, so a resize keeps them. */
export type View = { zoom: number; x: number; y: number }
export const HOME: View = { zoom: 1, x: 0, y: 0 }

/** What a post shows. */
export type Framed = Quadrant | 'all'

/** The view with one quadrant across the whole frame, or with all four. */
export const viewOf = (framed: Framed): View =>
  framed === 'all'
    ? HOME
    : {
        zoom: 2,
        x: framed === 'Strong' || framed === 'Turning down' ? -1 : 1,
        y: framed === 'Strong' || framed === 'Turning up' ? 1 : -1,
      }

type Anchor = 'start' | 'middle' | 'end'
export type Text = { x: number; y: number; anchor: Anchor; text: string }
export type Mark = Placed & { x: number; y: number; r: number; large: boolean; hasFace: boolean; pin?: 'left' | 'right' | 'up' | 'down' }

type Box = { x: number; y: number; w: number; h: number }

const MAX_ZOOM = 10
export const LARGEST = 12
const PLAIN_R = 4
/** A small mark with a logo, or with its netuid when it has none. */
const FACE_R = 9
/** How far the ring of a Red signal runs past its mark. */
const RING = 3
const NARROW = 1024

// Percent changes are spread by a log on both sides of zero, linear near it. A smaller number
// gives the small moves more room.
const SPREAD = { across: 15, up: 5 }
const TICKS = { across: [-50, -20, 20, 50, 100, 200], up: [-30, -10, -3, 3, 10, 30] }
// The share of subnets inside the frame. The rest are pinned to its edge, with their value.
const FRAMED = 0.96

// Text widths are estimates for IBM Plex Sans. screens/map.screen.ts checks them in a browser.
const TEXT = 6.6
const NAME = 9.9
const WIDE = 11.5
const CAPITAL = 8.4
const NOT_LATIN = 15

const labelWidth = (text: string) =>
  [...text].reduce((sum, letter) => {
    if (letter > 'ÿ' && !'−–—'.includes(letter)) return sum + NOT_LATIN
    return sum + (/[MWmw@%—]/.test(letter) ? WIDE : /[A-Z]/.test(letter) ? CAPITAL : TEXT)
  }, 4)

/** The zoom buttons in the top right corner, with the key under them. No text goes under them. */
export const CONTROLS = { width: 34, height: 140, inset: 10 }

/** The up-axis picker at the top centre. No text goes under it, and the names of the quadrants stay below its line. */
const PICKER = { width: 310, height: 46 }

/** `Size.margin` for a map with the picker, and for a post, which has none. */
export const MARGIN = { map: 84, post: 64 }

const clamp = (n: number, low: number, high: number) => Math.min(Math.max(n, low), Math.max(low, high))
const spread = (n: number, by: number) => Math.sign(n) * Math.log1p(Math.abs(n) / by)

/** Half of the frame that holds the cloud at zoom 1. A low map gives up the room for its names. */
function frame({ width, height, margin }: Size) {
  const narrow = width <= NARROW
  return { halfWidth: width / 2 - (narrow ? 64 : 84), halfHeight: Math.max(height / 2 - margin, height / 4) }
}

/** Keeps the map's centre over the cloud, so that the viewer cannot lose it. */
const keep = ({ zoom, x, y }: View): View => ({ zoom, x: clamp(x, -zoom, zoom), y: clamp(y, -zoom, zoom) })

export function panned(view: View, dx: number, dy: number, size: Size) {
  const { halfWidth, halfHeight } = frame(size)
  return keep({ ...view, x: view.x + dx / halfWidth, y: view.y + dy / halfHeight })
}

/** Zooms with the point under `x`, `y` held still. */
export function zoomed(view: View, factor: number, x: number, y: number, size: Size) {
  const zoom = clamp(view.zoom * factor, 1, MAX_ZOOM)
  const by = zoom / view.zoom
  const { halfWidth, halfHeight } = frame(size)
  const [fromX, fromY] = [(x - size.width / 2) / halfWidth, (y - size.height / 2) / halfHeight]
  return keep({ zoom, x: fromX - (fromX - view.x) * by, y: fromY - (fromY - view.y) * by })
}

/** The view with a mark in the middle of the map. */
export function centredOn(mark: { x: number; y: number }, view: View, zoom: number, size: Size) {
  const { halfWidth, halfHeight } = frame(size)
  // Where the mark is in the cloud, whatever the view.
  const x = ((mark.x - size.width / 2) / halfWidth - view.x) / view.zoom
  const y = ((mark.y - size.height / 2) / halfHeight - view.y) / view.zoom
  return keep({ zoom, x: -zoom * x, y: -zoom * y })
}

/** The view that is `share` of the way from one to another. */
export const mixed = (from: View, to: View, share: number): View => ({
  zoom: from.zoom + (to.zoom - from.zoom) * share,
  x: from.x + (to.x - from.x) * share,
  y: from.y + (to.y - from.y) * share,
})

const tickText = (tick: number) => signed(tick).replace('.0', '')

const reach = (values: number[]) => {
  const sorted = values.map(Math.abs).sort((a, b) => a - b)
  return (sorted[Math.floor(FRAMED * (sorted.length - 1))] || 1) * 1.04
}

type Options = {
  /** Gives a subnet its logo, whatever its Pool. */
  isNotable: (subnet: Subnet) => boolean
  /** In a post nothing answers a pointer: there are no buttons to keep clear, and each logo has its name. The text of
   * the post names the axes and a single quadrant. */
  post?: Framed
}

export function layout(placed: Placed[], size: Size, view: View, acrossTitle: string, { isNotable, post }: Options) {
  const { width, height } = size
  const { halfWidth, halfHeight } = frame(size)
  const isOneQuadrant = post !== undefined && post !== 'all'
  const reachAcross = reach(placed.map(({ across }) => spread(across, SPREAD.across)))
  const reachUp = reach(placed.map(({ up }) => spread(up, SPREAD.up)))
  const centre = { x: width / 2 + view.x * halfWidth, y: height / 2 + view.y * halfHeight }
  const atX = (share: number) => centre.x + view.zoom * share * halfWidth
  const atY = (share: number) => centre.y - view.zoom * share * halfHeight

  /** Where two changes sit in the frame. Past 1 is outside it. */
  const shares = ({ across, up }: { across: number; up: number }) => ({
    across: spread(across, SPREAD.across) / reachAcross,
    up: spread(up, SPREAD.up) / reachUp,
  })
  const spotOf = ({ across, up }: { across: number; up: number }) => ({ x: atX(clamp(across, -1, 1)), y: atY(clamp(up, -1, 1)) })

  // Largest first, so that a small mark is drawn over a large one.
  const byPool = [...placed].sort((a, b) => b.pool - a.pool)
  const maxPool = byPool[0]?.pool || 1
  const all: Mark[] = byPool.map((subnet, i) => {
    const { across, up } = shares(subnet)
    const large = i < LARGEST
    const hasFace = large || isNotable(subnet.subnet)
    return {
      ...subnet,
      ...spotOf({ across, up }),
      r: large ? 11 + 9 * Math.sqrt(subnet.pool / maxPool) : hasFace ? FACE_R : PLAIN_R,
      large,
      hasFace,
      pin: Math.abs(across) > 1 ? (across > 0 ? 'right' : 'left') : Math.abs(up) > 1 ? (up > 0 ? 'up' : 'down') : undefined,
    }
  })

  const marks = isOneQuadrant ? all.filter((mark) => quadrantOf(mark) === post) : all

  // Each runs from the edge of a disc to where the subnet would sit without what holds its price.
  const heldLines = marks.flatMap((mark) =>
    mark.held.flatMap(({ by, to }) => {
      if (!to) return []
      const { x, y } = spotOf(shares(to))
      const length = Math.hypot(x - mark.x, y - mark.y)
      if (length <= mark.r) return []
      const from = mark.r / length
      return [{ netuid: mark.netuid, by, x1: mark.x + (x - mark.x) * from, y1: mark.y + (y - mark.y) * from, x2: x, y2: y }]
    }),
  )

  // Fixed text claims its space first. A label then takes a free place or is dropped.
  const claimed: Box[] = []
  const clear = (box: Box, of: Box[]) =>
    !of.some((o) => o.x < box.x + box.w && box.x < o.x + o.w && o.y < box.y + box.h && box.y < o.y + o.h)
  const inside = (box: Box) => box.x >= 2 && box.x + box.w <= width - 2 && box.y >= 0 && box.y + box.h <= height

  const controls = {
    x: width - CONTROLS.width - CONTROLS.inset,
    y: CONTROLS.inset,
    w: CONTROLS.width,
    h: CONTROLS.height,
  }
  if (!post) claimed.push(controls, { x: width / 2 - PICKER.width / 2, y: 0, w: PICKER.width, h: PICKER.height })

  const counts: Partial<Record<Quadrant, number>> = {}
  for (const mark of placed) counts[quadrantOf(mark)] = (counts[quadrantOf(mark)] ?? 0) + 1
  // A name shows only while most of it is inside its own quadrant: zoomed in, a corner can lie in another.
  const corner = (quadrant: Quadrant, { right = false, low = false }) => {
    const count = `${counts[quadrant] ?? 0}`
    const w = quadrant.length * NAME + 8 + count.length * TEXT
    const max = (right && !low && !post ? controls.x : width) - 12
    const x = right ? clamp(atX(1), 12 + w, max) : clamp(atX(-1), 12, max - w)
    // Above or below the cloud. Zoomed in, that is outside the map, so the name stops at its edge.
    const y = low ? clamp(atY(-1) + 36, 60, height - 26) : clamp(atY(1) - 18, post ? 24 : PICKER.height + 20, height - 80)
    const box = { x: right ? x - w : x, y: y - 20, w, h: 26 }
    if (isOneQuadrant || box.x + w / 2 > centre.x !== right || box.y + 13 > centre.y !== low) return []
    claimed.push(box)
    return [{ quadrant, count, x, y, anchor: (right ? 'end' : 'start') as Anchor }]
  }
  const names = [
    ...corner('Turning up', {}),
    ...corner('Strong', { right: true }),
    ...corner('Turning down', { right: true, low: true }),
    ...corner('Weak', { low: true }),
  ]

  const tickY = height - 6
  const title: Text = { x: width / 2, y: tickY, anchor: 'middle', text: `${acrossTitle} →` }
  const titleWidth = title.text.length * TEXT + 12
  if (!post) claimed.push({ x: title.x - titleWidth / 2, y: tickY - 12, w: titleWidth, h: 16 })

  const claim = (text: Text, box: Box) => {
    if (!inside(box) || !clear(box, claimed)) return []
    claimed.push(box)
    return [text]
  }
  const lines = {
    across: TICKS.across.map((tick) => ({ tick, at: spread(tick, SPREAD.across) / reachAcross })),
    up: TICKS.up.map((tick) => ({ tick, at: spread(tick, SPREAD.up) / reachUp })),
  }
  const shown = ({ at }: { at: number }) => Math.abs(at) <= 1
  const verticals = lines.across.filter(shown).map(({ tick, at }) => ({ tick, x: atX(at) }))
  const horizontals = lines.up.filter(shown).map(({ tick, at }) => ({ tick, y: atY(at) }))
  const ticks = [
    ...verticals.flatMap(({ tick, x }) => {
      const text = tickText(tick)
      const w = text.length * TEXT + 8
      return claim({ x, y: tickY, anchor: 'middle', text }, { x: x - w / 2, y: tickY - 12, w, h: 16 })
    }),
    ...horizontals.flatMap(({ tick, y }) => {
      const text = tickText(tick)
      return claim({ x: 8, y: y - 3, anchor: 'start', text }, { x: 6, y: y - 15, w: text.length * TEXT + 6, h: 16 })
    }),
  ]

  const ringOf = ({ subnet }: Mark) => (redSignals(subnet).length ? RING : 0)
  const plain: Box[] = []
  for (const mark of marks) {
    const out = mark.r + ringOf(mark) + 2
    const box = { x: mark.x - out, y: mark.y - out, w: 2 * out, h: 2 * out }
    if (mark.hasFace || mark.pin || ringOf(mark)) claimed.push(box)
    else plain.push(box)
  }

  // Pinned marks come first: their label is the only place that shows their value.
  const labelled = [...marks.filter(({ pin }) => pin), ...marks.filter(({ pin, large, hasFace }) => !pin && (post ? hasFace : large))]
  const labels = labelled.flatMap((mark) => {
    const value = signed(mark.pin === 'up' || mark.pin === 'down' ? mark.up : mark.across)
    const text = mark.pin ? `${mark.name} ${value}` : mark.name
    const w = labelWidth(text)
    const gap = mark.r + (mark.pin ? 12 : ringOf(mark) + 6)
    const beside = [
      { x: mark.x + gap, y: mark.y + 4, anchor: 'start' as Anchor },
      { x: mark.x - gap, y: mark.y + 4, anchor: 'end' as Anchor },
    ]
    if (mark.x > centre.x + 0.5 * view.zoom * halfWidth) beside.reverse()
    const places = [
      ...beside,
      { x: mark.x, y: mark.y - gap - 2, anchor: 'middle' as Anchor },
      { x: mark.x, y: mark.y + gap + 10, anchor: 'middle' as Anchor },
    ]
    const boxed = places.map((spot) => {
      const left = spot.anchor === 'start' ? spot.x : spot.anchor === 'end' ? spot.x - w : spot.x - w / 2
      return { spot, box: { x: left, y: spot.y - 13, w, h: 17 } }
    })
    const open = boxed.filter(({ box }) => inside(box) && clear(box, claimed))
    // Best clear of the plain marks too, which a label may cover when there is no other place.
    const best = open.find(({ box }) => clear(box, plain)) ?? open[0]
    if (!best) return []
    claimed.push(best.box)
    return [{ ...best.spot, text, netuid: mark.netuid }]
  })

  return { centre, marks, heldLines, names, title, ticks, verticals, horizontals, labels }
}
