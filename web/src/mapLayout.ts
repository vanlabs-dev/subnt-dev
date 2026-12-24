// The geometry of the Market map: marks, ticks, quadrant names and labels for one size and view.
// Positions are in px from the map's top left corner.
import { signed } from './format.ts'
import { quadrantOf, type Placed, type Quadrant } from './market.ts'

export type Size = { width: number; height: number }

/** `x` and `y` move the cloud's centre away from the map's centre. */
export type View = { zoom: number; x: number; y: number }
export const HOME: View = { zoom: 1, x: 0, y: 0 }

type Anchor = 'start' | 'middle' | 'end'
export type Text = { x: number; y: number; anchor: Anchor; text: string }
export type Mark = Placed & { x: number; y: number; r: number; large: boolean; pin?: 'left' | 'right' | 'up' | 'down' }

type Box = { x: number; y: number; w: number; h: number }

const MAX_ZOOM = 10
const LARGEST = 12
const PLAIN_R = 4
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

export const TITLE = '30d price change →'
/** The zoom buttons in the top right corner. No text goes under them. */
export const CONTROLS = { width: 34, height: 100, inset: 10 }

const clamp = (n: number, low: number, high: number) => Math.min(Math.max(n, low), Math.max(low, high))
const spread = (n: number, by: number) => Math.sign(n) * Math.log1p(Math.abs(n) / by)

/** Half of the frame that holds the cloud at zoom 1. */
function frame({ width, height }: Size) {
  const narrow = width <= NARROW
  return { halfWidth: width / 2 - (narrow ? 64 : 84), halfHeight: height / 2 - 64 }
}

/** Keeps the map's centre over the cloud, so that the viewer cannot lose it. */
function keep(view: View, size: Size): View {
  const { halfWidth, halfHeight } = frame(size)
  const zoom = clamp(view.zoom, 1, MAX_ZOOM)
  return {
    zoom,
    x: clamp(view.x, -zoom * halfWidth, zoom * halfWidth),
    y: clamp(view.y, -zoom * halfHeight, zoom * halfHeight),
  }
}

export const panned = (view: View, dx: number, dy: number, size: Size) =>
  keep({ ...view, x: view.x + dx, y: view.y + dy }, size)

/** Zooms with the point under `x`, `y` held still. */
export function zoomed(view: View, factor: number, x: number, y: number, size: Size) {
  const zoom = clamp(view.zoom * factor, 1, MAX_ZOOM)
  const by = zoom / view.zoom
  const [fromX, fromY] = [x - size.width / 2, y - size.height / 2]
  return keep({ zoom, x: fromX - (fromX - view.x) * by, y: fromY - (fromY - view.y) * by }, size)
}

const reach = (values: number[]) => {
  const sorted = values.map(Math.abs).sort((a, b) => a - b)
  return (sorted[Math.floor(FRAMED * (sorted.length - 1))] || 1) * 1.04
}

