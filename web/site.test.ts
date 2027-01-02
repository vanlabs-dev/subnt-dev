// What Vercel and a link preview read, outside the app.
import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import vercel from './vercel.json' with { type: 'json' }

const head = new DOMParser().parseFromString(readFileSync('index.html', 'utf8'), 'text/html').head
const meta = (name: string) => head.querySelector(`meta[property="${name}"], meta[name="${name}"]`)?.getAttribute('content')

test('a posted link has a large preview card, whose image is there in the size it says', () => {
  expect(meta('twitter:card')).toBe('summary_large_image')
  const image = new URL(meta('og:image')!)
  expect(image.origin).toBe('https://subnt.dev')
  const png = readFileSync(`public${image.pathname}`)
  expect([meta('og:image:width'), meta('og:image:height')]).toEqual(['1200', '630'])
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630])
})

test('the page description is the line on the card', () => {
  const line = 'What changed on Bittensor subnets in the last 24 hours'
  expect(meta('description')).toBe(line)
  expect(meta('og:description')).toBe(line)
  // The card is an image, so its alt text says what is written on it.
  expect(meta('og:image:alt')).toContain(`"${line}"`)
})

test('the favicon is a black square with a centred red square at half its width', () => {
  const icon = head.querySelector('link[rel="icon"]')!
  expect(icon.getAttribute('type')).toBe('image/svg+xml')
  const svg = new DOMParser().parseFromString(readFileSync(`public${icon.getAttribute('href')}`, 'utf8'), 'image/svg+xml').documentElement
  expect(svg.getAttribute('viewBox')).toBe('0 0 32 32')
  const squares = [...svg.children].map((square) => Object.fromEntries([...square.attributes].map(({ name, value }) => [name, value])))
  expect(squares).toEqual([
    { width: '32', height: '32', fill: '#000000' },
    { x: '8', y: '8', width: '16', height: '16', fill: '#e5342b' },
  ])
})

test('only the address of a subnet is rewritten to the app', () => {
  expect(vercel.rewrites).toEqual([{ source: '/sn/:netuid(\\d+)', destination: '/index.html' }])
})
