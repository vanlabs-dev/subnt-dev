import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import App from './App.tsx'
import passJson from './fixtures/pass.json'

/** The frame that a flight asked for. */
let frame: FrameRequestCallback | undefined
const draw = (now: number) => {
  const run = frame
  frame = undefined
  run?.(now)
}
const asked = () => waitFor(() => expect(frame).toBeDefined())

beforeEach(() => {
  frame = undefined
  // jsdom does no layout, so the map gets a fixed size.
  vi.stubGlobal('ResizeObserver', class {
    report: (entries: unknown[]) => void
    constructor(report: (entries: unknown[]) => void) {
      this.report = report
    }
    observe() {
      this.report([{ contentRect: { width: 1200, height: 700 } }])
    }
    disconnect() {}
  })
  vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) => {
    frame = run
    return 1
  })
  vi.stubGlobal('cancelAnimationFrame', () => (frame = undefined))
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify(passJson)))
  localStorage.setItem('watchlist', JSON.stringify([{ netuid: 3 }, { netuid: 64 }]))
  // The list was read when the page loaded.
  dispatchEvent(new StorageEvent('storage', { key: 'watchlist' }))
  history.replaceState(null, '', '/?list=Watchlist')
})

afterEach(() => {
  cleanup()
  localStorage.clear()
  vi.unstubAllGlobals()
})

test('the map returns to where it was when a new flight starts on the last frame of the way back', async () => {
  render(<App />)
  const item = async (name: string) => (await screen.findByRole('button', { name: `Watch ${name}` })).closest('li')!
  const [teutonic, chutes] = [await item('Teutonic'), await item('Chutes')]
  const place = () => screen.getByRole('link', { name: /^Teutonic, / }).closest('g')!.getAttribute('transform')
  const home = place()

  fireEvent.pointerEnter(teutonic, { pointerType: 'mouse' })
  await asked()
  draw(0)
  draw(1000)
  await waitFor(() => expect(place()).not.toBe(home))
  fireEvent.pointerLeave(teutonic)
  await asked()
  draw(2000)
  draw(2420)
  const near = place()
  await waitFor(() => expect(place()).not.toBe(near))

  // The map knows of the new item, but its flight has not started: the last frame comes first.
  const last = new Promise<void>((done) => {
    const seen = new MutationObserver(() => {
      if (!document.querySelector('.tip')?.textContent?.includes('Chutes')) return
      seen.disconnect()
      draw(3000)
      done()
    })
    seen.observe(document.body, { subtree: true, childList: true, characterData: true })
  })
  fireEvent.pointerEnter(chutes, { pointerType: 'mouse' })
  await last
  await asked()
  draw(4000)
  draw(5000)
  fireEvent.pointerLeave(chutes)
  await asked()
  draw(6000)
  draw(7000)
  await waitFor(() => expect(place()).toBe(home))
})
