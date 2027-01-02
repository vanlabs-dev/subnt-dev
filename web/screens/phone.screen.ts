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
const picked = (page: Page) => page.locator('.pages label:has(:checked)')
const MIDDLE = { x: 200, y: 500 }

test('Watchlist on a phone', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('watchlist', '[{"netuid":64},{"netuid":3}]'))
  await open(page, '/', 'pass.json')
  await page.getByRole('link', { name: 'Watchlist' }).tap()
  await expect(page).toHaveURL('/?filter=watchlist&view=all')
  await expect(page.locator('.items li')).toHaveCount(2)
  await expect(page).toHaveScreenshot('phone-watchlist.png')
  await page.getByRole('link', { name: 'Front page' }).tap()
  await expect(page.locator('.pages')).toBeVisible()
})

test('search is one tap from the head, takes the focus, and Back returns to the same place', async ({ page }) => {
  await open(page, '/?quadrant=Weak', 'pass.json')
  await page.evaluate(() => scrollTo(0, 900))
  await page.getByRole('link', { name: 'Search', exact: true }).tap()
  const input = page.getByRole('searchbox')
  await expect(input).toBeFocused()
  await input.fill('ut')
  await expect(page).toHaveScreenshot('phone-search.png')
  await page.getByRole('link', { name: 'Chutes' }).tap()
  await expect(page).toHaveURL('/sn/64')
  await page.getByRole('link', { name: 'Back' }).tap()
  await expect(input).toHaveValue('ut')
  await page.getByRole('link', { name: 'Back' }).tap()
  await expect(picked(page)).toHaveText('Weak 75')
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(900)
})

test('the Network menu and the rules fit a phone', async ({ page }) => {
  const pass = JSON.parse(readFileSync('src/fixtures/pass.json', 'utf8'))
  await open(page, '/', 'pass.json')
  await page.getByRole('button', { name: 'Network' }).tap()
  await expect(page).toHaveScreenshot('phone-network.png')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Rules' }).tap()
  await expect(page.getByRole('group', { name: 'Rules' })).toHaveScreenshot('phone-rules.png')

  // Every doubt at once, in the narrowest window.
  for (const [i, name] of Object.keys(pass.network).entries()) pass.network[name].status = i % 2 ? 'stale' : 'unreviewed'
  Object.assign(pass.pass, { spec: 603, unreviewed: 72, time: '2026-12-23T11:59:24Z' })
  await page.setViewportSize({ width: 360, height: 640 })
  for (const path of ['/', '/?view=all']) {
    await open(page, path, 'pass.json', pass)
    for (const words of ['Late', 'Spec 603 72 unreviewed', '7 h ago']) await expect(page.getByText(words, { exact: true })).toBeInViewport({ ratio: 1 })
    const head = page.locator('.phone-head')
    expect(await head.evaluate((element) => [element.clientHeight, element.scrollHeight, element.scrollWidth])).toEqual([51, 51, 360])
    const edges = await head.locator('> *:not([popover]), .brand > *').evaluateAll((all) => all.map((one) => one.getBoundingClientRect().toJSON()))
    const icon = (await page.getByRole('link', { name: 'Search', exact: true }).boundingBox())!
    for (const edge of edges) expect(edge.right).toBeLessThanOrEqual(360)
    expect((await head.locator('.age span').boundingBox())!.x + (await head.locator('.age span').boundingBox())!.width).toBeLessThanOrEqual(icon.x)
    await page.getByRole('button', { name: /^Network .*stale/ }).tap()
    const menu = page.getByRole('group', { name: 'Network' })
    const box = (await menu.boundingBox())!
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(360)
    expect(box.y + box.height).toBeLessThanOrEqual(640)
    await menu.getByText(/^Cross-checked with TaoStats/).scrollIntoViewIfNeeded()
    await expect(menu.getByText(/^Cross-checked with TaoStats/)).toBeInViewport()
    await page.keyboard.press('Escape')
  }
})

test('Changed with every row, Network news and the starred line', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('watchlist', '[{"netuid":12},{"netuid":131},{"netuid":64}]'))
  await open(page, '/', 'pass.json')
  // The first 6 show with no scroll.
  await expect(page.locator('.rows li').nth(5)).toBeInViewport({ ratio: 1 })
  await page.getByRole('button', { name: '9 more' }).tap()
  await expect(page.locator('.rows li')).toHaveCount(15)
  await expect(page).toHaveScreenshot('phone-changed.png', { fullPage: true })

  // A swipe on the open menu is not one on the page.
  await page.getByRole('button', { name: 'Upgrade to spec 602' }).tap()
  const news = page.getByRole('group', { name: 'All Network news' })
  await expect(news.getByText('In the same pass as: Upgrade to spec 602').first()).toBeVisible()
  const { x, y, width, height } = (await news.boundingBox())!
  await swipe(page, { x: x + width - 20, y: y + height / 2 }, -180, 0)
  await expect(picked(page)).toHaveText('Changed 15')
  await expect(news).toHaveScreenshot('phone-news.png')
  await page.keyboard.press('Escape')

  await page.getByRole('link', { name: '2 of your 3 starred subnets changed' }).tap()
  await expect(page).toHaveURL('/?filter=watchlist&view=all')
  await expect(page.locator('.items li')).toHaveCount(3)
})

