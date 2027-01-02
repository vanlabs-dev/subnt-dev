// scripts/check-design.sh, on one small file at a time.
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'

/** What the check says about a source folder that holds one file. */
function check(name: string, text: string) {
  const dir = mkdtempSync(join(tmpdir(), 'design-'))
  writeFileSync(join(dir, name), text)
  const { status, stdout } = spawnSync('scripts/check-design.sh', [dir], { encoding: 'utf8' })
  rmSync(dir, { recursive: true })
  return { status, says: stdout }
}

test.each([
  ['6px corners', 'a.css', '.panel {\n  border-radius: 6px;\n}'],
  ['6px corners on one side', 'a.css', '.sheet {\n  border-radius: 6px 6px 0 0;\n}'],
  ['square corners', 'a.css', '.post-image {\n  border-radius: 0;\n}'],
  ['a round data mark', 'a.css', '.logo {\n  border-radius: 50%;\n}'],
  ['the shadow of the panel', 'a.css', '.panel {\n  box-shadow: var(--cast);\n}'],
  ['the shadow of a menu', 'a.css', '.menu {\n  box-shadow: var(--cast);\n}'],
  ['the shadow of the breadth card', 'a.css', '.breadth {\n  box-shadow: var(--cast);\n}'],
  ['the shadow of a logo on the map', 'a.css', '.map .face {\n  filter: drop-shadow(var(--logo-cast));\n}'],
  ['a colour in the tokens', 'tokens.ts', "export const tokens = { page: '#262626', cast: '0 2px 5px rgb(0 0 0 / 0.22)' }"],
  ['the black and red of the favicon', 'favicon.svg', '<svg><path fill="#000000"/><path fill="#e5342b"/></svg>'],
])('the design check passes %s', (_, name, text) => {
  expect(check(name, text)).toMatchObject({ status: 0 })
})

test.each([
  ['a 4px corner', 'a.css', '.a {\n  border-radius: 4px;\n}', 'Wrong corner'],
  ['a 2px corner', 'a.css', '.a {\n  border-radius: 2px;\n}', 'Wrong corner'],
  ['one wrong corner of four', 'a.css', '.a {\n  border-radius: 6px 8px 0 0;\n}', 'Wrong corner'],
  ['a wrong corner in JSX', 'a.tsx', '<i style={{ borderRadius: 8 }} />', 'Wrong corner'],
  ['a raw hex colour', 'a.css', '.a {\n  color: #f7f7f7;\n}', 'Raw colour'],
  ['the red of the favicon in a style', 'a.css', '.a {\n  color: #e5342b;\n}', 'Raw colour'],
  ['the red of the favicon in the tokens', 'tokens.ts', "export const tokens = { down: '#E5342B' }", 'favicon'],
  ['the red of the favicon in another image', 'a.svg', '<svg><path fill="#e5342b"/></svg>', 'Raw colour'],
  ['the red of the favicon in the page', 'index.html', '<meta name="theme-color" content="#e5342b" />', 'Raw colour'],
  ['another colour in the favicon', 'favicon.svg', '<svg><path fill="#ff0000"/></svg>', 'favicon'],
  ['a colour name in the favicon', 'favicon.svg', '<svg><path fill="red"/></svg>', 'favicon'],
  ['a colour function', 'a.css', '.a {\n  color: rgb(1 2 3);\n}', 'Raw colour'],
  ['a colour name', 'a.tsx', '<i style={{ color: "red" }} />', 'Raw colour'],
  ['a glow', 'a.css', '.panel {\n  box-shadow: 0 0 12px var(--up);\n}', 'Shadow'],
  ['a glow behind a token name', 'a.css', '.panel {\n  --cast: 0 0 12px var(--up);\n}', 'Shadow'],
  ['a glow in the tokens', 'tokens.ts', "export const tokens = { cast: '0 0 12px rgb(0 0 0 / 0.5)' }", 'Glow'],
  ['a second glow in a token', 'tokens.ts', "export const tokens = { cast: '0 2px 5px rgb(0 0 0 / 0.2), 0 0 9px rgb(0 0 0 / 0.5)' }", 'Glow'],
  ['a gradient', 'a.css', '.a {\n  background: linear-gradient(var(--page), var(--raised));\n}', 'Glow'],
  ['a blur', 'a.css', '.panel {\n  backdrop-filter: blur(4px);\n}', 'Glow'],
  ['a text shadow', 'a.css', '.panel {\n  text-shadow: var(--cast);\n}', 'Glow'],
  ['a shadow off the map', 'a.css', '.band {\n  box-shadow: var(--cast);\n}', 'Shadow'],
  ['a shadow off the map in one line', 'a.css', '.band { box-shadow: var(--cast); }', 'Shadow'],
  ['a shadow that the panel shares', 'a.css', '.panel,\n.band {\n  box-shadow: var(--cast);\n}', 'Shadow'],
  ['a shadow on a part of the panel', 'a.css', '.panel .choice {\n  box-shadow: var(--cast);\n}', 'Shadow'],
  ['a logo shadow off the map', 'a.css', '.items .face {\n  filter: drop-shadow(var(--logo-cast));\n}', 'Shadow'],
  ['a shadow in JSX', 'a.tsx', '<i style={{ boxShadow: "var(--cast)" }} />', 'Shadow'],
  ['a surface in the up colour', 'a.css', '.a {\n  background: var(--up);\n}', 'Surface'],
  ['a surface in the down colour', 'a.tsx', '<i style={{ backgroundColor: "var(--down)" }} />', 'Surface'],
])('the design check fails on %s', (_, name, text, rule) => {
  const { status, says } = check(name, text)
  expect(status).toBe(1)
  expect(says).toContain(rule)
  // One rule is broken, so one is named.
  expect(says.match(/DESIGN\.md/g)).toHaveLength(1)
})
