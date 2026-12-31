import { createReadStream, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import type { Connect, Plugin } from 'vite'
import { defineConfig } from 'vitest/config'

const data = fileURLToPath(new URL('../data', import.meta.url))

// Serves the collector's last local pass at the app's default data URL, in dev and preview only.
const serveData: Connect.NextHandleFunction = (request, response, next) => {
  const path = request.url?.split('?')[0] ?? ''
  if (path !== '/pass.json' && !/^\/logos\/[0-9a-f]{64}\.png$/.test(path)) return next()
  if (!existsSync(data + path)) {
    response.statusCode = 404
    response.end()
    return
  }
  response.setHeader('Content-Type', path.endsWith('.png') ? 'image/png' : 'application/json')
  createReadStream(data + path).pipe(response)
}

const localData: Plugin = {
  name: 'local-data',
  configureServer: (server) => void server.middlewares.use(serveData),
  configurePreviewServer: (server) => void server.middlewares.use(serveData),
}

export default defineConfig({
  plugins: [react(), localData],
  // PROTOTYPE: node_modules can be a link to the main checkout.
  server: { fs: { strict: false } },
  test: { environment: 'jsdom' },
})
