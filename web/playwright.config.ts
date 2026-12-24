import { defineConfig } from '@playwright/test'

// A phone, a tablet and a desktop. Run through scripts/screens.sh: fonts render
// differently outside its image.
const widths = { 390: 844, 820: 1180, 1440: 900 }

export default defineConfig({
  // The greys of the page are close together. The default of 0.2 takes black for dark grey.
  // Chrome draws the page in tiles, and smooths a ring that crosses two of them a little differently
  // from run to run. That is under 50 pixels.
  expect: { toHaveScreenshot: { threshold: 0.02, maxDiffPixels: 60 } },
  testDir: 'screens',
  testMatch: '*.screen.ts',
  snapshotPathTemplate: '{testDir}/{arg}-{projectName}{ext}',
  forbidOnly: !!process.env.CI,
  fullyParallel: true,
  use: { baseURL: 'http://localhost:4173' },
  projects: Object.entries(widths).map(([width, height]) => ({
    name: width,
    // The narrowest is a phone: a coarse pointer, which gets the phone layout.
    use: { viewport: { width: Number(width), height }, isMobile: width === '390', hasTouch: width === '390' },
  })),
  webServer: {
    command: 'npm run build && npm run preview -- --port 4173 --strictPort',
    url: 'http://localhost:4173',
  },
})
