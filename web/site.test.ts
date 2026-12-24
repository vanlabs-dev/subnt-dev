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
  expect([png.readUInt32BE(16), png.readUInt32BE(20)].map(String)).toEqual([meta('og:image:width'), meta('og:image:height')])
})

test('only the address of a subnet is rewritten to the app', () => {
  expect(vercel.rewrites).toEqual([{ source: '/sn/:netuid(\\d+)', destination: '/index.html' }])
})
