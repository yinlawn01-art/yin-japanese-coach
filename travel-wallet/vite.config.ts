import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig, type PreviewServer, type ViteDevServer } from 'vite'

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

export default defineConfig({
  plugins: [react(), widgetFallback()],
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
