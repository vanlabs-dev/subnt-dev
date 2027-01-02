// The All subnets table and the Network figures, as a mouse gets them at any width.
import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { open } from './open.ts'

test.use({ isMobile: false, hasTouch: false })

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

test('the band fits on desktop and scrolls sideways on the sheet layout', async ({ page }) => {
  const pass = JSON.parse(readFileSync('src/fixtures/pass.json', 'utf8'))
  // Marks make the band wider, and so do an unreviewed spec and two different terms.
  for (const name in pass.network) pass.network[name].status = 'unreviewed'
  Object.assign(pass.pass, { spec: 603, unreviewed: 72 })
  pass.network.short_term.value = 7
  await open(page, '/', 'pass.json', pass)
  await page.clock.setFixedTime('2026-12-24T12:00:00Z')
  await page.reload()
  await page.getByText('Late', { exact: true }).waitFor()
  const band = page.getByRole('banner')
  const hidden = () => band.evaluate((element) => element.scrollWidth - element.clientWidth)
  for (const width of [1025, 1280, 1440, 1600]) {
    await page.setViewportSize({ width, height: 800 })
    expect(await hidden(), `${width} px`).toBe(0)
  }
  await page.setViewportSize({ width: 390, height: 800 })
  expect(await hidden()).toBeGreaterThan(0)
  expect(await page.evaluate(() => document.body.scrollWidth)).toBe(390)
})

test('a picked filter starts at its first row', async ({ page }) => {
  await open(page, '/?view=all', 'pass.json')
  const table = page.locator('.table')
  await table.evaluate((box) => box.scrollTo(0, 2000))
  await page.locator('label', { hasText: 'Red signals' }).click()
  expect(await table.evaluate((box) => box.scrollTop)).toBe(0)
})
