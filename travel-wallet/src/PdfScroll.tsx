import { useEffect, useRef, useState } from 'react'

export default function PdfScroll({ blob }: { blob: Blob }) {
  const hostRef = useRef<HTMLDivElement>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    let cancelled = false
    let destroyTask: (() => Promise<unknown>) | null = null
    host.replaceChildren()
    setStatus('loading')

    void (async () => {
      const pdfjs = await import('pdfjs-dist')
      const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
      pdfjs.GlobalWorkerOptions.workerSrc = worker.default
      const data = new Uint8Array(await blob.arrayBuffer())
      const loadingTask = pdfjs.getDocument({ data })
      destroyTask = () => loadingTask.destroy()
      const doc = await loadingTask.promise
      if (cancelled) {
        await loadingTask.destroy()
        return
      }
      const cssWidth = host.clientWidth || Math.min(window.innerWidth, 430)
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      for (let i = 1; i <= doc.numPages; i++) {
        const page = await doc.getPage(i)
        if (cancelled) return
        const unscaled = page.getViewport({ scale: 1 })
        const viewport = page.getViewport({ scale: (cssWidth / unscaled.width) * dpr })
        const canvas = document.createElement('canvas')
        canvas.width = Math.max(1, Math.floor(viewport.width))
        canvas.height = Math.max(1, Math.floor(viewport.height))
        canvas.className = 'pdf-page'
        const ctx = canvas.getContext('2d', { alpha: false })
        if (!ctx) throw new Error('canvas')
        host.appendChild(canvas)
        await page.render({ canvas, canvasContext: ctx, viewport }).promise
        page.cleanup()
      }
      if (!cancelled) setStatus('ready')
    })().catch(() => {
      if (!cancelled) setStatus('error')
    })

    return () => {
      cancelled = true
      host.replaceChildren()
      void destroyTask?.()
    }
  }, [blob])

  return (
    <div className="preview-full-scroll" data-pdf-status={status}>
      {status === 'loading' && <p className="glyph">Loading preview…</p>}
      {status === 'error' && (
        <div className="office-fallback">
          <strong>Preview unavailable</strong>
          <p>This PDF can’t preview here. Tap anywhere to go back.</p>
        </div>
      )}
      <div ref={hostRef} className="pdf-pages" />
    </div>
  )
}
