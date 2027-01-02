// The panel, its menus and the scale of the page, which need a real layout and a real pointer.
import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { MAP, open } from './open.ts'

// A mouse, also at 390 px: a phone has no map.
test.use({ isMobile: false, hasTouch: false })

const box = async (page: Page, selector: string) => (await page.locator(selector).boundingBox())!
const disc = (page: Page) => page.getByRole('link', { name: /^Teutonic, / }).locator('.disc').boundingBox()

/** Opens the Screener with subnets on the Watchlist. The search finds two of them, among others. */
async function openWatching(page: Page, path = '/?find=ut') {
  await page.addInitScript(() => {
    localStorage.setItem('watchlist', JSON.stringify([64, 3, 12, 129].map((netuid) => ({ netuid }))))
  })
  await open(page, path, 'pass.json')
}

test('Screener with a Watchlist', async ({ page }) => {
  await openWatching(page, '/')
  await expect(page).toHaveScreenshot('watchlist.png', MAP)
})

test('the panel floats over the left of the map, and is below it up to 1024 px', async ({ page }) => {
  await open(page, '/', 'pass.json')
  await page.setViewportSize({ width: 1025, height: 800 })
  // The ground of the map is on every side of the panel, and nothing placed on the map is under it.
  const panel = await box(page, '.panel')
  const groundAt = (x: number, y: number) =>
    page.evaluate(([left, top]) => document.elementFromPoint(left, top)?.closest('.grounds') !== null, [x, y])
  expect(await groundAt(panel.x / 2, 300)).toBe(true)
  expect(await groundAt(panel.x + 100, panel.y / 2)).toBe(true)
  expect((await box(page, '.map')).x).toBeGreaterThan(panel.x + panel.width)
  expect(panel.y + panel.height).toBeLessThan(800)
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(800)

  for (const [width, height] of [[1024, 800], [820, 1180], [844, 390]]) {
    await page.setViewportSize({ width, height })
    // The breadth card has the rest.
    await expect.poll(async () => (await box(page, '.map')).width).toBe(width - 92)
    const [map, below] = [await box(page, '.map'), await box(page, '.panel')]
    expect(below.y).toBeGreaterThanOrEqual(map.y + map.height)
    // Some of the panel is in view under the map, and the page scrolls to its end.
    expect(below.y).toBeLessThan(height)
    expect(below.x + below.width).toBeLessThan(width)
    const list = page.locator('.panel .panel-body')
    expect(await list.evaluate((element) => element.scrollHeight - element.clientHeight)).toBe(0)
    expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeGreaterThanOrEqual(Math.floor(below.y + below.height))
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
  }
})

test('the keyboard reaches search before the marks', async ({ page }) => {
  await open(page, '/', 'pass.json')
  const reached: string[] = []
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('Tab')
    reached.push(
      await page.evaluate(() => {
        const { activeElement } = document
        return activeElement!.matches('input[type=search]') ? 'search' : activeElement!.closest('.marks') ? 'mark' : 'other'
      }),
    )
    if (reached.at(-1) !== 'other') break
  }
  expect(reached.at(-1)).toBe('search')
})

const LABELS = ['TAO price', 'Median 7d change', 'Short cap', 'Long cap', 'Lending term', 'Long rate', 'Gates', 'Subnets', 'Spec', 'Block', 'Last change', 'When']

test('every network figure is behind the Network button at every width', async ({ page }) => {
  const pass = JSON.parse(readFileSync('src/fixtures/pass.json', 'utf8'))
  // Marks need more room, and so do a spec in doubt, two different terms and a setting with long words.
  for (const name in pass.network) pass.network[name].status = 'unreviewed'
  Object.assign(pass.pass, { spec: 603, unreviewed: 72, time: '2026-12-23T11:59:24Z' })
  pass.network.short_term.value = 7
  pass.last_parameter_change.label = 'Largest share of a pool that lending can use'
  await open(page, '/', 'pass.json', pass)
  const menu = page.getByRole('group', { name: 'Network' })
  for (const [width, height] of [[601, 900], [820, 1180], [1025, 600], [1440, 900], [3840, 2160]]) {
    await page.setViewportSize({ width, height })
    const head = page.locator('.network-head')
    for (const text of ['Late', 'Spec 603 72 unreviewed']) await expect(head.getByText(text, { exact: true })).toBeVisible()
    expect(await head.evaluate((element) => element.scrollWidth - element.clientWidth), `${width} px`).toBe(0)
    await page.getByRole('button', { name: 'Network unreviewed' }).click()
    for (const name of LABELS) await expect(menu.getByRole('group', { name })).toBeVisible()
    await expect(menu.getByText(/^Cross-checked with TaoStats/)).toBeVisible()
    await expect(menu.getByRole('img', { name: 'unreviewed' })).toHaveCount(8)
    // It opens under its button, or above it where there is no room, inside the window.
    // Only a low window has room for neither.
    const [button, opened] = [await box(page, '.network-head .menu-button'), await box(page, '.network-head .menu')]
    const gap = Math.max(opened.y - button.y - button.height, button.y - opened.y - opened.height)
    if (height >= 900) expect(gap).toBeGreaterThanOrEqual(0)
    expect(gap).toBeLessThan(20)
    expect(opened.y).toBeGreaterThanOrEqual(0)
    expect(opened.x).toBeGreaterThanOrEqual(0)
    expect(opened.x + opened.width).toBeLessThanOrEqual(width)
    expect(opened.y + opened.height).toBeLessThanOrEqual(height)
    await page.keyboard.press('Escape')
    await expect(menu).toBeHidden()
  }

  // A phone on its side has no room under the button or above it.
  await page.setViewportSize({ width: 844, height: 390 })
  await page.getByRole('button', { name: 'Network unreviewed' }).click()
  const opened = await box(page, '.network-head .menu')
  expect(opened.y).toBeGreaterThanOrEqual(0)
  expect(opened.y + opened.height).toBeLessThanOrEqual(390)
  await menu.getByText(/^Cross-checked with TaoStats/).scrollIntoViewIfNeeded()
  await expect(menu.getByText(/^Cross-checked with TaoStats/)).toBeInViewport()
})

