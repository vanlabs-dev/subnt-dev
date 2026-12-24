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

test('the header and the names stay in view, with no sideways scroll from 820 px', async ({ page }) => {
  await open(page, '/?view=all', 'pass.json')
  const table = page.locator('.table')
  for (const width of [820, 1199, 1200]) {
    await page.setViewportSize({ width, height: 800 })
    expect(await table.evaluate((box) => box.scrollWidth - box.clientWidth), `${width} px`).toBe(0)
  }
  await page.setViewportSize({ width: 390, height: 800 })
  const boxes = () => Promise.all(['.group', 'thead .number', 'thead .name'].map((part) => page.locator(part).first().boundingBox()))
  const [group, number, name] = await boxes()
  await table.evaluate((box) => box.scrollTo(100, 2000))
  const [groupAfter, numberAfter, nameAfter] = await boxes()
  expect([groupAfter!.y, numberAfter!.y, nameAfter!.y, nameAfter!.x]).toEqual([group!.y, number!.y, name!.y, name!.x])
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(800)
})

test('the table fits at 820 px with every figure marked and a wide scrollbar', async ({ page }) => {
  const pass = JSON.parse(readFileSync('src/fixtures/pass.json', 'utf8'))
  for (const { figures } of pass.subnets) for (const name in figures) figures[name].status = 'stale'
  await open(page, '/?view=all', 'pass.json', pass)
  // Headless Chromium hides scrollbars, so the window gives up their 15 px.
  await page.setViewportSize({ width: 820 - 15, height: 800 })
  expect(await page.locator('.table').evaluate((box) => box.scrollWidth - box.clientWidth)).toBe(0)
})

test('Back returns to the same row, and a focused name is never under the header', async ({ page }) => {
  await open(page, '/?view=all', 'pass.json')
  const table = page.locator('.table')
  const top = () => table.evaluate((box) => box.scrollTop)
  const name = page.locator('tbody a').nth(60)
  await name.scrollIntoViewIfNeeded()
  const left = await top()
  expect(left).toBeGreaterThan(1000)
  await name.click()
  await page.getByRole('link', { name: 'Back' }).click()
  expect(await top()).toBe(left)
  await name.click()
  await page.goBack()
  expect(await top()).toBe(left)

  await name.focus()
  for (let i = 0; i < 30; i++) {
    await page.keyboard.press('Shift+Tab')
    const covered = await page.evaluate(() => {
      const { left: x, top: y } = document.activeElement!.getBoundingClientRect()
      return !document.activeElement!.contains(document.elementFromPoint(x + 2, y + 2))
    })
    expect(covered).toBe(false)
  }
})

test('a note in the first row of the table is not cut off', async ({ page }) => {
  const pass = JSON.parse(readFileSync('src/fixtures/pass.json', 'utf8'))
  const reason = 'This subnet was not registered 30 days ago, so this figure cannot be read.'
  const first = pass.subnets.find((s: { netuid: number }) => s.netuid === 64)
  Object.assign(first.figures.alpha_price, { status: 'stale', reason })
  await open(page, '/?view=all', 'pass.json', pass)
  await page.getByRole('button', { name: `Stale: ${reason}` }).hover()
  // Every corner of the note is on top of what is under it.
  const covered = await page.locator('.note:visible').evaluate((note) => {
    const { left, right, top, bottom } = note.getBoundingClientRect()
    const corners = [left + 2, right - 2].flatMap((x) => [top + 2, bottom - 2].map((y) => [x, y]))
    return corners.filter(([x, y]) => !note.contains(document.elementFromPoint(x, y))).length
  })
  expect(covered).toBe(0)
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
