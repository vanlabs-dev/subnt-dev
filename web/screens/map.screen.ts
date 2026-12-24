// The rules of the Market map that need real text and a real pointer.
import { expect, test, type Page } from '@playwright/test'
import { open } from './open.ts'

/** Drags the map from its centre. */
async function drag(page: Page, dx: number, dy: number) {
  const box = (await page.locator('.map').boundingBox())!
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2]
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + dx, y + dy, { steps: 4 })
  await page.mouse.up()
}

/** Every text that breaks a rule: outside the map, or over a large or pinned mark, a control or another text. */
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
    const controls = boxes('.map .controls')
    const discs = [...document.querySelectorAll('.map .large, .map .pinned')].map((mark) => ({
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
    return found
  })

test('text stays clear and inside the map through every zoom and pan', async ({ page }) => {
  await open(page, '/', 'pass.json')
  const names = page.locator('.map .names text')
  await expect(names).toHaveCount(4)
  expect(await faults(page)).toEqual([])
  for (const [dx, dy] of [[0, 0], [150, 120], [-300, -240], [0, 400]]) {
    await page.getByRole('button', { name: 'Zoom in' }).click()
    await drag(page, dx, dy)
    expect(await faults(page), `after a drag of ${dx}, ${dy}`).toEqual([])
    await expect(names).toHaveCount(4)
  }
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
  const box = (await mark.locator('.disc').boundingBox())!
  expect(box.x).toBeGreaterThan(map.x)
  expect(box.x).toBeLessThan(map.x + map.width)
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(outside)
})

test.describe('touch', () => {
  test.use({ hasTouch: true })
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
