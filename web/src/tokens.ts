// The only place a colour value is written (DESIGN.md › Color).
export const tokens = {
  map: '#111111',
  low: '#141414', // the map's lower half
  panel: '#191919',
  raised: '#222222', // tooltip, chosen option, a mark with no logo
  rule: '#2a2a2a', // inside panels, tick lines on the map
  edge: '#3a3a3a', // on edges and axes
  ring: '#6e6e6e', // round a mark
  ink: '#eeeeee',
  mute: '#b4b4b4',
  faint: '#808080',
  up: '#50b584',
  down: '#dd7577',
  warn: '#e4ac59', // a red signal, never plain information
  focus: '#70b8ff',
} as const

/** Sets each token as a CSS custom property, such as `--ink`, on the document. */
export function applyTokens() {
  for (const [name, value] of Object.entries(tokens)) {
    document.documentElement.style.setProperty(`--${name}`, value)
  }
}
