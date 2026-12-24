// The phone layout. Each test runs once, on the phone project.
import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { open } from './open.ts'

test.skip(({ isMobile }) => !isMobile, 'The phone layout needs a phone')

/** Drags a finger through points, 16 ms apart. `rest` waits before it lifts, so that it is no flick. */
async function swipe(page: Page, from: { x: number; y: number }, dx: number, dy: number, { lift = true, rest = 0 } = {}) {
  const client = await page.context().newCDPSession(page)
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', touchPoints: { x: number; y: number }[]) =>
    client.send('Input.dispatchTouchEvent', { type, touchPoints })
  await touch('touchStart', [from])
  for (let i = 1; i <= 8; i++) {
    await touch('touchMove', [{ x: from.x + (dx * i) / 8, y: from.y + (dy * i) / 8 }])
    await page.waitForTimeout(16)
  }
  await page.waitForTimeout(rest)
  if (lift) await touch('touchEnd', [])
  return () => touch('touchEnd', [])
}
const shift = (page: Page) => page.locator('.pane').evaluate((pane) => new DOMMatrix(getComputedStyle(pane).transform).e)
const picked = (page: Page) => page.locator('.quadrants label:has(:checked)')
const MIDDLE = { x: 200, y: 500 }

test('Watchlist on a phone', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('watchlist', '[{"netuid":64},{"netuid":3}]'))
  await open(page, '/', 'pass.json')
  await page.getByRole('link', { name: 'Watchlist' }).tap()
  await expect(page.locator('.items li')).toHaveCount(2)
  await expect(page).toHaveScreenshot('phone-watchlist.png')
  await page.getByRole('link', { name: 'Back' }).tap()
  await expect(page.locator('.quadrants')).toBeVisible()
})

test('search is one tap from the head, and takes the focus', async ({ page }) => {
  await open(page, '/', 'pass.json')
  await page.getByRole('link', { name: 'Search' }).tap()
  const input = page.getByRole('searchbox')
  await expect(input).toBeFocused()
  await input.fill('chutes')
  await page.getByRole('link', { name: 'Chutes' }).tap()
  await expect(page).toHaveURL('/sn/64')
})

test('a swipe turns to the next quadrant and follows the finger', async ({ page }) => {
  await open(page, '/', 'pass.json')
  await expect(picked(page)).toHaveText('Turning up 30')
  const lift = await swipe(page, MIDDLE, -80, 0, { lift: false })
  expect(await shift(page)).toBeCloseTo(-80, 0)
  await page.waitForTimeout(300)
  await lift()
  // Too short and too slow to turn.
  await expect.poll(() => shift(page)).toBe(0)
  await expect(picked(page)).toHaveText('Turning up 30')

  await swipe(page, MIDDLE, -180, 20)
  await expect(picked(page)).toHaveText('Strong 11')
  await expect.poll(() => shift(page)).toBe(0)
  await expect(page).toHaveURL('/?quadrant=Strong')
  await swipe(page, MIDDLE, 180, 0)
  await expect(picked(page)).toHaveText('Turning up 30')
})

test('the first and last quadrant give way a little, and stay', async ({ page }) => {
  for (const [path, dx, name] of [['/', 160, 'Turning up 30'], ['/?quadrant=Weak', -160, 'Weak 75']] as const) {
    await open(page, path, 'pass.json')
    const lift = await swipe(page, MIDDLE, dx, 0, { lift: false })
    expect(await shift(page)).toBeCloseTo(dx / 4, 0)
    await lift()
    await expect.poll(() => shift(page)).toBe(0)
    await expect(picked(page)).toHaveText(name)
  }
})

test('a mostly vertical drag only scrolls, and the switch stays in view', async ({ page }) => {
  await open(page, '/', 'pass.json')
  await swipe(page, { x: 200, y: 700 }, -60, -400)
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(200)
  await expect(picked(page)).toHaveText('Turning up 30')
  expect(await shift(page)).toBe(0)
  expect((await page.locator('.quadrants').boundingBox())!.y).toBeCloseTo(52, 0)

  // The next quadrant starts from its first row, right under the switch.
  await swipe(page, MIDDLE, -200, 0)
  await expect(picked(page)).toHaveText('Strong 11')
  const quadrants = (await page.locator('.quadrants').boundingBox())!
  await expect.poll(async () => (await page.locator('.rows li').first().boundingBox())!.y).toBeCloseTo(quadrants.y + quadrants.height + 1, 0)
})

