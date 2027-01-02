// A pass JSON goes in, the rendered page comes out. The figures expected here were decoded by
// hand from the chain bytes in collector/tests/fixtures/spec-602.json.gz.
import { act, cleanup, fireEvent, render, screen, within, waitFor } from '@testing-library/react'
import Ajv from 'ajv/dist/2020'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import schema from '../../collector/src/collector/pass.schema.json'
import App from './App.tsx'
import passJson from './fixtures/pass.json'

// jsdom does no layout, so the map gets a fixed size.
class FixedSize {
  report: (entries: unknown[]) => void
  constructor(report: (entries: unknown[]) => void) {
    this.report = report
  }
  observe() {
    this.report([{ contentRect: { width: 1200, height: 700 } }])
  }
  disconnect() {}
}

const visit = (path: string) => history.replaceState(null, '', path)

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', FixedSize)
  visit('/')
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function serve(body: unknown, status = 200) {
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify(body), { status }))
}

/** Opens All subnets on a pass JSON. */
function openTable(body: unknown) {
  visit('/?view=all')
  serve(body)
  render(<App />)
}

/** Fixes the page's clock, and leaves its timers running. */
const at = (time: string) => vi.useFakeTimers({ now: Date.parse(time), toFake: ['Date'] })

const row = async (name: string) => within((await screen.findByText(name)).closest('tr')!)

test('the committed pass JSON matches the schema', () => {
  const validate = new Ajv().compile(schema)
  validate(passJson)
  expect(validate.errors).toBeNull()
})

test('lists every subnet of the pass with its figures', async () => {
  openTable(passJson)

  const chutes = await row('Chutes')
  expect(chutes.getByText('SN64')).toBeTruthy()
  expect(chutes.getByText('0.05515')).toBeTruthy()
  expect(chutes.getByText('179,119')).toBeTruthy()
  expect(screen.getAllByRole('row')).toHaveLength(2 + 143)
  expect(screen.getByText(/9,787,326/)).toBeTruthy()
})

/** What the Network button opens: every network figure, also those at the head of the panel. jsdom cannot open it, so it
 * is hidden here. screens/panel.screen.ts opens it. */
const network = async () => within(await screen.findByLabelText('Network'))
const cell = async (label: string) => (await network()).getByRole('group', { name: label, hidden: true })
const head = async () => within(await screen.findByRole('banner', { name: 'Network figures' }))

test('the Network button opens every network figure, and the main ones head the panel', async () => {
  at('2026-12-23T19:11:30Z')
  serve(passJson)
  render(<App />)

  expect((await cell('Spec')).textContent).toBe('Spec602 reviewed')
  expect((await cell('TAO price')).textContent).toBe('TAO price$167.14')
  expect((await cell('Median 7d change')).textContent).toBe('Median 7d change−2.3%')
  expect((await cell('Gates')).textContent).toBe('Gatesprice on flow off ')
  expect((await cell('Short cap')).textContent).toBe('Short cap20% on')
  expect((await cell('Long cap')).textContent).toBe('Long cap10% on')
  expect((await cell('Lending term')).textContent).toBe('Lending term365 days')
  expect((await cell('Long rate')).textContent).toBe('Long rate18% a year')
  expect((await cell('Subnets')).textContent).toBe('Subnets143 of 160')
  expect((await cell('Block')).textContent).toBe('Block9,787,326')
  const last = passJson.last_parameter_change
  expect((await cell('Last change')).textContent).toBe(`Last change: ${last.label}${last.new} was ${last.old}`)
  expect((await network()).getByText(/^Cross-checked with TaoStats/).textContent).toBe('Cross-checked with TaoStats 2026-12-23 18:01 UTC')

  const top = await head()
  expect(top.getByText('2026-12-23 18:59 UTC')).toBeTruthy()
  expect(top.getByText('12 min ago')).toBeTruthy()
  const main = top.getAllByRole('group').filter((one) => !one.closest('[popover]'))
  expect(main.map((one) => one.textContent)).toEqual(['TAO price$167.14', 'Median 7d change−2.3%'])
})