export function layout(placed: Placed[], size: Size, view: View) {
  const { width, height } = size
  const { halfWidth, halfHeight } = frame(size)
  const reachAcross = reach(placed.map(({ across }) => spread(across, SPREAD.across)))
  const reachUp = reach(placed.map(({ up }) => spread(up, SPREAD.up)))
  const centre = { x: width / 2 + view.x, y: height / 2 + view.y }
  const atX = (share: number) => centre.x + view.zoom * share * halfWidth
  const atY = (share: number) => centre.y - view.zoom * share * halfHeight

  // Largest first, so that a small mark is drawn over a large one.
  const byPool = [...placed].sort((a, b) => b.pool - a.pool)
  const maxPool = byPool[0]?.pool || 1
  const marks: Mark[] = byPool.map((subnet, i) => {
    const across = spread(subnet.across, SPREAD.across) / reachAcross
    const up = spread(subnet.up, SPREAD.up) / reachUp
    const large = i < LARGEST
    return {
      ...subnet,
      x: atX(clamp(across, -1, 1)),
      y: atY(clamp(up, -1, 1)),
      r: large ? 7 + 13 * Math.sqrt(subnet.pool / maxPool) : PLAIN_R,
      large,
      pin: Math.abs(across) > 1 ? (across > 0 ? 'right' : 'left') : Math.abs(up) > 1 ? (up > 0 ? 'up' : 'down') : undefined,
    }
  })

  // Fixed text claims its space first. A label then takes a free place or is dropped.
  const claimed: Box[] = []
  const free = (box: Box) =>
    !claimed.some((c) => c.x < box.x + box.w && box.x < c.x + c.w && c.y < box.y + box.h && box.y < c.y + c.h)
  const inside = (box: Box) => box.x >= 2 && box.x + box.w <= width - 2 && box.y >= 0 && box.y + box.h <= height

  const controls = {
    x: width - CONTROLS.width - CONTROLS.inset,
    y: CONTROLS.inset,
    w: CONTROLS.width,
    h: CONTROLS.height,
  }
  claimed.push(controls)

  const counts: Partial<Record<Quadrant, number>> = {}
  for (const mark of placed) counts[quadrantOf(mark)] = (counts[quadrantOf(mark)] ?? 0) + 1
  const name = (quadrant: Quadrant, right: boolean, low: boolean) => {
    const count = `${counts[quadrant] ?? 0}`
    const w = quadrant.length * NAME + 8 + count.length * TEXT
    const max = (right && !low ? controls.x : width) - 12
    const x = right ? clamp(atX(1), 12 + w, max) : clamp(atX(-1), 12, max - w)
    // Above or below the cloud. Zoomed in, that is outside the map, so the name stops at its edge.
    const y = low ? clamp(atY(-1) + 36, 60, height - 26) : clamp(atY(1) - 18, 24, height - 80)
    claimed.push({ x: right ? x - w : x, y: y - 20, w, h: 26 })
    return { quadrant, count, x, y, anchor: (right ? 'end' : 'start') as Anchor }
  }
  const names = [
    name('Turning up', false, false),
    name('Strong', true, false),
    name('Turning down', true, true),
    name('Weak', false, true),
  ]

  const tickY = height - 6
  const title: Text = { x: width / 2, y: tickY, anchor: 'middle', text: TITLE }
  const titleWidth = TITLE.length * TEXT + 12
  claimed.push({ x: title.x - titleWidth / 2, y: tickY - 12, w: titleWidth, h: 16 })

  for (const { x, y, r, large, pin } of marks) {
    if (large || pin) claimed.push({ x: x - r - 2, y: y - r - 2, w: 2 * r + 4, h: 2 * r + 4 })
  }

  const claim = (text: Text, box: Box) => {
    if (!inside(box) || !free(box)) return []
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
      const text = signed(tick).replace('.0', '')
      const w = text.length * TEXT + 8
      return claim({ x, y: tickY, anchor: 'middle', text }, { x: x - w / 2, y: tickY - 12, w, h: 16 })
    }),
    ...horizontals.flatMap(({ tick, y }) => {
      const text = signed(tick).replace('.0', '')
      return claim({ x: 8, y: y - 3, anchor: 'start', text }, { x: 6, y: y - 15, w: text.length * TEXT + 6, h: 16 })
    }),
  ]

  // Pinned marks come first: their label is the only place that shows their value.
  const labelled = [...marks.filter(({ pin }) => pin), ...marks.filter(({ pin, large }) => large && !pin)]
  const labels = labelled.flatMap((mark) => {
    const value = signed(mark.pin === 'up' || mark.pin === 'down' ? mark.up : mark.across)
    const text = mark.pin ? `${mark.name} ${value}` : mark.name
    const w = text.length * TEXT + 4
    const gap = mark.r + (mark.pin ? 12 : 6)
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
    for (const place of places) {
      const left = place.anchor === 'start' ? place.x : place.anchor === 'end' ? place.x - w : place.x - w / 2
      const label = claim({ ...place, text }, { x: left, y: place.y - 13, w, h: 17 })
      if (label.length) return [{ ...label[0], netuid: mark.netuid }]
    }
    return []
  })

  return { centre, marks, names, title, ticks, verticals, horizontals, labels }
}
