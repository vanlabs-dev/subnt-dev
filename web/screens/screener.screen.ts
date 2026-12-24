// A committed pass JSON goes in, the page must look like its approved screenshot.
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