test.each(['/?view=all', '/sn/64'])('%s has the same head', async (path) => {
  visit(path)
  serve(passJson)
  render(<App />)
  expect((await head()).getByText('2026-12-23 18:59 UTC')).toBeTruthy()
  expect((await cell('Long rate')).textContent).toBe('Long rate18% a year')
})

test('a doubt about a figure behind the Network button shows on the button', async () => {
  const flow = { value: 0, status: 'stale', reason: 'The last pass is over an hour old.' }
  serve({ ...passJson, network: { ...passJson.network, flow_gate_on: flow } })
  render(<App />)
  expect((await head()).getByRole('button', { name: 'Network stale' })).toBeTruthy()
  expect((await cell('Gates')).title).toBe('Stale: The last pass is over an hour old.')
})

test.each([
  [12, 'Spec603 12 unreviewed'],
  [0, 'Spec603 not reviewed'],
])('the head says that a spec is not reviewed, with %i figures in doubt', async (unreviewed, text) => {
  serve({ pass: { spec: 603, reviewed_spec: 602, unreviewed }, subnets: [] })
  render(<App />)
  expect((await cell('Spec')).textContent).toBe(text)
  expect((await head()).getByText(text.replace('Spec', 'Spec '))).toBeTruthy()
})

test('an unreviewed figure shows its value, marked with the reason', async () => {
  const reason = 'Upgrade 603 changed the source of this figure. It is not reviewed yet.'
  const figures = { pool_tao: { value: 1234, status: 'unreviewed', reason } }
  serve({ subnets: [{ netuid: 5, registered_at: 1, name: 'Five', figures }] })
  history.replaceState(null, '', '/sn/5')
  render(<App />)
  expect((await screen.findAllByText('1,234')).length).toBeGreaterThan(0)
  expect(screen.getAllByRole('button', { name: `Unreviewed: ${reason}` }).length).toBeGreaterThan(0)
})

test('a network cell with no figure stays, blank, and says why when it knows', async () => {
  const reason = 'The chain read failed.'
  serve({ network: { tao_usd: { value: null, status: 'blank', reason } }, subnets: [] })
  render(<App />)

  const price = await cell('TAO price')
  // The same mark as on any other blank figure, in the menu and in the head.
  for (const place of [price, (await head()).getAllByRole('group', { name: 'TAO price' })[0]]) {
    expect(place.textContent).toBe(`TAO price?Blank: ${reason}`)
    expect(within(place).getByRole('button', { name: `Blank: ${reason}`, hidden: true })).toBeTruthy()
  }
  expect((await cell('Median 7d change')).textContent).toBe('Median 7d change')
  expect((await cell('Spec')).textContent).toBe('Spec')
  expect((await cell('Subnets')).textContent).toBe('Subnets0')
  expect(screen.queryByText('Late')).toBeNull()
})

test('a cell of two figures marks each blank one, beside what the other says', async () => {
  const ok = { value: 1, status: 'ok' }
  const blank = (reason: string) => ({ value: null, status: 'blank', reason })
  serve({
    network: {
      price_gate_on: ok, flow_gate_on: blank('No gate.'),
      short_cap: blank('No cap.'), shorts_on: ok,
      short_term: blank('No term.'), long_term: { value: 365, status: 'ok' },
      long_cap: blank('No cap.'), buying_longs_on: { value: 1, status: 'stale', reason: 'Old.' },
      long_rate: blank('No rate.'), subnet_limit: blank('No limit.'),
    },
    subnets: [],
  })
  render(<App />)
  const marks = async (label: string) => within(await cell(label)).getAllByRole('button', { hidden: true }).map((mark) => mark.getAttribute('aria-label'))
  expect([await marks('Gates'), await marks('Short cap'), await marks('Lending term'), await marks('Long rate'), await marks('Subnets')]).toEqual([
    ['Blank: No gate.'], ['Blank: No cap.'], ['Blank: No term.'], ['Blank: No rate.'], ['Blank: No limit.'],
  ])
  expect((await cell('Lending term')).textContent).toContain('365 days long')
  expect(within(await cell('Long cap')).getByRole('img', { name: 'stale', hidden: true })).toBeTruthy()
  expect(await marks('Long cap')).toEqual(['Blank: No cap.'])
  expect((await cell('Gates')).textContent).toContain('price on')
})

