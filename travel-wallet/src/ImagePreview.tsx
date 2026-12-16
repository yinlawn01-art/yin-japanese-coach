import { useEffect, useState } from 'react'
import { mimeForDocument, reviveBlob } from './files.ts'
import type { TravelDocument } from './types.ts'

function probeImage(url: string): Promise<boolean> {
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => resolve(img.naturalWidth > 0)
    img.onerror = () => resolve(false)
    img.src = url
  })
}

async function bitmapUrl(blob: Blob, keep: (url: string) => string): Promise<string | null> {
  try {
    const bitmap = await createImageBitmap(blob)
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, bitmap.width)
    canvas.height = Math.max(1, bitmap.height)
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      bitmap.close()
      return null
    }
    ctx.drawImage(bitmap, 0, 0)
    bitmap.close()
    const out = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.92),
    )
    if (!out) return null
    return keep(URL.createObjectURL(out))
  } catch {
    return null
  }
}

export default function ImagePreview({
  doc,
  onFail,
}: {
  doc: TravelDocument
  onFail: () => void
}) {
  const [src, setSrc] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    const urls: string[] = []
    const keep = (url: string) => {
      urls.push(url)
      return url
    }
    setSrc(null)

    void (async () => {
      const mime = mimeForDocument(doc.kind, doc.fileName, doc.mimeType)
      try {
        const sources = [doc.blob]
        try {
          sources.unshift(await reviveBlob(doc.blob, mime))
        } catch {
          /* use the stored blob as-is */
        }
        for (const candidate of sources) {
          if (candidate.size <= 0) continue
          const typed = candidate.type === mime ? candidate : new Blob([candidate], { type: mime })
          const direct = keep(URL.createObjectURL(typed))
          if (await probeImage(direct)) {
            if (!cancelled) setSrc(direct)
            return
          }
          const viaBitmap = await bitmapUrl(typed, keep)
          if (viaBitmap) {
            if (!cancelled) setSrc(viaBitmap)
            return
          }
        }
        if (!cancelled) onFail()
      } catch {
        if (!cancelled) onFail()
      }
    })()

    return () => {
      cancelled = true
      window.setTimeout(() => {
        for (const url of urls) URL.revokeObjectURL(url)
      }, 2500)
    }
  }, [doc.blob, doc.fileName, doc.kind, doc.mimeType, onFail])

  if (!src) return <p className="glyph">Loading preview…</p>
  return (
    <div className="preview-full-frame">
      <img src={src} alt={doc.label} />
    </div>
  )
}
