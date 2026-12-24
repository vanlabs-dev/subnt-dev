import { defineConfig } from '@playwright/test'

// The three approved widths (DESIGN.md). Run through scripts/screens.sh: fonts render
// differently outside its image.
const widths = { 390: 844, 820: 1180, 1440: 900 }

export default defineConfig({
  testDir: 'screens',
  testMatch: '*.screen.ts',
  snapshotPathTemplate: '{testDir}/{arg}-{projectName}{ext}',
  forbidOnly: !!process.env.CI,
  fullyParallel: true,
  use: { baseURL: 'http://localhost:4173' },
  projects: Object.entries(widths).map(([width, height]) => ({
    name: width,
    use: { viewport: { width: Number(width), height } },
  })),
  webServer: {
    command: 'npm run build && npm run preview -- --port 4173 --strictPort',
    url: 'http://localhost:4173',
  },
})