test('the Network menu says that a lending switch is off, and when the two terms differ', async () => {
  const ok = (value: number) => ({ value, status: 'ok' })
  serve({ network: { short_cap: ok(20), shorts_on: ok(0), short_term: ok(7), long_term: ok(365) } })
  render(<App />)

  expect((await cell('Short cap')).textContent).toBe('Short cap20% off')
  expect((await cell('Lending term')).textContent).toBe('Lending term7 days short 365 days long ')
  expect((await cell('Long cap')).textContent).toBe('Long cap')
})

test('a network figure that is not ok still shows, with its status word', async () => {
  const reason = 'The last pass is over an hour old.'
  serve({
    network: {
      tao_usd: { value: 160, status: 'stale', reason },
      median_change_7d: { value: -0.04, status: 'ok' },
    },
  })
  render(<App />)

  const price = await cell('TAO price')
  expect([price.textContent, price.title]).toEqual(['TAO price◷$160.00', `Stale: ${reason}`])
  const flat = within(await cell('Median 7d change')).getByText('0.0%')
  expect(flat.className).toBe('')
})

test.each([
  ['2026-12-23T20:29:24Z', '1 h ago', false],
  ['2026-12-23T20:29:25Z', '1 h ago', true],
  ['2026-12-26T18:59:24Z', '3 d ago', true],
])('at %s the pass is %s, Late: %s', async (time, age, late) => {
  at(time)
  serve(passJson)
  render(<App />)

  expect(await screen.findByText(age)).toBeTruthy()
  expect(screen.queryByText('Late') !== null).toBe(late)
})

test('an open page turns Late by itself, then follows a new pass', async () => {
  vi.useFakeTimers({ now: Date.parse('2026-12-23T20:27:00Z') })
  serve(passJson)
  render(<App />)
  await act(() => vi.advanceTimersByTimeAsync(60_000))
  expect(screen.queryByText('Late')).toBeNull()

  serve({}, 503)
  await act(() => vi.advanceTimersByTimeAsync(5 * 60_000))
  expect(screen.getByText('Late')).toBeTruthy()
  expect(screen.getByRole('link', { name: /^Chutes/ })).toBeTruthy()

  serve({ ...passJson, pass: { ...passJson.pass, time: '2026-12-23T20:29:30Z' } })
  await act(() => vi.advanceTimersByTimeAsync(5 * 60_000))
  expect(screen.queryByText('Late')).toBeNull()
})

test('a missing field renders blank, not an error', async () => {
  openTable({
    version: 1,
    subnets: [
      { netuid: 7, registered_at: 1, name: 'No figures' },
      { netuid: 8, registered_at: 1, name: 'No price', figures: { pool_tao: { value: 12, status: 'ok' } } },
      { netuid: 9, registered_at: 1, figures: {} },
    ],
  })

  const cells = async (name: string) =>
    (await row(name)).getAllByRole('cell').map((cell) => cell.textContent)
  // The chart, then the figures.
  const blanks = (count: number) => Array(count).fill('')
  expect(await cells('No figures')).toEqual(blanks(7))
  expect(await cells('No price')).toEqual([...blanks(6), '12'])
  expect(await cells('SN9')).toEqual(blanks(7))
  expect(screen.queryAllByRole('img')).toEqual([])
  expect(document.body.textContent).not.toMatch(/undefined|NaN|null/)
})

