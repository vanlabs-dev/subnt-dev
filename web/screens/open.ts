import type { Page } from '@playwright/test'

/** For a screenshot with the map. Chrome draws the page in tiles, and smooths a ring that crosses two of them a
 * little differently from run to run. That is under 50 pixels. */
export const MAP = { maxDiffPixels: 60 }

/** Opens a page on a committed pass JSON, or on `json`, with the clock 12 minutes after that pass. */
export async function open(page: Page, path: string, fixture: string, json?: unknown) {
  await page.clock.setFixedTime('2026-12-23T19:11:24Z')
  await page.route('**/pass.json', (route) => route.fulfill(json ? { json } : { path: `src/fixtures/${fixture}` }))
  await page.route(/\/logos\/.*\.png$/, (route) => route.fulfill({ path: `src/fixtures/logos/${route.request().url().split('/').pop()}` }))
  await page.goto(path)
  await page.getByRole('main').waitFor()
  // The logos are in.
  await page.waitForLoadState('networkidle')
}
