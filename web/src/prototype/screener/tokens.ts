// PROTOTYPE, throwaway (issue #15). The only place a colour value is written (DESIGN.md › Color).
// CSS reads these as --mm-* custom properties set on the .mm root; SVG and canvas code reads T directly.
// Chrome is neutral gray with no hue. Only up, down and warn carry colour, and only on data.
export const T = {
  map: '#111111', // map background, badge digits, cutouts
  mapLow: '#141414', // lower half of the map (7d below 0)
  surface: '#191919', // rail and band
  elev: '#222222', // tooltip, sheet, selected quadrant cell, empty logo disc
  rule: '#2a2a2a', // rules inside panels, logo disc
  edge: '#3a3a3a', // panel edges and axes
  grid: '#1c1c1c',
  ink: '#eeeeee',
  mute: '#b4b4b4',
  faint: '#808080',
  ring: '#6e6e6e', // mark rings
  up: '#50b584',
  down: '#dd7577',
  warn: '#e4ac59', // red signals only
  upBg: '#162c20',
  downBg: '#381e1e',
  warnBg: '#2e2414',
  focus: '#70b8ff',
} as const;

const kebab = (k: string) => k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

// Set on the .mm root: { '--mm-map': '#111111', '--mm-map-low': ..., '--mm-up-bg': ... }
export const tokenVars = Object.fromEntries(Object.entries(T).map(([k, v]) => [`--mm-${kebab(k)}`, v])) as React.CSSProperties;