test('a blank figure shows no value and says why', async () => {
  const reason = 'The chain read failed.'
  openTable({
    subnets: [{ netuid: 7, name: 'Damaged', figures: { pool_tao: { value: null, status: 'blank', reason } } }],
  })

  const mark = (await row('Damaged')).getByRole('button', { name: `Blank: ${reason}` })
  expect(mark.closest('td')?.textContent).toBe(`?Blank: ${reason}`)
})

test('says so when the pass cannot be loaded', async () => {
  serve({}, 404)
  render(<App />)

  expect(await screen.findByText('The latest pass could not be loaded.')).toBeTruthy()
})

const ok = (value: number) => ({ value, status: 'ok' })

test('window figures show their sign, and a blank one says why', async () => {
  const reason = 'This subnet was not registered 30 days ago.'
  openTable({
    subnets: [
      {
        netuid: 7,
        name: 'Moved',
        figures: {
          change_7d: ok(12.34),
          change_30d: { value: null, status: 'blank', reason },
          against_median_7d: ok(-3.21),
          drawdown_90d: ok(40.04),
        },
      },
      { netuid: 8, name: 'Flat', figures: { change_7d: ok(-0.04) } },
    ],
  })

  const moved = await row('Moved')
  expect(moved.getByText('+12.3%')).toBeTruthy()
  expect(moved.getByText('−3.2%')).toBeTruthy()
  expect(moved.getByText('40.0%')).toBeTruthy()
  expect(moved.getByRole('button', { name: `Blank: ${reason}` })).toBeTruthy()
  expect((await row('Flat')).getByText('0.0%')).toBeTruthy()
})

const lines = (chart: HTMLElement) =>
  [...chart.querySelectorAll('polyline')].map((line) => line.getAttribute('points')!.split(' '))

test('the price chart covers 30 days up to now and skips days with no reading', async () => {
  // 90 days at 5, then 10 now. Two of the last 30 days have no reading.
  const days: (number | null)[] = Array(90).fill(5)
  days[70] = days[88] = null
  openTable({
    subnets: [
      {
        netuid: 7,
        name: 'Charted',
        figures: { alpha_price: ok(10), pool_tao: ok(4) },
        series: { daily: { alpha_price: days, pool_tao: Array(90).fill(null) } },
      },
    ],
  })

  const charted = await row('Charted')
  const [older, recent] = lines(charted.getByRole('img', { name: 'Price, 30 days' }))
  // 30 days and now are 31 points, less the 2 missing, plus the one both lines share.
  expect(older.length + recent.length).toBe(31 - 2 + 1)
  expect(older[0]).toBe('1.0,28.0')
  expect(older.at(-1)).toBe(recent[0])
  expect(recent.at(-1)).toBe('95.0,2.0')
  // The pool has one value only, which makes no line.
  expect(charted.queryByRole('img', { name: 'Pool, 30 days' })).toBeNull()
})

const marks = () => screen.queryAllByRole('link', { name: /, SN\d+, / })
const mark = (name: string) => screen.findByRole('link', { name: new RegExp(`^${name}, `) })
const mover = (netuid: number, name: string, change_30d: number | null, change_7d: number, rest = {}) => ({
  netuid,
  name,
  figures: { pool_tao: ok(1000 - netuid), change_30d: ok(change_30d as number), change_7d: ok(change_7d), ...rest },
})

test('the Screener opens on the Market map, with each subnet linked to its page', async () => {
  serve(passJson)
  render(<App />)

  const chutes = await mark('Chutes')
  expect(chutes.getAttribute('href')).toBe('/sn/64')
  expect(marks()).toHaveLength(128)
  expect(screen.getByText('15 subnets without both changes not placed')).toBeTruthy()
  expect(screen.queryByRole('table')).toBeNull()
  expect(screen.getByRole('link', { name: 'All subnets' }).getAttribute('href')).toBe('/?view=all')
})

