// The post view, on a phone and on wider screens.
import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { open } from './open.ts'

const post = (page: Page) => page.getByRole('dialog', { name: 'Post view' })
const share = (page: Page) => page.getByRole('button', { name: 'Share' }).click()

test('post view of the map', async ({ page, isMobile }) => {
  // The viewer's own Watchlist is not in it.
  await page.addInitScript(() => localStorage.setItem('watchlist', '[{"netuid":64}]'))
  await open(page, isMobile ? '/?quadrant=Weak' : '/', 'pass.json')
  await share(page)
  await expect(post(page).getByText('subnt.dev')).toBeInViewport({ ratio: 1 })
  await expect(post(page).locator('.watched')).toHaveCount(0)
  // As MAP in open.ts. Here more rings cross two tiles: up to 75 pixels in 75 runs.
  await expect(page).toHaveScreenshot('post-map.png', { maxDiffPixels: 100 })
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
    // It has no mark of another quadrant, and its across axis has a scale.
    expect(await post(page).locator('.marks a').count()).toBe(await marks.count())
    expect(await post(page).locator('.ticks text[text-anchor=middle]').count()).toBeGreaterThan(0)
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

test('post view of an empty quadrant', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'Only a phone shows one quadrant at a time.')
  await open(page, '/?quadrant=Strong', 'pass-older.json')
  await share(page)
  await expect(post(page).getByText('No subnet is here in this pass.')).toBeVisible()
  await expect(post(page).locator('.marks a')).toHaveCount(0)
})

test('post view of a subnet says Late, stale and blank in words', async ({ page }) => {
  const pass = JSON.parse(readFileSync('src/fixtures/pass.json', 'utf8'))
  pass.pass.time = '2026-12-23T11:59:24Z'
  const { figures } = pass.subnets.find((subnet: { netuid: number }) => subnet.netuid === 64)
  figures.alpha_price.status = 'stale'
  figures.change_7d = { value: null, status: 'blank', reason: 'No reading.' }
  await open(page, '/sn/64', 'pass.json', pass)
  await share(page)
  for (const word of ['Late', 'stale', 'blank']) await expect(post(page).getByText(word, { exact: true })).toBeVisible()
})

test('the post view fits a phone on its side', async ({ page }, { project }) => {
  test.skip(project.name !== '390', 'Runs once.')
  await page.setViewportSize({ width: 667, height: 375 })
  for (const path of ['/', '/sn/64']) {
    await open(page, path, 'pass.json')
    await share(page)
    for (const part of [post(page).locator('h2'), post(page).getByText('subnt.dev')]) await expect(part).toBeInViewport({ ratio: 1 })
  }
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
    expect(await post(page).locator('.frame > :not([inert])').locator('a, button, input').count()).toBe(0)
    await close()
    await expect(post(page)).toHaveCount(0)
    expect(await page.evaluate(() => [location.href, scrollY, history.length])).toEqual(before)
    await expect(page.getByRole('button', { name: 'Share' })).toBeFocused()
  }
})
