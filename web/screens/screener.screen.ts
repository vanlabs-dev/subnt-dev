// A committed pass JSON goes in, the page must look like its approved screenshot.
import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { MAP, open } from './open.ts'

test('Screener', async ({ page }) => {
  await open(page, '/', 'pass.json')
  await expect(page).toHaveScreenshot('screener.png', MAP)
})

test('Screener with the longs out', async ({ page }) => {
  test.skip(test.info().project.name === '390', 'A phone has no map.')
  await open(page, '/?up=longsout', 'pass.json')
  await page.getByRole('link', { name: /^Teutonic, / }).focus()
  await expect(page).toHaveScreenshot('screener-longs-out.png', MAP)
})

test('Screener by Net flow', async ({ page }) => {
  test.skip(test.info().project.name === '390', 'A phone has no map.')
  await open(page, '/?up=flow', 'pass.json')
  await expect(page).toHaveScreenshot('screener-flow.png', MAP)
})

test('Changed with every row, and its rules', async ({ page }, { project }) => {
  test.skip(project.name === '390', 'the phone layout has its own tests')
  await open(page, '/', 'pass.json')
  await page.getByRole('button', { name: '9 more' }).click()
  await expect(page.locator('.panel .items li')).toHaveCount(15)
  // Off the row that is now under it, or the map flies behind the corners of the panel.
  await page.mouse.move(0, 0)
  await expect(page.locator('.panel')).toHaveScreenshot('changed.png')
  await page.getByRole('button', { name: 'Rules' }).click()
  const rules = page.getByRole('group', { name: 'Rules' })
  await expect(rules.getByText(/^Subnets with an owner change/)).toBeVisible()
  await expect(rules).toHaveScreenshot('changed-rules.png')
})

test('a picked subnet leads the panel, also far down the list', async ({ page }, { project }) => {
  test.skip(project.name === '390', 'the phone layout has its own tests')
  await open(page, '/', 'pass.json')
  await page.getByRole('button', { name: '9 more' }).click()
  const row = page.getByRole('button', { name: 'Show Tidepool' })
  await row.scrollIntoViewIfNeeded()
  const before = (await row.boundingBox())!
  // On the row, beside its name.
  await row.click({ position: { x: before.width / 2, y: 20 } })
  await expect(page).toHaveURL('/')
  const picked = page.getByRole('region', { name: 'Picked subnet' })
  await expect(picked.getByRole('heading', { name: 'Tidepool' })).toBeInViewport()
  // The list stays where it was under the pointer.
  expect((await row.boundingBox())!.y).toBeCloseTo(before.y, 0)

  // By key, and never behind the picked subnet.
  for (const name of ['hoτfloaτ', 'Actual', 'Almanac', 'Leadpoet', 'Targon', 'Liquidity', 'Bitsec.ai', 'REAX']) {
    const button = page.getByRole('button', { name: `Show ${name}` })
    await button.focus()
    const [lead, focused] = [(await picked.boundingBox())!, (await button.boundingBox())!]
    expect(focused.y, name).toBeGreaterThanOrEqual(lead.y + lead.height - 1)
  }
  await page.keyboard.press('Enter')
  await expect(picked.getByRole('heading', { name: 'REAX' })).toBeVisible()
  await page.mouse.move(0, 0)
  await expect(picked).toHaveScreenshot('picked.png')

  const chart = (await picked.locator('.day-plot').boundingBox())!
  await page.mouse.move(chart.x + chart.width / 2, chart.y + 40)
  await expect(picked.getByText('07:00 UTC')).toBeVisible()
})

test('Network news opens in full, and a long starred group leaves room for Changed', async ({ page }, { project }) => {
  test.skip(project.name === '390', 'the phone layout has its own tests')
  // All of them changed, and 131 and 137 are below the Pool floor.
  await page.addInitScript(() => {
    localStorage.setItem('watchlist', JSON.stringify([12, 131, 137, 92, 22].map((netuid) => ({ netuid }))))
  })
  await open(page, '/', 'pass.json')
  const head = page.locator('.panel-head')
  await expect(head).toHaveScreenshot('starred.png')
  const unstar = head.getByRole('button', { name: 'Watch REAX' })
  await unstar.scrollIntoViewIfNeeded()
  await unstar.click()
  await expect(head.getByText('4 of your 4 starred subnets changed')).toBeVisible()
  await page.mouse.move(0, 0)
  await page.getByRole('button', { name: 'Upgrade to spec 602' }).click()
  const news = page.getByRole('group', { name: 'All Network news' })
  await expect(news.getByText('In the same pass as: Upgrade to spec 602')).toHaveCount(2)
  await expect(news).toHaveScreenshot('news.png')
})