test('a mark is in the quadrant its two changes give', async () => {
  serve({ subnets: [mover(1, 'A', -9, 4), mover(2, 'B', 9, 4), mover(3, 'C', 9, -4), mover(4, 'D', -9, -4)] })
  render(<App />)

  expect((await mark('A')).getAttribute('aria-label')).toBe('A, SN1, Turning up, 30d −9.0%, 7d +4.0%')
  expect((await mark('B')).getAttribute('aria-label')).toMatch('Strong')
  expect((await mark('C')).getAttribute('aria-label')).toMatch('Turning down')
  expect((await mark('D')).getAttribute('aria-label')).toMatch('Weak')
})

test('a subnet with one change is counted, not placed', async () => {
  serve({ subnets: [mover(1, 'Old', 5, 5), mover(2, 'Young', null, 5)] })
  render(<App />)

  await mark('Old')
  expect(marks()).toHaveLength(1)
  expect(screen.getByText('1 subnet without both changes not placed')).toBeTruthy()
})

/** The dashed lines on the map, as `longs 1`. */
const heldLines = (container: HTMLElement) =>
  [...container.querySelectorAll('.held g')].map((line) => line.getAttribute('data-netuid'))
const spot = (container: HTMLElement, netuid: number) => {
  const end = container.querySelector(`[data-netuid="${netuid}"] circle`)!
  return ['cx', 'cy'].map((name) => Number(end.getAttribute(name)))
}
const placeOf = (element: Element) =>
  element.closest('g')!.getAttribute('transform')!.match(/[\d.]+/g)!.map(Number)

test('pointing at a subnet draws a line to where it would sit without leverage of 5% or more', async () => {
  const leverage = (premium: number, discount: number, out30 = 0, out7 = 0) => ({
    long_held_premium: ok(premium),
    short_held_discount: ok(discount),
    change_30d_longs_out: ok(out30),
    change_7d_longs_out: ok(out7),
  })
  serve({
    subnets: [
      // The longs of A take it exactly to where B is.
      mover(1, 'A', 20, 15, leverage(5, 0, 10, 4)),
      mover(2, 'B', 10, 4, leverage(4.9, 4.9, 10, 4)),
      // The shorts of C keep it from where D is: 0.9 * 1.1 = 0.99 and 0.8 * 1.1 = 0.88.
      mover(3, 'C', -10, -20, leverage(0, 10, -10, -20)),
      mover(4, 'D', -1, -12, leverage(0, 0, -1, -12)),
    ],
  })
  const { container } = render(<App />)

  const near = (a: number[], b: number[]) => a.forEach((value, i) => expect(value).toBeCloseTo(b[i], 0))
  const [a, b, c] = [await mark('A'), await mark('B'), await mark('C')]
  expect(heldLines(container)).toEqual([])
  expect(screen.getByText('A line runs from the subnet you point at to its place without its longs or without its shorts')).toBeTruthy()
  expect(a.getAttribute('aria-label')).toBe('A, SN1, Strong, 30d +20.0%, 7d +15.0%, Longs hold the price up 5.0%')
  fireEvent.focusIn(a)
  expect(container.querySelector('.tip')?.textContent).toContain('Longs hold the price up 5.0%')
  expect(heldLines(container)).toEqual(['1'])
  near(spot(container, 1), placeOf(b))
  fireEvent.focusOut(a)
  expect(heldLines(container)).toEqual([])
  fireEvent.focusIn(c)
  expect(container.querySelector('.tip')?.textContent).toContain('Shorts hold the price down 10.0%')
  expect(heldLines(container)).toEqual(['3'])
  near(spot(container, 3), placeOf(await mark('D')))
  fireEvent.focusOut(c)

  fireEvent.pointerEnter(a, { pointerType: 'mouse' })
  await waitFor(() => expect(heldLines(container)).toEqual(['1']))
  fireEvent.pointerLeave(a, { pointerType: 'mouse' })
  await waitFor(() => expect(heldLines(container)).toEqual([]))
})

