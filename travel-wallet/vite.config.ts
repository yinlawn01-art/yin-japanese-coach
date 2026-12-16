import { readdirSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig, type PreviewServer, type ViteDevServer } from 'vite'

const distDir = fileURLToPath(new URL('./dist', import.meta.url))

function rewriteWidget(req: { url?: string }) {
  const raw = req.url ?? ''
  const q = raw.indexOf('?')
  const path = q >= 0 ? raw.slice(0, q) : raw
  const search = q >= 0 ? raw.slice(q) : ''
  if (path === '/widget' || path === '/widget/') {
    req.url = `/widget.html${search}`
  }
}

function widgetFallback() {
  const attach = (server: ViteDevServer | PreviewServer) => {
    server.middlewares.use((req, _res, next) => {
      rewriteWidget(req)
      next()
    })
  }
  return {
    name: 'widget-fallback',
    configureServer(server: ViteDevServer) {
      attach(server)
    },
    configurePreviewServer(server: PreviewServer) {
      attach(server)
    },
  }
}

function listPrecache(dir: string, base = dir): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) {
      out.push(...listPrecache(full, base))
      continue
    }
    if (entry.name === 'sw.js' || entry.name.endsWith('.map')) continue
    out.push(`/${relative(base, full).split('\\').join('/')}`)
  }
  return out
}

function serviceWorkerSource(cacheName: string, precache: string[]): string {
  return `const CACHE = ${JSON.stringify(cacheName)}
const PRECACHE = ${JSON.stringify(precache, null, 2)}

function shellFor(url) {
  const path = new URL(url, self.location.origin).pathname.replace(/\\/+$/, '') || '/'
  if (path === '/widget' || path.endsWith('/widget.html')) return '/widget.html'
  return '/index.html'
}

async function fromCache(cache, request, path) {
  return (
    (await cache.match(request, { ignoreSearch: true })) ||
    (await cache.match(path, { ignoreSearch: true }))
  )
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE)
    const unique = [...new Set(PRECACHE)]
    await Promise.all(
      unique.map(async (url) => {
        const res = await fetch(url, { cache: 'reload' })
        if (!res.ok) throw new Error('precache failed ' + url + ' ' + res.status)
        await cache.put(url, res)
      }),
    )
    const index = await cache.match('/index.html')
    if (index) await cache.put('/', index.clone())
    const widget = await cache.match('/widget.html')
    if (widget) {
      await cache.put('/widget', widget.clone())
      await cache.put('/widget/', widget.clone())
    }
    await self.skipWaiting()
  })())
})

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys()
    await Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)))
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== self.location.origin) return

  event.respondWith((async () => {
    const cache = await caches.open(CACHE)
    const navigating = req.mode === 'navigate' || req.destination === 'document'
    if (navigating) {
      const cachedShell = await fromCache(cache, req, shellFor(url.href))
      if (cachedShell) return cachedShell
    }
    const cached = await fromCache(cache, req, url.pathname)
    if (cached) return cached
    try {
      const res = await fetch(req)
      if (res.ok) {
        await cache.put(url.pathname, res.clone())
        await cache.put(req, res.clone())
      }
      return res
    } catch (err) {
      if (navigating) {
        const fallback = await fromCache(cache, req, shellFor(url.href))
        if (fallback) return fallback
      }
      throw err
    }
  })())
})
`
}

function writeServiceWorker() {
  return {
    name: 'write-service-worker',
    apply: 'build' as const,
    closeBundle() {
      const precache = listPrecache(distDir)
      const cacheName = `travel-wallet-${precache.length}-${Date.now().toString(36)}`
      writeFileSync(join(distDir, 'sw.js'), serviceWorkerSource(cacheName, precache))
    },
  }
}

export default defineConfig({
  plugins: [react(), widgetFallback(), writeServiceWorker()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
  },
  preview: {
    host: '127.0.0.1',
    port: 4173,
    strictPort: true,
  },
  build: {
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        widget: fileURLToPath(new URL('./widget.html', import.meta.url)),
      },
    },
  },
})