test('a quadrant on a phone', async ({ page }) => {
  await open(page, '/?quadrant=Turning+up', 'pass.json')
  await expect(page).toHaveScreenshot('phone-quadrant.png')
})

test('a swipe reaches every page, and stays at both ends', async ({ page }) => {
  await open(page, '/', 'pass.json')
  const pages = ['Changed 15', 'Turning up 30', 'Strong 11', 'Turning down 12', 'Weak 75']
  for (const name of [...pages.slice(1), 'Weak 75']) {
    await swipe(page, MIDDLE, -180, 0)
    await expect(picked(page)).toHaveText(name)
    await expect.poll(() => shift(page)).toBe(0)
  }
  for (const name of [...pages.toReversed().slice(1), 'Changed 15']) {
    await swipe(page, MIDDLE, 180, 0)
    await expect(picked(page)).toHaveText(name)
    await expect.poll(() => shift(page)).toBe(0)
  }
})

test('a tap on the switch reaches every page', async ({ page }) => {
  await open(page, '/', 'pass.json')
  for (const name of ['Strong 11', 'Weak 75', 'Turning down 12', 'Turning up 30', 'Changed 15']) {
    await page.locator('.pages label', { hasText: name.replace(/ \d+$/, '') }).tap()
    await expect(picked(page)).toHaveText(name)
  }
})

