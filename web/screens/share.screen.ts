// The post view, on a phone and on wider screens.
import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { open } from './open.ts'

const post = (page: Page) => page.getByRole('dialog', { name: 'Post view' })
const share = (page: Page) => page.getByRole('button', { name: 'Share' }).click()

const size = (page: Page) => post(page).locator('.frame').evaluate((frame) => [frame.clientWidth, frame.clientHeight])
const showAll = (page: Page) => post(page).getByText(/^All \d+ together$/).click()

test('post view of a quadrant', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'Only a phone shares a quadrant.')
  // The viewer's own Watchlist is not in it.
  await page.addInitScript(() => localStorage.setItem('watchlist', '[{"netuid":64}]'))
  await open(page, '/?quadrant=Weak', 'pass.json')
  await share(page)
  await expect(post(page).getByText('subnt.dev')).toBeInViewport({ ratio: 1 })
  await expect(post(page).locator('.watched')).toHaveCount(0)
  // As MAP in open.ts. Here more rings cross two tiles: up to 75 pixels in 75 runs.
  await expect(page).toHaveScreenshot('post-map.png', { maxDiffPixels: 100 })
})

test('post views of the panel', async ({ page, isMobile }) => {
  test.skip(isMobile, 'A phone has no panel.')
  await open(page, '/', 'pass.json')
  // It has three reasons, and one of them has a start.
  await page.getByRole('button', { name: /more$/ }).last().click()
  await page.getByRole('button', { name: 'Show REAX' }).click()
  await share(page)
  expect(await size(page)).toEqual([1200, 675])
  await expect(page).toHaveScreenshot('post-one.png')
  await showAll(page)
  expect(await size(page)).toEqual([1200, 675])
  await expect(page).toHaveScreenshot('post-all.png')
})

test('a wide post is 1200 x 675 on the screen, or as large as the window lets it', async ({ page }, { project }) => {
  test.skip(project.name !== '1440', 'Runs once.')
  await open(page, '/', 'pass.json')
  await share(page)
  for (const [width, height] of [[1440, 900], [2560, 1440], [1280, 720], [700, 900]]) {
    await page.setViewportSize({ width, height })
    const box = (await post(page).locator('.frame').boundingBox())!
    expect(box.width / box.height).toBeCloseTo(1200 / 675, 1)
    if (width >= 1440) expect([box.width, box.height]).toEqual([1200, 675])
    await expect(post(page).locator('.frame')).toBeInViewport({ ratio: 1 })
    await expect(post(page).locator('.hint')).toBeInViewport({ ratio: 1 })
  }
})

/** A pass whose Changed has 30 subnets, some with long names, and most with about the same move. */
function busyDay() {
  const pass = JSON.parse(readFileSync('src/fixtures/pass.json', 'utf8'))
  const names = ['True Performance Network', 'CapabilityForge Next Generation', 'Decentralised Weather Forecasting 24/7']
  const subnets = pass.subnets.slice(5, 35)
  subnets.forEach((subnet: { name: string }, i: number) => (subnet.name = names[i] ?? subnet.name))
  pass.changed = subnets.map(({ netuid }: { netuid: number }) => ({
    netuid, group: 2, reasons: [{ kind: 'price', label: 'Price up', detail: null, since: null }], multiple: 1, below_floor: false,
  }))
  return pass
}

test('a busy day keeps every name in its post', async ({ page, isMobile }) => {
  test.skip(isMobile, 'A phone has no panel.')
  await open(page, '/', 'pass.json', busyDay())
  await share(page)
  await showAll(page)
  const plot = await post(page).locator('.day-plot').evaluate((one) => one.getBoundingClientRect().toJSON())
  const names = await post(page).locator('.end-name').evaluateAll((all) =>
    all.map((one) => ({ ...one.getBoundingClientRect().toJSON(), isCut: one.querySelector('strong')!.scrollWidth > one.querySelector('strong')!.clientWidth, font: parseFloat(getComputedStyle(one).fontSize) })),
  )
  expect(names).toHaveLength(30)
  names.forEach((name, i) => {
    expect(name.isCut).toBe(false)
    expect(name.font).toBeGreaterThanOrEqual(12)
    expect(name.top).toBeGreaterThanOrEqual(i ? names[i - 1].bottom - 0.1 : plot.top - 0.1)
    expect(name.bottom).toBeLessThanOrEqual(plot.bottom + 0.1)
  })
  await expect(page).toHaveScreenshot('post-busy.png')
})

