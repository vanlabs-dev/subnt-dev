import { expect, test } from 'vitest'
import { tokens } from './tokens.ts'

/** The contrast of two colours, by WCAG 2. */
function contrast(a: string, b: string) {
  const light = (hex: string) => {
    const [r, g, blue] = [1, 3, 5].map((at) => {
      const part = parseInt(hex.slice(at, at + 2), 16) / 255
      return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * r + 0.7152 * g + 0.0722 * blue
  }
  const [low, high] = [light(a), light(b)].sort((x, y) => x - y)
  return (high + 0.05) / (low + 0.05)
}

const SURFACES = ['page', 'control', 'raised'] as const
const QUADRANTS = ['strong', 'weak', 'turning-up', 'turning-down'] as const

// 4.5 is what WCAG AA asks of small text.
test.each([...SURFACES, ...QUADRANTS])('text, up, down and amber are readable on %s', (ground) => {
  for (const ink of ['ink', 'mute', 'up', 'down', 'warn'] as const)
    expect(contrast(tokens[ink], tokens[ground]), ink).toBeGreaterThanOrEqual(4.5)
})

test.each(SURFACES)('the faintest text is readable on %s', (surface) => {
  expect(contrast(tokens.faint, tokens[surface])).toBeGreaterThanOrEqual(4.5)
})
