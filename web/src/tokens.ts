// The only place a colour value is written (DESIGN.md › Color).
export const tokens = {
  map: '#111111',
  rule: '#2a2a2a',
  ink: '#eeeeee',
  mute: '#b4b4b4',
  faint: '#808080',
  ring: '#6e6e6e',
  up: '#50b584',
  down: '#dd7577',
} as const

/** Sets each token as a CSS custom property, such as `--ink`, on the document. */
export function applyTokens() {
  for (const [name, value] of Object.entries(tokens)) {
    document.documentElement.style.setProperty(`--${name}`, value)
  }
}