test('a row opens its subnet, and Back returns to the same place', async ({ page }) => {
  await open(page, '/?quadrant=Weak', 'pass.json')
  const row = page.locator('.rows a').nth(20)
  await row.scrollIntoViewIfNeeded()
  const before = await page.evaluate(() => scrollY)
  expect(before).toBeGreaterThan(500)
  await row.tap()
  await expect(page).toHaveURL(/\/sn\/\d+$/)
  expect(await page.evaluate(() => scrollY)).toBe(0)
  await page.getByRole('link', { name: 'Back' }).tap()
  await expect(picked(page)).toHaveText('Weak 75')
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(before)
})

test('a subnet has its name, price and chart in the first 300 px, and a bar after that', async ({ page }) => {
  await open(page, '/sn/64', 'pass.json')
  const chart = (await page.locator('.plot').first().boundingBox())!
  expect(chart.y + chart.height).toBeLessThanOrEqual(300)
  await expect(page.locator('.periods label')).toHaveText([/^7d −2\.4%$/, /^90d [+−]\d+\.\d%$/])
  await expect(page.locator('.compact')).toHaveCount(0)
  await page.setViewportSize({ width: 390, height: 500 })
  await page.evaluate(() => scrollTo(0, 400))
  await expect(page.locator('.compact')).toHaveText('Chutes 0.05515 −2.4%')
  await expect(page.locator('.compact')).toBeInViewport({ ratio: 1 })
  await page.evaluate(() => scrollTo(0, 0))
  await expect(page.locator('.compact')).toHaveCount(0)
})

test('All subnets sorts by the picked figure, with its pickers in view', async ({ page }) => {
  await open(page, '/?view=all', 'pass.json')
  const first = page.locator('.items li').first()
  await expect(first).toContainText('179,119')
  await page.locator('.pickers label', { hasText: '30d' }).tap()
  const values = async () =>
    (await page.locator('.items .fact').allTextContents()).map((text) => Number(text.replace('−', '-').replace(/[+%]/g, '')))
  const largest = (await values()).filter((value) => !Number.isNaN(value))
  expect(largest).toEqual(largest.toSorted((a, b) => b - a))
  await page.getByRole('button', { name: 'Largest first' }).tap()
  const smallest = (await values()).filter((value) => !Number.isNaN(value))
  expect(smallest).toEqual(largest.toReversed())
  await page.evaluate(() => scrollTo(0, 3000))
  expect((await page.locator('.pickers').boundingBox())!.y).toBeCloseTo(52, 0)
  await page.evaluate(() => scrollTo(0, 0))
  await page.getByRole('link', { name: 'Quadrants' }).tap()
  await expect(page.locator('.quadrants')).toBeVisible()
})

test('text is 11 px or more, inputs are 16 px, and nothing runs off the side', async ({ page }) => {
  const pass = JSON.parse(readFileSync('src/fixtures/pass.json', 'utf8'))
  // A Late mark and long names need the most room.
  pass.pass.time = '2026-12-23T11:59:24Z'
  for (const subnet of pass.subnets) subnet.name = 'Extraordinarily long subnet name'
  for (const width of [360, 390]) {
    await page.setViewportSize({ width, height: 740 })
    for (const path of ['/', '/?view=all', '/?view=lists&find=long', '/sn/64']) {
      await open(page, path, 'pass.json', pass)
      const small = await page.evaluate(() =>
        [...document.querySelectorAll('body *')]
          .filter((element) => [...element.childNodes].some((node) => node.nodeType === 3 && node.textContent!.trim()))
          .filter((element) => parseFloat(getComputedStyle(element).fontSize) < 11)
          .map((element) => element.outerHTML),
      )
      expect(small, path).toEqual([])
      const inputs = await page.locator('input[type=search]').evaluateAll((all) => all.map((input) => getComputedStyle(input).fontSize))
      expect(inputs.every((size) => size === '16px')).toBe(true)
      expect(await page.evaluate(() => document.documentElement.scrollWidth), `${path} at ${width}`).toBe(width)
    }
  }
})

test('a phone on its side gets the sheet layout, and keeps the page', async ({ page }) => {
  await open(page, '/', 'pass.json')
  await expect(page.locator('.map')).toHaveCount(0)
  await page.setViewportSize({ width: 844, height: 390 })
  await expect(page.locator('.map')).toBeVisible()
  await expect(page.locator('.rail')).toBeVisible()
})