test('a swipe turns to the next quadrant and follows the finger', async ({ page }) => {
  await open(page, '/?quadrant=Turning+up', 'pass.json')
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

test('the first and last page give way a little, and stay', async ({ page }) => {
  for (const [path, dx, name] of [['/', 160, 'Changed 15'], ['/?quadrant=Weak', -160, 'Weak 75']] as const) {
    await open(page, path, 'pass.json')
    const lift = await swipe(page, MIDDLE, dx, 0, { lift: false })
    expect(await shift(page)).toBeCloseTo(dx / 4, 0)
    await lift()
    await expect.poll(() => shift(page)).toBe(0)
    await expect(picked(page)).toHaveText(name)
  }
})

test('a second finger, a turn back and a late flick', async ({ page }) => {
  await open(page, '/', 'pass.json')
  const client = await page.context().newCDPSession(page)
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', xs: number[]) =>
    client.send('Input.dispatchTouchEvent', { type, touchPoints: xs.map((x, id) => ({ x, y: 500 + 60 * id, id })) })
  const move = async (from: number, to: number, steps = 8) => {
    for (let i = 1; i <= steps; i++) {
      await touch('touchMove', [from + ((to - from) * i) / steps])
      await page.waitForTimeout(16)
    }
  }
  await touch('touchStart', [300])
  await move(300, 200)
  await touch('touchStart', [200, 100])
  await touch('touchEnd', [])
  await expect.poll(() => shift(page)).toBe(0)

  await open(page, '/?quadrant=Turning+up', 'pass.json')
  await touch('touchStart', [350])
  await move(350, 110)
  await move(110, 220)
  await touch('touchEnd', [])
  await expect.poll(() => shift(page)).toBe(0)
  await expect(picked(page)).toHaveText('Turning up 30')

  await touch('touchStart', [300])
  await page.waitForTimeout(700)
  await move(300, 215, 3)
  await touch('touchEnd', [])
  await expect(picked(page)).toHaveText('Strong 11')
  // The swipe is over, so a key opens a row.
  await page.locator('.rows a').first().press('Enter')
  await expect(page).toHaveURL(/\/sn\//)
})

test('an empty page can be swiped', async ({ page }) => {
  await open(page, '/', 'pass-older.json')
  await expect(page.getByText('This pass cannot be compared with the one from 24 hours ago.')).toBeVisible()
  for (const name of ['Turning up 0', 'Strong 0']) {
    await swipe(page, { x: 300, y: 700 }, -200, 0)
    await expect(picked(page)).toHaveText(name)
    await expect.poll(() => shift(page)).toBe(0)
  }
})

test('every page says that the pass is Late, and which figures are in doubt', async ({ page }) => {
  const pass = JSON.parse(readFileSync('src/fixtures/pass.json', 'utf8'))
  pass.pass.time = '2026-12-23T11:59:24Z'
  const { figures } = pass.subnets.find((subnet: { netuid: number }) => subnet.netuid === 64)
  figures.alpha_price.status = 'stale'
  figures.change_7d = { value: null, status: 'blank', reason: 'No reading.' }
  for (const path of ['/', '/?up=longsout', '/?view=all', '/?view=search', '/sn/64']) {
    await open(page, path, 'pass.json', pass)
    await expect(page.getByText('Late', { exact: true })).toHaveCSS('background-color', 'rgb(247, 247, 247)')
  }
  await expect(page.locator('.periods label')).toHaveText([/^7d – blank$/, /^90d .*% stale$/])
})

test('a subnet slides in with no wider page', async ({ page }) => {
  await open(page, '/', 'pass.json')
  await page.locator('.rows a').first().tap()
  await page.locator('.subnet').waitFor()
  for (let i = 0; i < 5; i++) {
    expect(await page.evaluate(() => [innerWidth, document.documentElement.scrollWidth])).toEqual([390, 390])
    await page.waitForTimeout(40)
  }
})

test('a mostly vertical drag only scrolls, and the switch stays in view', async ({ page }) => {
  await open(page, '/', 'pass.json')
  await page.getByRole('button', { name: '9 more' }).tap()
  await swipe(page, { x: 200, y: 700 }, -60, -400)
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(200)
  await expect(picked(page)).toHaveText('Changed 15')
  expect(await shift(page)).toBe(0)
  expect((await page.locator('.pages').boundingBox())!.y).toBeCloseTo(52, 0)

  // The next page starts from its top, right under the switch.
  await swipe(page, MIDDLE, -200, 0)
  await expect(picked(page)).toHaveText('Turning up 30')
  const pages = (await page.locator('.pages').boundingBox())!
  await expect.poll(async () => (await page.locator('.pane').boundingBox())!.y).toBeCloseTo(pages.y + pages.height + 1, 0)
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

test('a row far down Changed opens the top of its subnet, and Back returns to it', async ({ page }) => {
  await open(page, '/', 'pass.json')
  await page.getByRole('button', { name: '9 more' }).tap()
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight))
  const before = await page.evaluate(() => scrollY)
  expect(before).toBeGreaterThan(300)
  await page.getByRole('link', { name: 'Tidepool' }).tap()
  await expect(page).toHaveURL('/sn/143')
  await expect(page.locator('.subnet h2')).toBeInViewport({ ratio: 1 })
  expect(await page.evaluate(() => scrollY)).toBe(0)
  await page.getByRole('link', { name: 'Back' }).tap()
  await expect(page.locator('.rows li')).toHaveCount(15)
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(before)
})

test('a subnet has its name, price and chart in the first 300 px, and a bar after that', async ({ page }) => {
  await open(page, '/sn/64', 'pass.json')
  const chart = (await page.locator('.plot').first().boundingBox())!
  expect(chart.y + chart.height).toBeLessThanOrEqual(300)
  await expect(page.locator('.periods label')).toHaveText([/^7d −2\.4%\s*$/, /^90d [+−]\d+\.\d%\s*$/])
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
  await page.locator('.pickers label', { hasText: 'Drawdown' }).tap()
  await expect(first).toBeInViewport({ ratio: 1 })
  await page.evaluate(() => scrollTo(0, 3000))
  expect((await page.locator('.pickers').boundingBox())!.y).toBeCloseTo(52, 0)
  await page.evaluate(() => scrollTo(0, 0))
  await page.getByRole('link', { name: 'Front page' }).tap()
  await expect(page.locator('.pages')).toBeVisible()
})

test('text is 11 px or more, inputs are 16 px, and nothing runs off the side', async ({ page }) => {
  const pass = JSON.parse(readFileSync('src/fixtures/pass.json', 'utf8'))
  // A Late mark and long names need the most room.
  pass.pass.time = '2026-12-23T11:59:24Z'
  for (const subnet of pass.subnets) subnet.name = 'Extraordinarily long subnet name'
  for (const width of [360, 390]) {
    await page.setViewportSize({ width, height: 740 })
    for (const path of ['/', '/?quadrant=Weak', '/?quadrant=Strong&up=longsout', '/?view=all', '/?view=search&find=long', '/sn/64']) {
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

test('a phone on its side gets the map, and keeps the page', async ({ page }) => {
  await open(page, '/', 'pass.json')
  await expect(page.locator('.map')).toHaveCount(0)
  await page.setViewportSize({ width: 844, height: 390 })
  await expect(page.locator('.map')).toBeVisible()
  await expect(page.locator('.panel')).toBeVisible()
})
