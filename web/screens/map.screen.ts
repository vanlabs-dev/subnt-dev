// The rules of the Market map that need real text and a real pointer.
import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { open } from './open.ts'

// A mouse, also at 390 px: a phone has no map.
test.use({ isMobile: false, hasTouch: false })

/** Drags the map from its centre. */
async function drag(page: Page, dx: number, dy: number) {
  const box = (await page.locator('.map').boundingBox())!
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2]
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + dx, y + dy, { steps: 4 })
  await page.mouse.up()
}

/** Every text that breaks a rule: outside the map, or over a mark with a logo, a pinned mark, a control or another text. */
const faults = (page: Page) =>
  page.evaluate(() => {
    const boxes = (selector: string) =>
      [...document.querySelectorAll(selector)].map((element) => ({
        name: element.textContent || element.getAttribute('aria-label') || selector,
        box: element.getBoundingClientRect(),
      }))
    const map = document.querySelector('.map')!.getBoundingClientRect()
    const fixed = [...boxes('.map .names text'), ...boxes('.map .ticks text')]
    const labels = boxes('.map .labels text')
    const controls = [...boxes('.map .controls'), ...boxes('.picker'), ...boxes('.key .menu-button'), ...boxes('.breadth')]
    const discs = [...document.querySelectorAll('.map .face, .map .pinned')].map((mark) => ({
      name: mark.getAttribute('aria-label')!,
      box: mark.querySelector('.disc')!.getBoundingClientRect(),
    }))
    type Item = { name: string; box: DOMRect }
    const over = (a: Item, b: Item) =>
      a !== b && a.box.left < b.box.right && b.box.left < a.box.right && a.box.top < b.box.bottom && b.box.top < a.box.bottom
    const found: string[] = []
    for (const text of [...fixed, ...labels]) {
      const { left, right, top, bottom } = text.box
      if (left < map.left || right > map.right || top < map.top || bottom > map.bottom) found.push(`${text.name} is cut off`)
      for (const other of [...fixed, ...labels, ...controls]) if (over(text, other)) found.push(`${text.name} over ${other.name}`)
    }
    for (const label of labels) for (const disc of discs) if (over(label, disc)) found.push(`${label.name} over ${disc.name}`)
    // A name must sit in its own quadrant, which the two axes bound.
    const [across, up] = [...document.querySelectorAll('.map .axis line')].map((line) => line.getBoundingClientRect())
    const corners: Record<string, string> = { 'left top': 'Turning up', 'right top': 'Strong', 'right low': 'Turning down', 'left low': 'Weak' }
    for (const { name, box } of boxes('.map .names text')) {
      const side = box.left + box.width / 2 > across.left ? 'right' : 'left'
      const half = box.top + box.height / 2 > up.top ? 'low' : 'top'
      if (!name.includes(corners[`${side} ${half}`])) found.push(`${name} is in ${corners[`${side} ${half}`]}`)
    }
    return found
  })

test('text stays clear and inside the map through every zoom and pan', async ({ page }) => {
  await open(page, '/', 'pass.json')
  await expect(page.locator('.map .names text')).toHaveCount(4)
  expect(await faults(page)).toEqual([])
  for (const [dx, dy] of [[10, 0], [150, 120], [-300, -240], [0, 400]]) {
    await page.getByRole('button', { name: 'Zoom in' }).click()
    await drag(page, dx, dy)
    expect(await faults(page), `after a drag of ${dx}, ${dy}`).toEqual([])
  }
})

test('a label with wide letters stays clear too', async ({ page }) => {
  const pass = JSON.parse(readFileSync('src/fixtures/pass.json', 'utf8'))
  pass.subnets.forEach((subnet: { name: string }, i: number) => (subnet.name = i % 2 ? 'WWWWWWWWWWWW' : '日本語サブネット'))
  await open(page, '/', 'pass.json', pass)
  await expect(page.locator('.map .labels text')).not.toHaveCount(0)
  expect(await faults(page)).toEqual([])
})

