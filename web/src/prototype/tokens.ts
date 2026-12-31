// PROTOTYPE, throwaway (issue 129). The values of the four directions, from docs/research/lighter-dark-look.md
// on branch research/lighter-dark-look. Values that file does not give (low, usual, news) are marked.
import { tokens } from '../tokens.ts'

type Skin = { name: string; css?: string; radius: 0 | 6; fillTo?: 'floor' | 'start'; vars: Record<string, string> }

const shared = { warn: '#e4ac59', focus: '#70b8ff' }

// Round 2: the owner found Charcoal flat, "no real depth and 'pop' anywhere". These start from it. All values are mine.
const deep = {
  ...shared,
  page: '#2a2a2a', map: '#1f1f1f', low: 'transparent', panel: '#3a3a3a', raised: '#4a4a4a',
  rule: '#4a4a4a', edge: '#5a5a5a', ring: '#8c8c8c', disc: '#474747',
  ink: '#f6f6f6', mute: '#d2d2d2', faint: '#b4b4b4',
  up: '#7ad3a7', down: '#f4a3a4', 'fill-up': '#3f8f68', 'fill-down': '#a8565a', 'line-up': '#b4f0d1', 'line-down': '#ffd0d0', older: '#8c8c8c',
  accent: '#f4f4f4',
  turning: '#8fbdf5', lending: '#c0a9f7', owner: '#eba6d2', red: '#e4ac59',
}
const light = {
  lit: 'linear-gradient(#444444, #353535)',
  lift: 'inset 0 1px 0 #5e5e5e, 0 1px 2px rgb(0 0 0 / 0.5), 0 8px 18px rgb(0 0 0 / 0.35)',
  well: 'inset 0 2px 10px rgb(0 0 0 / 0.55), 0 1px 0 #414141',
  drop: 'drop-shadow(0 3px 4px rgb(0 0 0 / 0.6))',
}

