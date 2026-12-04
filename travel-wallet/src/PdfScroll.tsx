import { useEffect, useRef, useState } from 'react'
import { mimeForDocument, readArrayBuffer, reviveBlob } from './files.ts'

const CANVAS_MAX = 4096

async function waitWidth(el: HTMLElement): Promise<number> {
  if (el.clientWidth > 0) return el.clientWidth
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
  return el.clientWidth || Math.min(window.innerWidth, 430)
}

async function openPdf(data: Uint8Array) {
  const pdfjs = await import('pdfjs-dist')
  await import('pdfjs-dist/build/pdf.worker.min.mjs')
  const loadingTask = pdfjs.getDocument({
    data: data.slice(),
    disableAutoFetch: true,
    disableStream: true,
    disableRange: true,
    disableFontFace: true,
    enableXfa: false,
    pdfBug: false,
    useSystemFonts: false,
    useWasm: false,
    useWorkerFetch: false,
    isEvalSupported: false,
  } as Parameters<typeof pdfjs.getDocument>[0])
  return { doc: await loadingTask.promise, destroy: () => loadingTask.destroy() }
}

export default function PdfScroll({
  blob,
  mimeType,
  onError,
}: {
  blob: Blob
  mimeType?: string
  onError?: () => void
}) {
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
      const mime = mimeForDocument('pdf', 'document.pdf', mimeType || blob.type)
      const revived = await reviveBlob(blob, mime)
      const bytes = new Uint8Array(await readArrayBuffer(revived))
      if (bytes.byteLength === 0) throw new Error('empty pdf')
      if (cancelled) return
      const { doc, destroy } = await openPdf(bytes)
      destroyTask = () => destroy()
      if (cancelled) {
        await destroy()
        return
      }
      const cssWidth = await waitWidth(host)
      if (cancelled) return
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      for (let i = 1; i <= doc.numPages; i++) {
        const page = await doc.getPage(i)
        if (cancelled) return
        const unscaled = page.getViewport({ scale: 1 })
        const fit = cssWidth / Math.max(1, unscaled.width)
        const scale = Math.min(
          fit * dpr,
          CANVAS_MAX / Math.max(1, unscaled.width),
          CANVAS_MAX / Math.max(1, unscaled.height),
        )
        const viewport = page.getViewport({ scale: Math.max(0.25, scale) })
        const canvas = document.createElement('canvas')
        canvas.width = Math.max(1, Math.floor(viewport.width))
        canvas.height = Math.max(1, Math.floor(viewport.height))
        canvas.className = 'pdf-page'
        const ctx = canvas.getContext('2d', { alpha: false })
        if (!ctx) throw new Error('canvas')
        host.appendChild(canvas)
        if (i === 1) setStatus('ready')
        await page.render({ canvas, canvasContext: ctx, viewport }).promise
        page.cleanup()
      }
      if (!cancelled) setStatus('ready')
    })().catch(() => {
      if (!cancelled) {
        setStatus('error')
        onError?.()
      }
    })

    return () => {
      cancelled = true
      host.replaceChildren()
      void destroyTask?.()
    }
  }, [blob, mimeType, onError])

  return (
    <div className="preview-full-scroll" data-pdf-status={status}>
      {status === 'loading' && <p className="glyph">Loading preview…</p>}
      <div ref={hostRef} className="pdf-pages" />
    </div>
  )
}
