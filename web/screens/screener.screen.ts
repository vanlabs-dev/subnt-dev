// A committed pass JSON goes in, the page must look like its approved screenshot.
import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { open } from './open.ts'

test('Screener', async ({ page }) => {
  await open(page, '/', 'pass.json')
  await expect(page).toHaveScreenshot('screener.png')
})

test('Screener on an older pass JSON', async ({ page }) => {
  await open(page, '/', 'pass-older.json')
  await expect(page).toHaveScreenshot('screener-older.png')
})

test('All subnets', async ({ page }) => {
  await open(page, '/?view=all', 'pass.json')
  await expect(page).toHaveScreenshot('all-subnets.png')
})

test('Subnet view', async ({ page }) => {
  await open(page, '/sn/64', 'pass.json')
  await page.reload()
  await expect(page.getByRole('heading', { name: 'SN64 Chutes' })).toBeVisible()
  await expect(page).toHaveScreenshot('subnet.png', { fullPage: true })
})

test('a status mark gives its reason on hover and on tap', async ({ page }) => {
  await open(page, '/sn/129', 'pass.json')
  const mark = page.getByRole('button', { name: /^Blank: / }).first()
  await mark.hover()
  await expect(mark.locator('.note')).toBeInViewport({ ratio: 1 })
  await page.mouse.move(0, 0)
  await expect(mark.locator('.note')).toBeHidden()
  await mark.click()
  await page.mouse.move(0, 0)
  await expect(mark.locator('.note')).toBeVisible()
})

test('no note runs off the side of the page', async ({ page }) => {
  const pass = JSON.parse(readFileSync('src/fixtures/pass.json', 'utf8'))
  for (const figure of Object.values(pass.subnets.find((s: { netuid: number }) => s.netuid === 64).figures)) {
    Object.assign(figure as object, { status: 'stale', reason: 'The last pass is over an hour old.' })
  }
  await open(page, '/sn/64', 'pass.json', pass)
  const marks = page.getByRole('button', { name: /^Stale: / })
  await expect(marks).toHaveCount(8)
  const width = page.viewportSize()!.width
  for (const mark of await marks.all()) {
    await mark.hover()
    const note = (await mark.locator('.note').boundingBox())!
    expect(note.x).toBeGreaterThanOrEqual(0)
    expect(note.x + note.width).toBeLessThanOrEqual(width)
  }
})

test('a pointer on a chart reads the price at that time', async ({ page }) => {
  await open(page, '/sn/64', 'pass.json')
  const plot = (await page.locator('.plot').first().boundingBox())!
  await page.mouse.move(plot.x + plot.width / 2, plot.y + 50)
  await expect(page.locator('.lead .then')).toHaveText('2026-12-20 00:00 UTC')
  await expect(page.locator('.dot')).toHaveCount(2)
})

test('the band fits on desktop and scrolls sideways on the sheet layout', async ({ page }) => {
  await open(page, '/', 'pass.json')
  // The Late mark makes the band wider.
  await page.clock.setFixedTime('2026-12-24T12:00:00Z')
  await page.reload()
  await page.getByText('Late', { exact: true }).waitFor()
  const band = page.getByRole('banner')
  const hidden = () => band.evaluate((element) => element.scrollWidth - element.clientWidth)
  for (const width of [1025, 1280, 1600]) {
    await page.setViewportSize({ width, height: 800 })
    expect(await hidden(), `${width} px`).toBe(0)
  }
  await page.setViewportSize({ width: 390, height: 800 })
  expect(await hidden()).toBeGreaterThan(0)
  expect(await page.evaluate(() => document.body.scrollWidth)).toBe(390)
})