test('a blank network figure says why, in the head and in the menu at every width', async ({ page }) => {
  const pass = JSON.parse(readFileSync('src/fixtures/pass.json', 'utf8'))
  const reason = 'The chain did not answer this read, and no other endpoint had it.'
  for (const name in pass.network) pass.network[name] = { value: null, status: 'blank', reason }
  await open(page, '/', 'pass.json', pass)
  for (const [width, height] of [[601, 900], [820, 1180], [1440, 900]]) {
    await page.setViewportSize({ width, height })
    const marks = page.getByRole('button', { name: `Blank: ${reason}` })
    /** Each mark takes the focus, and its words are inside `frame`. */
    const check = async (count: number, frame: { x: number; width: number }) => {
      await expect(marks).toHaveCount(count)
      for (const mark of await marks.all()) {
        await mark.focus()
        const note = mark.locator('.note')
        await expect(note).toBeInViewport({ ratio: 1 })
        const { x, width: wide } = (await note.boundingBox())!
        expect(x).toBeGreaterThanOrEqual(frame.x)
        expect(x + wide).toBeLessThanOrEqual(frame.x + frame.width)
      }
    }
    await check(2, await box(page, '.network-head'))
    await page.getByRole('button', { name: 'Network', exact: true }).click()
    await check(14, { x: 0, width })
    await page.keyboard.press('Escape')
  }
})

test('the menus of the panel and the map', async ({ page }, { project }) => {
  test.skip(project.name === '390', 'the phone layout has its own tests')
  await open(page, '/', 'pass.json')
  await page.getByRole('button', { name: 'Network' }).click()
  await expect(page).toHaveScreenshot('network-menu.png', MAP)
  // A click outside closes it.
  await page.getByRole('button', { name: 'Key' }).click()
  await expect(page.getByRole('group', { name: 'Network' })).toBeHidden()
  const key = page.getByRole('group', { name: 'Key' })
  await expect(key).toBeVisible()
  await expect(key).toHaveScreenshot('key.png')
  const { x, width } = (await key.boundingBox())!
  expect(x + width).toBeLessThanOrEqual(page.viewportSize()!.width)
})

