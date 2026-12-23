import { createReadStream, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import type { Connect, Plugin } from 'vite'
import { defineConfig } from 'vitest/config'

const passFile = fileURLToPath(new URL('../data/pass.json', import.meta.url))

// Serves the collector's last local pass at the app's default data URL, in dev and preview only.
const servePass: Connect.NextHandleFunction = (_request, response) => {
  if (!existsSync(passFile)) {
    response.statusCode = 404
    response.end()
    return
  }
  response.setHeader('Content-Type', 'application/json')
  createReadStream(passFile).pipe(response)
}

const localPass: Plugin = {
  name: 'local-pass',
  configureServer: (server) => void server.middlewares.use('/pass.json', servePass),
  configurePreviewServer: (server) => void server.middlewares.use('/pass.json', servePass),
}

export default defineConfig({
  plugins: [react(), localPass],
  test: { environment: 'jsdom' },
})
