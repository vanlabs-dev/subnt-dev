// The rail and the sheet, which need a real layout and a real pointer.
import { expect, test, type Page } from '@playwright/test'
import { open } from './open.ts'

const box = async (page: Page, selector: string) => (await page.locator(selector).boundingBox())!
const disc = (page: Page) => page.getByRole('link', { name: /^Teutonic, / }).locator('.disc').boundingBox()

/** Opens the Screener with subnets on the Watchlist. */
async function openWatching(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('watchlist', JSON.stringify([64, 3, 12, 129].map((netuid) => ({ netuid }))))
  })
  await open(page, '/', 'pass.json')
}

test('Screener with a Watchlist', async ({ page }) => {
  await openWatching(page)
  await expect(page).toHaveScreenshot('watchlist.png')
})

test('the rail is on the right above 1024 px and a bottom sheet up to it', async ({ page }) => {
  await open(page, '/', 'pass.json')
  await page.setViewportSize({ width: 1025, height: 800 })
  const [map, rail] = [await box(page, '.map'), await box(page, '.rail')]
  expect([rail.x, rail.y + rail.height]).toEqual([map.x + map.width, 800])
  await page.setViewportSize({ width: 1024, height: 800 })
  await expect.poll(async () => (await box(page, '.rail')).width).toBe(1024)
  const sheet = await box(page, '.rail')
  expect(sheet.y + sheet.height).toBe(800)
  expect((await box(page, '.map')).width).toBe(1024)
})

test('the sheet opens to three heights by drag and by key', async ({ page }) => {
  await page.setViewportSize({ width: 600, height: 900 })
  await openWatching(page)
  const handle = page.getByRole('button', { name: /^Lists are/ })
  const drag = async (dy: number) => {
    const { x, y, width, height } = (await handle.boundingBox())!
    await page.mouse.move(x + width / 2, y + height / 2)
    await page.mouse.down()
    await page.mouse.move(x + width / 2, y + height / 2 + dy, { steps: 5 })
    // Rest, so that this is no flick.
    await page.waitForTimeout(150)
    await page.mouse.up()
  }
  await expect(handle).toHaveAccessibleName(/half open/)
  await drag(-250)
  await expect(handle).toHaveAccessibleName(/full open/)
  await page.waitForTimeout(300)
  await drag(600)
  await expect(handle).toHaveAccessibleName(/lowered/)
  // Search and the tabs stay in reach.
  await expect(page.getByRole('searchbox')).toBeInViewport({ ratio: 1 })
  await expect(page.locator('.rail .choice')).toBeInViewport({ ratio: 1 })
  await handle.press('Enter')
  await expect(handle).toHaveAccessibleName(/half open/)
})

test('an item flies the map to its subnet, and back when the mouse leaves', async ({ page }) => {
  await openWatching(page)
  const before = (await disc(page))!
  const map = await box(page, '.map')
  await page.locator('.rail li', { hasText: 'Teutonic' }).hover()
  await expect(page.locator('.tip')).toContainText('SN3 Teutonic')
  // The view stops where the cloud ends, so an outer mark need not reach the middle.
  const middle = async () => {
    const at = (await disc(page))!
    return Math.hypot(at.x + at.width / 2 - map.x - map.width / 2, at.y + at.height / 2 - map.y - map.height / 2)
  }
  await expect.poll(middle).toBeLessThan(2)
  await page.mouse.move(map.x + 5, map.y + 5)
  await expect.poll(() => disc(page)).toEqual(before)
})

test('the viewer can take over a flight', async ({ page }) => {
  await openWatching(page)
  const before = (await disc(page))!
  const map = await box(page, '.map')
  await page.locator('.rail li', { hasText: 'Teutonic' }).hover()
  await expect.poll(() => disc(page)).not.toEqual(before)
  await page.mouse.move(map.x + map.width / 2, map.y + map.height / 2)
  await page.mouse.wheel(0, -300)
  await page.waitForTimeout(100)
  const taken = (await disc(page))!
  await page.waitForTimeout(900)
  expect(await disc(page)).toEqual(taken)
  expect(taken).not.toEqual(before)
})

test('the star in the name of a mark can be reached and pressed', async ({ page }) => {
  await open(page, '/', 'pass.json')
  await page.getByRole('link', { name: /^Teutonic, / }).hover()
  await page.locator('.tip .star').hover()
  await page.waitForTimeout(400)
  await page.locator('.tip .star').click()
  await expect(page.locator('.rail li')).toContainText('Teutonic')
})