test('a search takes the place of Changed', async ({ page }, { project }) => {
  test.skip(project.name === '390', 'the phone layout has its own tests')
  await open(page, '/', 'pass.json')
  await page.getByRole('searchbox').fill('co')
  await expect(page.locator('.panel')).toHaveScreenshot('search.png')
})

test('Screener on an older pass JSON', async ({ page }) => {
  await open(page, '/', 'pass-older.json')
  await expect(page).toHaveScreenshot('screener-older.png', MAP)
})

test('All subnets', async ({ page }) => {
  await open(page, '/?view=all', 'pass.json')
  await expect(page).toHaveScreenshot('all-subnets.png')
})

test('All subnets with a filter', async ({ page }) => {
  await open(page, '/?view=all&filter=red', 'pass.json')
  await expect(page).toHaveScreenshot('all-subnets-red.png')
})

test('All subnets with an empty Watchlist', async ({ page }) => {
  await open(page, '/?view=all&filter=watchlist', 'pass.json')
  await expect(page).toHaveScreenshot('all-subnets-unwatched.png')
})

test('Subnet view', async ({ page }) => {
  await open(page, '/sn/64', 'pass.json')
  await page.reload()
  await expect(page.getByRole('heading', { name: 'SN64 Chutes' })).toBeVisible()
  await expect(page).toHaveScreenshot('subnet.png', { fullPage: true })
})

test('Subnet view with its reasons, in Changed and below the Pool floor', async ({ page }) => {
  await open(page, '/sn/92', 'pass.json')
  await expect(page.getByRole('heading', { name: 'Why it is in Changed' })).toBeInViewport({ ratio: 1 })
  await expect(page).toHaveScreenshot('subnet-changed.png')
  await open(page, '/sn/137', 'pass.json')
  await expect(page.getByText('Not in Changed: its Pool is under 1,000 TAO')).toBeInViewport({ ratio: 1 })
  await expect(page).toHaveScreenshot('subnet-below-floor.png')
})

test('Subnet view with its Turning points and Red signals', async ({ page }) => {
  await open(page, '/sn/92', 'pass.json')
  const heading = page.getByRole('heading', { name: 'Turning points and Red signals' })
  await heading.scrollIntoViewIfNeeded()
  await expect(heading.locator('..')).toHaveScreenshot('standing-signals.png')
})

test('a link from the first look opens the top of the Subnet view', async ({ page }, { project }) => {
  await page.addInitScript(() => localStorage.setItem('watchlist', JSON.stringify([{ netuid: 137 }])))
  const isPhone = project.name === '390'
  const links = isPhone
    ? [page.locator('.rows a').nth(5)]
    : [
        page.getByRole('region', { name: 'Starred subnets' }).locator('a[href="/sn/137"]'),
        page.getByRole('region', { name: 'Picked subnet' }).getByRole('link'),
        page.locator('.panel .items a[href^="/sn/"]').last(),
      ]
  for (const link of links) {
    await open(page, '/', 'pass.json')
    await link.scrollIntoViewIfNeeded()
    await link.click()
    await expect(page).toHaveURL(/\/sn\/\d+$/)
    await expect(page.locator('.subnet h2')).toBeInViewport({ ratio: 1 })
    await expect(page.locator('.subnet .plot').first()).toBeInViewport({ ratio: 1 })
    expect(await page.evaluate(() => scrollY)).toBe(0)
  }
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
  // Every figure in the list, and the price, pool and owner figures above their charts.
  await expect(marks).toHaveCount(38 + 3)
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
  // On the price, the pool and the owner's alpha.
  await expect(page.locator('.dot')).toHaveCount(3)
})
