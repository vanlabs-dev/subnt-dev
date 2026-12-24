import type { Page } from '@playwright/test'

/** Opens a page on a committed pass JSON, with the clock 12 minutes after that pass. */
export async function open(page: Page, path: string, fixture: string) {
  await page.clock.setFixedTime('2026-12-23T19:11:24Z')
  await page.route('**/pass.json', (route) => route.fulfill({ path: `src/fixtures/${fixture}` }))
  await page.goto(path)
  await page.getByRole('banner').waitFor()
}