export const SKINS = {
  today: { name: 'Today', radius: 0, vars: { ...tokens, page: tokens.map, disc: tokens.rule } },
  charcoal: {
    name: 'Charcoal',
    radius: 6,
    fillTo: 'floor',
    vars: {
      ...shared,
      page: '#2c2c2c', map: '#313131', low: '#363636' /* mine */, panel: '#393939', raised: '#474747',
      rule: '#474747', edge: '#5a5a5a' /* mine */, ring: '#8c8c8c', disc: '#474747',
      ink: '#f4f4f4', mute: '#d0d0d0', faint: '#b0b0b0',
      up: '#7ad3a7', down: '#f4a3a4', 'fill-up': '#45554d', 'fill-down': '#5b4c4c', older: '#8c8c8c',
      accent: '#f4f4f4',
    },
  },
  dusk: {
    name: 'Dusk',
    radius: 6,
    fillTo: 'floor',
    vars: {
      ...shared,
      page: '#1e2130', map: '#232738', low: '#272b3d' /* mine */, panel: '#2a2e40', raised: '#363b50',
      rule: '#363b50', edge: '#4a5069' /* mine */, ring: '#7d86a3', disc: '#363b50',
      ink: '#eef0f7', mute: '#bcc2d6', faint: '#a3aac0',
      up: '#6cc99b', down: '#ee9496', 'fill-up': '#364a50', 'fill-down': '#4d404f', older: '#7d86a3',
      accent: '#9db4e8',
    },
  },
  fields: {
    name: 'Colour fields',
    radius: 0,
    fillTo: 'floor',
    vars: {
      ...shared,
      focus: '#f0f0f0',
      page: '#171717', map: '#1b1b1b', low: '#1f1f1f' /* mine */, panel: '#232323', raised: '#2e2e2e',
      rule: '#2e2e2e', edge: '#3c3c3c', ring: '#6e6e6e', disc: '#2e2e2e',
      ink: '#f0f0f0', mute: '#c6c6c6', faint: '#adadad',
      up: '#6cc99b', down: '#ee9496', 'fill-up': '#3c3c3c', 'fill-down': '#3c3c3c', older: '#adadad',
      accent: '#f0f0f0',
      turning: '#7fb2f0', 'turning-tile': '#323a44', 'turning-fill': '#3e4c5e',
      lending: '#b095f2', 'lending-tile': '#3a3544', 'lending-fill': '#4c435e',
      owner: '#e79bcb', 'owner-tile': '#42363e', 'owner-fill': '#5b4553',
      red: '#e4ac59', 'red-tile': '#42392c', 'red-fill': '#5a4a33',
    },
  },
  paper: {
    name: 'Paper window',
    radius: 0,
    fillTo: 'start',
    vars: {
      ...shared,
      page: '#1c1c1c', map: '#202020', low: '#232323' /* mine */, panel: '#262626', raised: '#323232',
      rule: '#323232', edge: '#444444' /* mine */, ring: '#7a7a7a', disc: '#323232',
      ink: '#f0f0f0', mute: '#bdbdbd', faint: '#a0a0a0',
      up: '#50b584', down: '#e78789', 'fill-up': '#2e4037', 'fill-down': '#473435', older: '#7a7a7a',
      accent: '#e4e2dc',
      paper: '#e4e2dc', 'paper-rule': '#c9c6be', 'paper-ink': '#1c1c1c', 'paper-mute': '#4d4b46', 'paper-faint': '#5c5954',
      'paper-up': '#17633f', 'paper-down': '#a12f33', 'paper-fill-up': '#c3cec3', 'paper-fill-down': '#d9c5c1',
    },
  },
  raised: { name: 'Raised', radius: 6, fillTo: 'floor', vars: { ...deep, ...light } },
  blocks: {
    name: 'Blocks',
    radius: 6,
    fillTo: 'floor',
    vars: deep,
  },
  stage: {
    name: 'Stage',
    radius: 6,
    fillTo: 'floor',
    vars: {
      ...deep, ...light,
      'lead-up': '#58bd8b', 'lead-down': '#ea8486', 'lead-flat': '#c4c4c4', 'lead-ink': '#0f1713',
      'lead-fill-up': '#3d9a6c', 'lead-fill-down': '#cc6063',
    },
  },
  // Round 3: three layouts, each with its own ground. All values are mine.
  merged: {
    name: 'Map floor, merged',
    css: 'floor',
    radius: 6,
    vars: {
      ...shared,
      page: '#2b3031', map: '#2b3031', low: 'transparent', panel: '#343a3b', raised: '#41484a',
      rule: '#434b4c', edge: '#566062', ring: '#93a09f', disc: '#434b4c',
      ink: '#f3f5f3', mute: '#cdd4d1', faint: '#a9b3b0',
      up: '#86dcb0', down: '#ffa596', accent: '#f3f5f3', older: '#93a09f',
      'fill-up': '#3f6655', 'fill-down': '#77504b',
      glass: 'rgb(39 44 45 / 0.78)', 'glass-edge': 'rgb(255 255 255 / 0.13)',
      cast: '0 2px 5px rgb(0 0 0 / 0.22), 0 18px 44px rgb(0 0 0 / 0.3)',
      strong: '#2d433b', weak: '#443436', 'turning-up': '#2d3a3f', 'turning-down': '#3b3936',
    },
  },
  floor: {
    name: 'Map floor',
    radius: 6,
    vars: {
      ...shared,
      page: '#2b3031', map: '#2b3031', low: 'transparent', panel: '#343a3b', raised: '#41484a',
      rule: '#434b4c', edge: '#566062', ring: '#93a09f', disc: '#434b4c',
      ink: '#f3f5f3', mute: '#cdd4d1', faint: '#a9b3b0',
      up: '#86dcb0', down: '#ffa596', accent: '#f3f5f3', older: '#93a09f',
      'fill-up': '#3f6655', 'fill-down': '#77504b',
      glass: 'rgb(39 44 45 / 0.78)', 'glass-edge': 'rgb(255 255 255 / 0.13)',
      cast: '0 2px 5px rgb(0 0 0 / 0.22), 0 18px 44px rgb(0 0 0 / 0.3)',
      strong: '#2d433b', weak: '#443436', 'turning-up': '#2d3a3f', 'turning-down': '#3b3936',
    },
  },
  record: {
    name: 'One at a time',
    radius: 6,
    vars: {
      ...shared,
      page: '#2d2825', map: '#2d2825', low: '#322c29', panel: '#38322e', raised: '#463f3a',
      rule: '#453d38', edge: '#5d534c', ring: '#a0948a', disc: '#463f3a',
      ink: '#f6f0e7', mute: '#d3c9bd', faint: '#b0a599',
      up: '#93d9a9', down: '#f7a08a', accent: '#f6f0e7', older: '#a0948a',
      'fill-up': '#435544', 'fill-down': '#6b443a',
    },
  },
  onechart: {
    name: 'One chart',
    radius: 6,
    vars: {
      ...shared,
      page: '#24313a', map: '#24313a', low: '#28363f', panel: '#2d3c46', raised: '#3a4b56',
      rule: '#364651', edge: '#4d606c', ring: '#8ba0ac', disc: '#3a4b56',
      ink: '#eff5f7', mute: '#c6d3da', faint: '#a2b3bd',
      up: '#83e3b6', down: '#ffa38f', accent: '#eff5f7', older: '#8ba0ac',
      'fill-up': '#33564f', 'fill-down': '#5c4a4c',
    },
  },
} satisfies Record<string, Skin>
export type SkinKey = keyof typeof SKINS

/** Puts one direction on the document. Returns what takes it off. */
export function wear(key: SkinKey, radius: number) {
  const root = document.documentElement
  const vars = { ...SKINS[key].vars, radius: `${radius}px` }
  for (const [name, value] of Object.entries(vars)) root.style.setProperty(`--${name}`, value)
  const skin: Skin = SKINS[key]
  root.dataset.skin = skin.css ?? key
  return () => {
    for (const name of Object.keys(vars)) root.style.removeProperty(`--${name}`)
    for (const [name, value] of Object.entries(tokens)) root.style.setProperty(`--${name}`, value)
    delete root.dataset.skin
  }
}

/** What the arrows step through in this round. The rest stay open by ?variant=. */
export const ROUND: SkinKey[] = ['merged', 'floor', 'record', 'onechart']
