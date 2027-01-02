// The only place a colour value is written (DESIGN.md › Color).
export const tokens = {
  page: '#262626', // also what floats over the map
  control: '#2f2f2f', // also a pinned header
  raised: '#3a3a3a', // a row under the pointer or pressed
  rule: '#3f3f3f', // inside panels, a mark with no logo
  edge: '#565656', // on edges
  ink: '#f7f7f7',
  mute: '#cfcfcf', // the faintest text on a quadrant
  faint: '#a8a8a8',
  up: '#86dcb0',
  down: '#ffa596',
  warn: '#e4ac59', // a red signal, never plain information
  focus: '#70b8ff',
  // The grounds of the map.
  strong: '#2d433b',
  weak: '#443436',
  'turning-up': '#2d3a3f',
  'turning-down': '#3b3936',
  // Shadows, only for what floats over the map.
  cast: '0 2px 5px rgb(0 0 0 / 0.22), 0 18px 44px rgb(0 0 0 / 0.3)',
  'logo-cast': '0 2px 3px rgb(0 0 0 / 0.35)',
} as const

/** Sets each token as a CSS custom property, such as `--ink`, on the document. */
export function applyTokens() {
  for (const [name, value] of Object.entries(tokens)) {
    document.documentElement.style.setProperty(`--${name}`, value)
  }
}
