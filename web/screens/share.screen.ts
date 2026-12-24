// The post view, on a phone and on wider screens.
import { expect, test, type Page } from '@playwright/test'
import { MAP, open } from './open.ts'

const post = (page: Page) => page.getByRole('dialog', { name: 'Post view' })
const share = (page: Page) => page.getByRole('button', { name: 'Share' }).click()

test('post view of the map', async ({ page, isMobile }) => {
  // The viewer's own Watchlist is not in it.
  await page.addInitScript(() => localStorage.setItem('watchlist', '[{"netuid":64}]'))
  await open(page, isMobile ? '/?quadrant=Weak' : '/', 'pass.json')
  await share(page)
  await expect(post(page).getByText('subnt.dev')).toBeInViewport({ ratio: 1 })
  await expect(post(page).locator('.watched')).toHaveCount(0)
  await expect(page).toHaveScreenshot('post-map.png', MAP)
})

test('post view of each quadrant', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'Only a phone shows one quadrant at a time.')
  for (const quadrant of ['Turning up', 'Strong', 'Turning down', 'Weak']) {
    await open(page, `/?quadrant=${quadrant}`, 'pass.json')
    await share(page)
    await expect(post(page).locator('h2')).toContainText(quadrant)
    const map = (await post(page).locator('.map').boundingBox())!
    const marks = post(page).locator(`.marks a[aria-label*=", ${quadrant},"]`)
    expect(await marks.count()).toBeGreaterThan(0)
    for (const box of await marks.locator('.disc').evaluateAll((all) => all.map((one) => one.getBoundingClientRect().toJSON()))) {
      expect(box.left).toBeGreaterThanOrEqual(map.x)
      expect(box.right).toBeLessThanOrEqual(map.x + map.width)
      expect(box.top).toBeGreaterThanOrEqual(map.y)
      expect(box.bottom).toBeLessThanOrEqual(map.y + map.height)
    }
  }
})

test('post view of a subnet', async ({ page }) => {
  await open(page, '/sn/64', 'pass.json')
  await page.getByRole('radio', { name: '90d' }).check({ force: true })
  await share(page)
  await expect(page).toHaveScreenshot('post-subnet.png')
})

test('closing it returns to the same place', async ({ page }) => {
  await page.setViewportSize({ width: page.viewportSize()!.width, height: 420 })
  await open(page, '/sn/64', 'pass.json')
  // A little, so that a phone's pinned head does not cover the button.
  await page.evaluate(() => scrollTo(0, 8))
  const before = await page.evaluate(() => [location.href, scrollY, history.length])
  for (const close of [() => page.keyboard.press('Escape'), () => page.mouse.click(100, 200)]) {
    await share(page)
    await expect(post(page)).toBeVisible()
    // Nothing in it can be pressed.
    await page.keyboard.press('Tab')
    expect(await page.evaluate(() => document.activeElement?.closest('.frame'))).toBeNull()
    await close()
    await expect(post(page)).toHaveCount(0)
    expect(await page.evaluate(() => [location.href, scrollY, history.length])).toEqual(before)
    await expect(page.getByRole('button', { name: 'Share' })).toBeFocused()
  }
})