test.describe('on a 4K window', () => {
  test.skip(() => test.info().project.name !== '1440', 'Runs once.')
  const SCALE = 2.16

  test('the page looks as it does at 1680 x 1000', async ({ page }) => {
    const parts = ['.panel', '.network-head h1', '.panel-head input', '.items li', '.picker', '.controls', '.market .key', '.breadth']
    const boxes = async () => Promise.all([...parts.map((part) => page.locator(part).first()), page.locator('.map a[href="/sn/3"] .disc')].map((part) => part.boundingBox()))
    // As wide for its height as 4K, so that the map is the same too.
    await page.setViewportSize({ width: 1778, height: 1000 })
    await open(page, '/', 'pass.json')
    const drawn = await boxes()
    await page.setViewportSize({ width: 3840, height: 2160 })
    await expect.poll(async () => (await box(page, '.panel')).height).toBeGreaterThan(1500)
    const grown = await boxes()
    drawn.forEach((one, i) => {
      for (const side of ['x', 'y', 'width', 'height'] as const) {
        // 1778 is rounded, and so is the width of each letter.
        expect(Math.abs(grown[i]![side] - one![side] * SCALE), `${parts[i] ?? 'mark'} ${side}`).toBeLessThan(3 + one![side] * 0.02)
      }
    })
    expect(await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.scrollHeight])).toEqual([3840, 2160])
    for (const path of ['/?view=all', '/sn/64']) {
      await open(page, path, 'pass.json')
      expect((await box(page, '.network-head h1')).height).toBeCloseTo(24 * SCALE, 0)
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(3840)
    }
  })

  test('wheel, drag and pointing follow the pointer', async ({ page }) => {
    await page.setViewportSize({ width: 3840, height: 2160 })
    await open(page, '/', 'pass.json')
    const middle = async () => {
      const at = (await disc(page))!
      return { x: at.x + at.width / 2, y: at.y + at.height / 2 }
    }
    // The pointer has whole px only, so a mark under it can be 1 px off after a zoom.
    // The wheel holds the mark under the pointer still.
    const before = await middle()
    const size = (await disc(page))!.width
    await page.mouse.move(before.x, before.y)
    await expect(page.locator('.tip')).toContainText('SN3 Teutonic')
    const other = () => page.locator('.map a[href="/sn/64"] .disc').boundingBox()
    const chutes = (await other())!
    await page.mouse.wheel(0, -400)
    await expect.poll(async () => Math.abs((await other())!.x - chutes.x)).toBeGreaterThan(50)
    const zoomed = await middle()
    expect(Math.hypot(zoomed.x - before.x, zoomed.y - before.y)).toBeLessThan(2)
    expect((await disc(page))!.width).toBeCloseTo(size, 0)

    // A drag moves the mark as far as the pointer, and opens nothing.
    await page.mouse.down()
    await page.mouse.move(before.x - 260, before.y + 180, { steps: 5 })
    await page.mouse.up()
    const dragged = await middle()
    expect(Math.hypot(dragged.x - before.x + 260, dragged.y - before.y - 180)).toBeLessThan(2)
    await expect(page).toHaveURL('/')

    // Its name stands beside it, and a click opens it.
    const tip = await box(page, '.tip')
    expect(Math.abs(tip.x + tip.width / 2 - dragged.x)).toBeLessThan(2)
    await page.mouse.click(dragged.x, dragged.y)
    await expect(page).toHaveURL('/sn/3')
  })
})

test('the breadth card stands at the right edge, and its range is clear of the buttons', async ({ page }, { project }) => {
  test.skip(project.name !== '1440', 'Runs once, at every width.')
  for (const [width, height] of [[601, 900], [820, 1180], [844, 390], [1025, 600], [1440, 900], [3840, 2160]]) {
    await page.setViewportSize({ width, height })
    await open(page, '/', 'pass.json')
    const [map, card] = [await box(page, '.map'), await box(page, '.breadth')]
    const at = `${width} px`
    expect(card.x, at).toBeGreaterThanOrEqual(map.x + map.width - 1)
    expect(card.x + card.width, at).toBeLessThan(width)
    expect(card.y + card.height, at).toBeLessThan(map.y + map.height)
    for (const words of await page.locator('.breadth p').all()) {
      expect(await words.evaluate((element) => element.scrollWidth - element.clientWidth), at).toBe(0)
    }
    // The height of a colour is its share of the market.
    const sides = await page.locator('.breadth .side').evaluateAll((all) => all.map((side) => side.getBoundingClientRect().height))
    const whole = sides.reduce((sum, side) => sum + side)
    for (const [i, count] of [45, 1, 93].entries()) expect(sides[i] / whole, at).toBeCloseTo(count / 139, 2)

    const others = await Promise.all(['.controls', '.key .menu-button', '.picker'].map((part) => box(page, part)))
    const bars = page.locator('.breadth .bar')
    for (let i = 0; i < (await bars.count()); i++) {
      const bar = (await bars.nth(i).locator('.hit').boundingBox())!
      await page.mouse.move(bar.x + bar.width / 2, bar.y + bar.height / 2)
      await expect(bars.nth(i)).toHaveClass(/lit/)
      const range = await box(page, '.breadth .range')
      expect(range.x, at).toBeGreaterThan(map.x)
      for (const other of others) {
        const isOver = range.x < other.x + other.width && other.x < range.x + range.width && range.y < other.y + other.height && other.y < range.y + range.height
        expect(isOver, `${at}, bar ${i}`).toBe(false)
      }
    }
    await page.mouse.move(map.x + 5, map.y + 5)
    await expect(page.locator('.breadth .range')).toHaveCount(0)
  }
  // A narrower window has no room for it.
  await page.setViewportSize({ width: 600, height: 900 })
  await expect(page.locator('.breadth')).toBeHidden()
  expect((await box(page, '.map')).width).toBe(600)
})