test.each([
  ['/?up=flow', { net_flow_7d: ok(3), change_30d_longs_out: ok(1), change_7d_longs_out: ok(1) }],
  ['/', { change_30d_longs_out: ok(null as unknown as number) }],
])('%s with no other place to draw still says what longs hold', async (path, rest) => {
  visit(path)
  serve({ subnets: [mover(1, 'A', 9, 7, { long_held_premium: { value: 12, status: 'stale' }, ...rest })] })
  const { container } = render(<App />)

  fireEvent.focusIn(await mark('A'))
  expect(container.querySelector('.tip')?.textContent).toContain('Longs hold the price up 12.0% stale')
  expect(heldLines(container)).toEqual([])
  expect(screen.queryByText(/^A line runs/)).toBeNull()
})

test('the longs-out axis moves both changes, and the line runs back to the price', async () => {
  visit('/?up=longsout')
  const out = { long_held_premium: ok(12), change_30d_longs_out: ok(-3), change_7d_longs_out: ok(-6) }
  serve({ subnets: [mover(1, 'A', 9, 7, out), mover(2, 'B', 9, 7, { change_30d_longs_out: ok(9), change_7d_longs_out: ok(7) })] })
  const { container } = render(<App />)

  expect((await axis('7d longs out')).checked).toBe(true)
  expect((await mark('A')).getAttribute('aria-label')).toBe('A, SN1, Weak, 30d longs out −3.0%, 7d longs out −6.0%, Longs hold the price up 12.0%')
  fireEvent.focusIn(await mark('A'))
  expect(heldLines(container)).toEqual(['1'])
  expect(screen.getByText('A line runs from the subnet you point at to its place with its longs')).toBeTruthy()
  expect(screen.getByText('30d longs out →')).toBeTruthy()
  spot(container, 1).forEach((value, i) => expect(value).toBeCloseTo(placeOf(container.querySelector('[href="/sn/2"]')!)[i], 0))
})

test('focus names a mark, with the status of a figure that is not ok', async () => {
  const change_7d = { value: 4, status: 'stale', reason: 'The last pass is over an hour old.' }
  serve({ subnets: [mover(1, 'Named', -9, 0, { change_7d })] })
  const { container } = render(<App />)

  fireEvent.focusIn(await mark('Named'))
  expect(container.querySelector('.tip')?.textContent).toBe('SN1 NamedTurning up30d −9.0%7d +4.0%stale')
  fireEvent.focusOut(await mark('Named'))
  expect(container.querySelector('.tip')).toBeNull()
})

const axis = (name: string) => screen.findByRole<HTMLInputElement>('radio', { name })

test('the up axis is 7d price by default, and a choice moves the marks and stays in the URL', async () => {
  serve({ subnets: [mover(1, 'Bought', -9, -4, { net_flow_7d: ok(6) })] })
  render(<App />)

  expect((await axis('7d price')).checked).toBe(true)
  expect((await mark('Bought')).getAttribute('aria-label')).toMatch('Weak')
  fireEvent.click(await axis('Net flow 7d'))
  expect(location.search).toBe('?up=flow')
  expect(screen.getByRole('link', { name: 'All subnets' }).getAttribute('href')).toBe('/?up=flow&view=all')
  expect((await mark('Bought')).getAttribute('aria-label')).toBe('Bought, SN1, Turning up, 30d −9.0%, Net flow 7d +6.0%')

  cleanup()
  render(<App />)
  expect((await axis('Net flow 7d')).checked).toBe(true)
  fireEvent.click(await axis('7d price'))
  expect(location.search).toBe('')
})

test.each(['/?up=flow', '/?up=toString'])('%s shows 7d price when the pass has no figures for it', async (path) => {
  visit(path)
  const subnets = passJson.subnets.map(({ figures, ...rest }) => ({ ...rest, figures: { ...figures, net_flow_7d: undefined } }))
  serve({ ...passJson, subnets })
  render(<App />)

  expect((await axis('7d price')).checked).toBe(true)
  expect((await axis('Net flow 7d')).disabled).toBe(true)
  await mark('Chutes')
  expect(marks()).toHaveLength(128)
})