/** The colour of the ground under each quadrant name. */
const grounds = (page: Page) =>
  page.locator('.map .names text').evaluateAll((names) =>
    Object.fromEntries(
      names.map((name) => {
        const { x, y, width, height } = name.getBoundingClientRect()
        const ground = document.elementsFromPoint(x + width / 2, y + height / 2).find((element) => element.closest('.grounds'))
        return [name.textContent!.replace(/\d/g, ''), ground && getComputedStyle(ground).fill]
      }),
    ),
  )

test('each quadrant has its own ground, which follows a zoom and a pan', async ({ page }) => {
  await open(page, '/', 'pass.json')
  const colours = {
    'Turning up': 'rgb(45, 58, 63)',
    Strong: 'rgb(45, 67, 59)',
    'Turning down': 'rgb(59, 57, 54)',
    Weak: 'rgb(68, 52, 54)',
  }
  expect(await grounds(page)).toEqual(colours)
  await page.getByRole('button', { name: 'Zoom in' }).click()
  await drag(page, 80, -60)
  const moved = await grounds(page)
  expect(Object.keys(moved).length).toBeGreaterThan(0)
  expect(colours).toMatchObject(moved)
})

const place = (page: Page, name: RegExp) => page.getByRole('link', { name }).locator('.disc').boundingBox()

test('nothing runs off the side of a small phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  await open(page, '/', 'pass.json')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360)
  expect(await faults(page)).toEqual([])
})

test('the map pans, zooms and resets, and a drag opens nothing', async ({ page }) => {
  await open(page, '/', 'pass.json')
  const before = (await place(page, /^Chutes,/))!
  await drag(page, 60, 40)
  const after = (await place(page, /^Chutes,/))!
  expect([after.x - before.x, after.y - before.y].map(Math.round)).toEqual([60, 40])

  // A drag that starts and ends on a mark must not open it.
  const [x, y] = [after.x + after.width / 2, after.y + after.height / 2]
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x - 30, y - 20, { steps: 4 })
  await page.mouse.up()
  await expect(page).toHaveURL('/')

  // The wheel holds the point under the pointer still.
  const held = (await place(page, /^Chutes,/))!
  const middle = [held.x + held.width / 2, held.y + held.height / 2]
  await page.mouse.move(middle[0], middle[1])
  await page.mouse.wheel(0, -400)
  await expect.poll(async () => (await place(page, /^Apex,/))!.x).not.toBe(before.x)
  const zoomed = (await place(page, /^Chutes,/))!
  expect(Math.abs(zoomed.x + zoomed.width / 2 - middle[0])).toBeLessThan(1)

  await page.getByRole('button', { name: 'Reset the map' }).click()
  expect(await place(page, /^Chutes,/)).toEqual(before)
})

test('a mark is named by hover and opened by click', async ({ page }) => {
  await open(page, '/', 'pass.json')
  // Nothing covers the middle of this mark at any width.
  const teutonic = page.getByRole('link', { name: /^Teutonic,/ })
  await teutonic.hover()
  await expect(page.locator('.tip')).toContainText('SN3 Teutonic')
  await teutonic.click()
  await expect(page).toHaveURL('/sn/3')
})

test('a mark outside the map comes in on focus, and Enter opens it', async ({ page }) => {
  await open(page, '/', 'pass.json')
  for (let i = 0; i < 4; i++) await page.getByRole('button', { name: 'Zoom in' }).click()
  const map = (await page.locator('.map').boundingBox())!
  const outside = await page.locator('.map .marks a').evaluateAll((marks, right) => {
    const at = marks.findIndex((mark) => mark.getBoundingClientRect().left > right)
    return marks[at].getAttribute('href')!
  }, map.x + map.width)
  const mark = page.locator(`.map a[href="${outside}"]`)
  await mark.focus()
  await expect(page.locator('.tip')).toContainText(`SN${outside.slice(4)} `)
  // A drag must not leave the key dead.
  await drag(page, 40, 30)
  await mark.focus()
  const box = (await mark.locator('.disc').boundingBox())!
  expect(box.x).toBeGreaterThan(map.x)
  expect(box.x).toBeLessThan(map.x + map.width)
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(outside)
})