test('zoom and drag do not change the breadth card, and a bar dims the other subnets', async ({ page }, { project }) => {
  test.skip(project.name === '390', 'the phone layout has its own tests')
  await open(page, '/', 'pass.json')
  const card = () => page.locator('.breadth').evaluate((element) => element.outerHTML)
  const [before, place] = [await card(), await disc(page)]
  await page.getByRole('button', { name: 'Zoom in' }).click()
  const map = await box(page, '.map')
  await page.mouse.move(map.x + 20, map.y + map.height / 2)
  await page.mouse.down()
  await page.mouse.move(map.x + 90, map.y + map.height / 2 + 40, { steps: 4 })
  await page.mouse.up()
  expect(await disc(page)).not.toEqual(place)
  await page.mouse.move(1, 1)
  await expect.poll(card).toBe(before)

  await page.getByRole('button', { name: 'Reset the map' }).click()
  await page.locator('.breadth .bar').nth(1).hover()
  await expect(page.locator('.breadth .range')).toBeVisible()
  await expect(page).toHaveScreenshot('breadth.png', MAP)
})

test('an item flies the map to its subnet, and back when the mouse leaves', async ({ page }) => {
  await openWatching(page)
  const before = (await disc(page))!
  const map = await box(page, '.map')
  await page.locator('.panel li', { hasText: 'Teutonic' }).hover()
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

test('the map returns to where it was, by way of another item or when the item goes', async ({ page }) => {
  await openWatching(page)
  const before = (await disc(page))!
  const item = (name: string) => page.locator('.panel li', { hasText: name })
  const map = await box(page, '.map')
  await item('Teutonic').hover()
  await expect.poll(() => disc(page)).not.toEqual(before)
  await page.waitForTimeout(500)
  await page.mouse.move(map.x + 5, map.y + 5)
  // Into the flight back, which starts after 320 ms.
  await page.waitForTimeout(450)
  await item('Chutes').hover()
  await page.waitForTimeout(700)
  await page.getByRole('searchbox').fill('teut')
  await page.mouse.move(map.x + 5, map.y + 5)
  await expect.poll(() => disc(page)).toEqual(before)

  await item('Teutonic').hover()
  await expect.poll(() => disc(page)).not.toEqual(before)
  // The list goes, and the mouse stays where it is.
  await page.getByRole('searchbox').fill('nothing like this')
  await expect.poll(() => disc(page)).toEqual(before)
  await expect(page.locator('.tip')).toHaveCount(0)
})

test('the viewer can take over a flight', async ({ page }) => {
  await openWatching(page)
  const before = (await disc(page))!
  const map = await box(page, '.map')
  await page.locator('.panel li', { hasText: 'Teutonic' }).hover()
  await expect.poll(() => disc(page)).not.toEqual(before)
  await page.mouse.move(map.x + map.width / 2, map.y + map.height / 2)
  await page.mouse.wheel(0, -300)
  await page.waitForTimeout(100)
  const taken = (await disc(page))!
  await page.waitForTimeout(900)
  expect(await disc(page)).toEqual(taken)
  expect(taken).not.toEqual(before)
})

test('a phone on its side keeps a map', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 })
  await openWatching(page)
  expect((await box(page, '.map')).height).toBeGreaterThan(200)
  const tops = await page.locator('.map .disc').evaluateAll((discs) => discs.map((d) => d.getBoundingClientRect().top))
  expect(Math.max(...tops) - Math.min(...tops)).toBeGreaterThan(80)
})

test('the star in the name of a mark can be reached across other marks', async ({ page }) => {
  await open(page, '/', 'pass.json')
  // In the thick of the cloud, straight to the star at the speed of a hand.
  await page.getByRole('link', { name: /^Chutes, / }).focus()
  const chutes = (await page.getByRole('link', { name: /^Chutes, / }).locator('.disc').boundingBox())!
  await page.mouse.move(chutes.x + chutes.width - 3, chutes.y + chutes.height / 2)
  await expect(page.locator('.tip')).toBeVisible()
  const named = await page.locator('.tip strong').textContent()
  const star = (await page.locator('.tip .star').boundingBox())!
  await page.mouse.move(star.x + star.width / 2, star.y + star.height / 2, { steps: 12 })
  await page.waitForTimeout(400)
  await expect(page.locator('.tip strong')).toHaveText(named!)
  await page.mouse.click(star.x + star.width / 2, star.y + star.height / 2)
  await expect(page.locator('.map .watched')).toHaveAttribute('aria-label', new RegExp(`^${named}, `))
})

test('the star in the name of a mark can be reached and pressed', async ({ page }) => {
  await open(page, '/', 'pass.json')
  await page.getByRole('link', { name: /^Teutonic, / }).hover()
  await page.locator('.tip .star').hover()
  await page.waitForTimeout(400)
  await page.locator('.tip .star').click()
  await expect(page.locator('.map .watched')).toHaveAttribute('aria-label', /^Teutonic, /)
})