/** The value beside a label in the Subnet view. */
const fact = (label: string) => screen.getByText(label, { selector: 'dt' }).nextElementSibling?.textContent

test('a cold load of /sn/64 shows the subnet and leaves the focus alone', async () => {
  visit('/sn/64')
  serve(passJson)
  render(<App />)

  expect((await screen.findByRole('heading', { level: 2 })).textContent).toBe('SN64 Chutes')
  expect(fact('Quadrant')).toBe('Weak')
  expect(fact('Registered')).toBe('2024-12-21 block 4,531,295')
  expect(fact('7d change')).toBe('−2.4%')
  expect(fact('Pool TAO')).toBe('179,119')
  expect(fact('Long-held premium')).toBe('4.7%')
  expect(fact('Flow rank')).toBe('117')
  expect(fact('Gate multiplier')).toBe('1.00')
  expect(fact('Sell supply, a day')).toBe('0.18%')
  expect(fact('Chain buys, a day')).toBe('0.11%')
  expect(fact('Buy depth, TAO')).toBe('447.46')
  expect(fact('Sell depth, TAO')).toBe('448.36')
  expect(fact('Locked')).toBe('32.3%')
  expect(fact('Prune rank')).toBe('114')
  expect(fact('Immune')).toBe('No')
  expect(fact('Owner exit drop')).toBe('3.1%')
  expect(fact('Owner locked share')).toBe('93.4%')
  expect(screen.getByRole('heading', { level: 4 }).textContent).toBe("Owner's alpha 784,432")
  expect(fact('Free alpha, of the pool')).toBe('1.6%')
  expect(fact('Lock type')).toBe('Perpetual')
  expect(fact('Auto-lock')).toBe('on')
  expect(fact('Unlocks in 30 days')).toBe('0.00%')
  expect(fact('Owner holds a buying long')).toBe('No')
  expect(screen.getByRole('img', { name: /^Owner's alpha, 7d/ })).toBeTruthy()
  expect(screen.getByRole('button', { name: /^Blank: .*This figure starts on 2027-01-14\.$/ })).toBeTruthy()
  expect(fact('7d change, longs out')).toBe('−7.0%')
  expect(fact('Long cap used')).toBe('23.9%')
  expect(fact('Short rate, a year')).toBe('29.0%')
  expect(fact('Largest long holder')).toBe('100.0%')
  expect(document.activeElement).toBe(document.body)
  expect(screen.getByRole('link', { name: /Back/ }).getAttribute('href')).toBe('/')
})

test('opening a mark moves the focus to Back, which leads to where the viewer was', async () => {
  visit('/?up=price')
  serve(passJson)
  render(<App />)

  fireEvent.click(await mark('Chutes'))
  expect(location.pathname).toBe('/sn/64')
  const back = screen.getByRole('link', { name: /Back/ })
  expect(document.activeElement).toBe(back)
  fireEvent.click(back)
  await waitFor(() => expect(location.pathname + location.search).toBe('/?up=price'))
  expect(await mark('Chutes')).toBeTruthy()

  // The browser's own back is not a link in the app.
  act(() => {
    history.replaceState(null, '', '/sn/64')
    dispatchEvent(new PopStateEvent('popstate'))
  })
  expect(screen.getByRole('heading', { level: 2 })).toBeTruthy()
  expect(document.activeElement).toBe(document.body)
})

test('a click that asks for a new tab is left to the browser', async () => {
  serve(passJson)
  render(<App />)

  const chutes = await mark('Chutes')
  // Stops jsdom from trying to load the page.
  window.addEventListener('click', (event) => event.preventDefault(), { once: true })
  fireEvent.click(chutes, { ctrlKey: true })
  expect(location.pathname).toBe('/')
})

test('the price chart switches between 7 days by the hour and 90 days by the day', async () => {
  visit('/sn/7')
  const hourly = Array.from({ length: 168 }, (_, i) => new Date(Date.UTC(2026, 11, 16, 20 + i)).toISOString())
  const daily = Array.from({ length: 90 }, (_, i) => new Date(Date.UTC(2026, 8, 25 + i)).toISOString())
  const series = (length: number) => ({ alpha_price: Array(length).fill(5), pool_tao: Array(length).fill(null) })
  serve({
    pass: { time: '2026-12-23T18:59:24Z' },
    times: { hourly, daily },
    subnets: [{ netuid: 7, name: 'Charted', figures: { alpha_price: ok(10) }, series: { hourly: series(168), daily: series(90) } }],
  })
  render(<App />)

  const count = async (name: RegExp) => lines(await screen.findByRole('img', { name }))[0].length
  expect(await count(/^Alpha price, 7d, from 5.00000 to 10.00000/)).toBe(168 + 1)
  fireEvent.click(screen.getByRole('radio', { name: '90d' }))
  expect(await count(/^Alpha price, 90d/)).toBe(90 + 1)
  expect(screen.getByText('Pool TAO, 90d: no history yet.')).toBeTruthy()
})

test('an unused netuid says that there is no such subnet', async () => {
  visit('/sn/999')
  serve(passJson)
  render(<App />)

  expect(await screen.findByText(/No subnet has netuid 999/)).toBeTruthy()
  expect(screen.getByRole('link', { name: /Back/ })).toBeTruthy()
})

test('a subnet with no figures renders blank, not an error', async () => {
  visit('/sn/7')
  serve({ subnets: [{ netuid: 7 }] })
  render(<App />)

  expect((await screen.findByRole('heading', { level: 2 })).textContent).toBe('SN7 ')
  expect(fact('Registered')).toBe('')
  expect(document.body.textContent).not.toMatch(/undefined|NaN|null|Invalid/)
})

test('a pass with no time still draws its charts', async () => {
  visit('/sn/64')
  serve({ ...passJson, pass: undefined })
  render(<App />)

  const [line] = lines(await screen.findByRole('img', { name: /^Alpha price, 7d/ }))
  expect(line.length).toBeGreaterThan(2)
  expect(line.join()).not.toMatch('NaN')
})

test('the Network menu says when there was no Cross-check, and an older pass JSON has no note', async () => {
  serve({ ...passJson, pass: { ...passJson.pass, cross_checked: null } })
  render(<App />)
  expect((await network()).getByText('Not cross-checked with TaoStats yet')).toBeTruthy()

  cleanup()
  serve({ ...passJson, pass: { ...passJson.pass, cross_checked: undefined } })
  render(<App />)
  await network()
  expect(screen.queryByText(/cross-checked/i)).toBeNull()
})

test('a chain estimate has a mark that says so, and a value from TaoStats has none', async () => {
  const reason = 'This is a chain estimate. TaoStats has no value from the last 24 hours.'
  const estimate = { value: 98.2, status: 'ok', reason }
  const subnets = passJson.subnets.map((one) =>
    one.netuid === 64 ? { ...one, figures: { ...one.figures, liquidation_ratio: estimate } } : one,
  )
  visit('/sn/64')
  serve({ ...passJson, subnets })
  render(<App />)
  const ratio = (await screen.findByText('98.2%')).parentElement!
  expect(within(ratio).getByRole('button', { name: reason }).textContent).toContain('≈')
  expect(within(screen.getByText('328.77').parentElement!).queryByRole('button')).toBeNull()
})

test('a figure that TaoStats disagrees on keeps its value and says what TaoStats has', async () => {
  const reason = 'TaoStats has 5 for Pool TAO at block 9,794,366. The chain has 179,118.600972147.'
  const subnets = passJson.subnets.map((one) =>
    one.netuid === 64
      ? { ...one, figures: { ...one.figures, pool_tao: { ...one.figures.pool_tao, status: 'mismatch', reason } } }
      : one,
  )
  openTable({ ...passJson, subnets })
  const chutes = await row('Chutes')
  expect(chutes.getByText('179,119')).toBeTruthy()
  expect(chutes.getByRole('button', { name: `Mismatch: ${reason}` })).toBeTruthy()
})