test('the upright post of Changed fills a phone and never scrolls', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'A wider screen has a wide post.')
  await page.addInitScript(() => localStorage.setItem('watchlist', '[{"netuid":12},{"netuid":9}]'))
  for (const [day, json, count] of [['normal', undefined, 15], ['busy', busyDay(), 30]] as const) {
    await page.setViewportSize({ width: 390, height: 844 })
    await open(page, '/', 'pass.json', json)
    await share(page)
    // The second height is a browser that shows its bars.
    for (const [width, height] of [[390, 844], [390, 664], [360, 664]]) {
      await page.setViewportSize({ width, height })
      const frame = (await post(page).locator('.frame').boundingBox())!
      expect(frame).toEqual({ x: 0, y: 0, width, height })
      expect(await post(page).evaluate((one) => [one.scrollWidth, one.scrollHeight])).toEqual([width, height])
      expect((await post(page).locator('.day-plot').boundingBox())!.height).toBeGreaterThan(90)
      const names = await post(page).locator('.all-names li').evaluateAll((all) =>
        all.map((one) => {
          const [box, name] = [one.getBoundingClientRect(), one.querySelector('strong')!]
          return { left: box.left, right: box.right, bottom: box.bottom, text: name.textContent, isCut: name.scrollWidth > name.clientWidth || name.scrollHeight > name.clientHeight }
        }),
      )
      expect(names).toHaveLength(count)
      const foot = (await post(page).locator('.foot').boundingBox())!
      for (const { left, right, bottom, text, isCut } of names) {
        expect(text).not.toBe('')
        expect(isCut, text!).toBe(false)
        expect(left).toBeGreaterThanOrEqual(0)
        expect(right).toBeLessThanOrEqual(width)
        expect(bottom).toBeLessThanOrEqual(foot.y)
      }
      const sizes = await post(page).locator('.frame *').evaluateAll((all) =>
        all.filter((one) => [...one.childNodes].some((node) => node.nodeType === 3 && node.textContent!.trim())).map((one) => [one.textContent, parseFloat(getComputedStyle(one).fontSize)] as const),
      )
      expect(sizes.filter(([, size]) => size < 11)).toEqual([])
    }
    await expect(post(page).locator('.star')).toHaveCount(0)
    await page.setViewportSize({ width: 390, height: 844 })
    await expect(page).toHaveScreenshot(`post-changed-${day}.png`)
  }
})

test('many reasons with long words stay in the frame', async ({ page }, { project }) => {
  test.skip(project.name !== '1440', 'Runs once.')
  const pass = JSON.parse(readFileSync('src/fixtures/pass.json', 'utf8'))
  const { reasons } = pass.changed.find(({ netuid }: { netuid: number }) => netuid === 92)
  for (let hour = 0; hour < 8; hour++) {
    reasons.push({ kind: 'owner', label: 'Owner share rose', detail: '18.0% to 42.5%, and the new owner is not known yet', since: `2026-12-23T${10 + hour}:00:00Z` })
  }
  await open(page, '/', 'pass.json', pass)
  await page.getByRole('button', { name: /more$/ }).last().click()
  await page.getByRole('button', { name: 'Show REAX' }).click()
  await share(page)
  const [frame, chart, foot] = await Promise.all(['.frame', '.day-plot', '.foot'].map(async (part) => (await post(page).locator(part).boundingBox())!))
  expect(chart.height).toBeGreaterThan(120)
  expect(foot.y + foot.height).toBeLessThanOrEqual(frame.y + frame.height)
  for (const note of await post(page).locator('.notes li').all()) expect((await note.boundingBox())!.y + (await note.boundingBox())!.height).toBeLessThanOrEqual(foot.y)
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