test('the map does not follow a mouse whose button was let go outside it', async ({ page }) => {
  await open(page, '/', 'pass.json')
  const before = await place(page, /^Teutonic,/)
  const map = (await page.locator('.map').boundingBox())!
  await page.mouse.move(map.x + 200, map.y + 2)
  await page.mouse.down()
  await page.mouse.move(map.x + 200, map.y - 1)
  await page.mouse.up()
  await page.mouse.move(map.x + 200, map.y + 200, { steps: 4 })
  expect(await place(page, /^Teutonic,/)).toEqual(before)
})

test('a tip goes when its mark leaves the map, and a resize keeps the place', async ({ page }) => {
  await open(page, '/', 'pass.json')
  await page.getByRole('link', { name: /^Teutonic,/ }).focus()
  await expect(page.locator('.tip')).toBeVisible()
  for (let i = 0; i < 4; i++) await page.getByRole('button', { name: 'Zoom in' }).click()
  await expect(page.locator('.tip')).toHaveCount(0)

  await page.getByRole('link', { name: /^Teutonic,/ }).focus()
  await page.getByRole('link', { name: /^Chutes,/ }).focus()
  await page.setViewportSize({ width: 500, height: 700 })
  await expect.poll(async () => (await place(page, /^Chutes,/))!.x).toBeLessThan(500)
  expect((await place(page, /^Chutes,/))!.x).toBeGreaterThan(0)
})

test.describe('touch', () => {
  test.use({ hasTouch: true })
  // A coarse pointer at 600 px or less is a phone, which has no map.
  test.beforeEach(async ({ page }) => {
    const { width, height } = page.viewportSize()!
    await page.setViewportSize({ width: Math.max(width, 601), height })
  })

  test('one finger pans from anywhere, and two zoom', async ({ page }) => {
    await open(page, '/', 'pass.json')
    const client = await page.context().newCDPSession(page)
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', touchPoints: { x: number; y: number; id: number }[]) =>
      client.send('Input.dispatchTouchEvent', { type, touchPoints })
    const middle = async (name: RegExp) => {
      const box = (await place(page, name))!
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
    }
    // The first drag starts on a mark, the second on the lower half.
    const map = (await page.locator('.map').boundingBox())!
    for (const from of [await middle(/^Teutonic,/), { x: map.x + map.width * 0.7, y: map.y + map.height * 0.9 }]) {
      const before = await middle(/^Teutonic,/)
      await touch('touchStart', [{ ...from, id: 0 }])
      for (const step of [15, 30, 45, 60]) await touch('touchMove', [{ x: from.x - step, y: from.y - step / 2, id: 0 }])
      await touch('touchEnd', [])
      const after = await middle(/^Teutonic,/)
      expect(after.x - before.x).toBeLessThan(-40)
    }

    await page.getByRole('button', { name: 'Reset the map' }).tap()
    const apart = async () => (await middle(/^Teutonic,/)).x - (await middle(/^engy,/)).x
    const before = await apart()
    const [x, y] = [map.x + map.width / 2, map.y + map.height * 0.8]
    const fingers = (half: number) => [{ x: x - half, y, id: 0 }, { x: x + half, y, id: 1 }]
    await touch('touchStart', fingers(30))
    for (const half of [40, 50, 60]) await touch('touchMove', fingers(half))
    await touch('touchEnd', [])
    expect((await apart()) / before).toBeGreaterThan(1.6)
  })

  test('the first tap names a mark and the second opens it', async ({ page }) => {
    await open(page, '/', 'pass.json')
    // Nothing covers the middle of this mark at any width.
    const teutonic = page.getByRole('link', { name: /^Teutonic,/ })
    await teutonic.tap()
    await expect(page.locator('.tip')).toContainText('SN3 Teutonic')
    await expect(page).toHaveURL('/')
    await teutonic.tap()
    await expect(page).toHaveURL('/sn/3')
  })
})
