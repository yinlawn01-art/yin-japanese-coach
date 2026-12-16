import { useState, type PointerEvent } from 'react'
import { downloadBlob, mimeForDocument, openBlobInTab, reviveBlob } from './files.ts'
import type { TravelDocument } from './types.ts'

function stopTap(e: PointerEvent) {
  e.stopPropagation()
}

export default function FileFallback({
  doc,
  reason,
}: {
  doc: TravelDocument
  reason: 'office' | 'broken'
}) {
  const [busy, setBusy] = useState<'open' | 'download' | null>(null)
  const [error, setError] = useState<string | null>(null)

  const copy = async () => {
    const mime = mimeForDocument(doc.kind, doc.fileName, doc.mimeType)
    return reviveBlob(doc.blob, mime)
  }

  const onOpen = async () => {
    setError(null)
    setBusy('open')
    try {
      const blob = await copy()
      openBlobInTab(blob, blob.type)
    } catch {
      setError('Could not open that file.')
    } finally {
      setBusy(null)
    }
  }

  const onDownload = async () => {
    setError(null)
    setBusy('download')
    try {
      const blob = await copy()
      downloadBlob(doc.fileName, blob, blob.type)
    } catch {
      setError('Could not download that file.')
    } finally {
      setBusy(null)
    }
  }

  const kindLabel = doc.kind === 'excel' ? 'spreadsheet' : doc.kind === 'word' ? 'document' : 'file'

  return (
    <div
      className="office-fallback"
      onPointerDown={stopTap}
      onPointerMove={stopTap}
      onPointerUp={stopTap}
      onClick={(e) => e.stopPropagation()}
    >
      <strong>{doc.label}</strong>
      <p className="fallback-file">{doc.fileName}</p>
      <p>
        {reason === 'office'
          ? `This ${kindLabel} can’t display in the wallet. Open or download it to view.`
          : 'This preview couldn’t load. Open or download the file instead.'}
      </p>
      <div className="fallback-actions">
        <button type="button" className="action" onClick={() => void onOpen()} disabled={busy !== null}>
          {busy === 'open' ? 'Opening…' : 'Open'}
        </button>
        <button type="button" className="action" onClick={() => void onDownload()} disabled={busy !== null}>
          {busy === 'download' ? 'Saving…' : 'Download'}
        </button>
      </div>
      {error ? <p className="fallback-error">{error}</p> : null}
      <p className="fallback-hint">Tap outside this card to go back.</p>
    </div>
  )
}
