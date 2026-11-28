import { useCallback, useEffect, useRef, useState, type DragEvent } from 'react'
import { createPortal } from 'react-dom'
import { deleteDocument, isIndexedDbAvailable, listDocuments, putDocument, touchDocument } from './db.ts'
import {
  ACCEPT_ATTR,
  canPreviewInApp,
  cardTone,
  classifyFile,
  downloadBlob,
  formatBytes,
  formatWhen,
  guessLabel,
  makeThumbnail,
  newId,
  openBlobInTab,
  shareDocument,
} from './files.ts'
import OfflineBadge from './OfflineBadge.tsx'
import { LABEL_MAX, LABEL_PRESETS, MAX_DOCUMENTS, type TravelDocument } from './types.ts'
import { useObjectUrl } from './useObjectUrl.ts'

type Toast = { id: number; text: string }
type AddDraft = { file: File; kind: TravelDocument['kind']; label: string }

export default function App() {
  const [ready, setReady] = useState(false)
  const [fatal, setFatal] = useState<string | null>(null)
  const [docs, setDocs] = useState<TravelDocument[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [queue, setQueue] = useState<AddDraft[]>([])
  const [confirmId, setConfirmId] = useState<string | null>(null)
  const [dropping, setDropping] = useState(false)
  const [toast, setToast] = useState<Toast | null>(null)
  const [canShare] = useState(() => typeof navigator.share === 'function')
  const [now, setNow] = useState(() => Date.now())
  const fileRef = useRef<HTMLInputElement>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const dragDepth = useRef(0)
  const [wrapH, setWrapH] = useState(560)

  const selected = docs.find((d) => d.id === selectedId) ?? null
  const remaining = MAX_DOCUMENTS - docs.length
  const full = remaining <= 0

  const showToast = useCallback((text: string) => {
    const id = Date.now()
    setToast({ id, text })
    window.setTimeout(() => {
      setToast((cur) => (cur?.id === id ? null : cur))
    }, 3400)
  }, [])

  const refresh = useCallback(async () => {
    const rows = await listDocuments()
    setDocs(rows)
  }, [])

  useEffect(() => {
    if (!isIndexedDbAvailable()) {
      setFatal('This browser cannot save files on-device. Try Chrome, Safari, or Firefox.')
      return
    }
    let cancelled = false
    listDocuments()
      .then(async (rows) => {
        if (cancelled) return
        if (import.meta.env.DEV) {
          const { resetAndSeedDemo, shouldSeedFromUrl } = await import('./seed.ts')
          if (shouldSeedFromUrl()) {
            const seeded = await resetAndSeedDemo()
            if (!cancelled) {
              setDocs(seeded)
              setReady(true)
            }
            return
          }
        }
        const stale = rows.filter((doc) => doc.label.trim().toLowerCase() === 'photo')
        if (stale.length) {
          await Promise.all(stale.map((doc) => deleteDocument(doc.id)))
        }
        const next = stale.length ? await listDocuments() : rows
        if (!cancelled) {
          setDocs(next)
          setReady(true)
        }
      })
      .catch(() => {
        if (!cancelled) setFatal('Travel Wallet could not open local storage on this device.')
      })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 30_000)
    return () => window.clearInterval(t)
  }, [])

  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const measure = () => setWrapH(el.clientHeight)
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [ready])

  const ingestFiles = useCallback(
    async (list: FileList | File[]) => {
      const files = Array.from(list)
      if (files.length === 0) return
      if (full) {
        showToast('Wallet is full. Remove a document to add another. Maximum 10.')
        return
      }

      const drafts: AddDraft[] = []
      let blocked = false
      for (const file of files) {
        if (docs.length + drafts.length >= MAX_DOCUMENTS) {
          blocked = true
          break
        }
        const classified = classifyFile(file)
        if (!classified.ok) {
          showToast(classified.reason)
          continue
        }
        drafts.push({ file, kind: classified.kind, label: guessLabel(file.name) })
      }

      if (blocked) {
        showToast('Wallet is full. Remove a document to add another. Maximum 10.')
      }
      if (drafts.length) setQueue((q) => [...q, ...drafts])
    },
    [docs.length, full, showToast],
  )

  const onPick = () => {
    if (full) {
      showToast('Wallet is full. Remove a document to add another. Maximum 10.')
      return
    }
    fileRef.current?.click()
  }

  const saveDraft = async (draft: AddDraft) => {
    if (docs.length >= MAX_DOCUMENTS) {
      showToast('Wallet is full. Remove a document to add another. Maximum 10.')
      setQueue([])
      return
    }
    const mimeType = draft.file.type || fallbackMime(draft.kind, draft.file.name)
    const blob =
      draft.file.type === mimeType ? draft.file : new Blob([draft.file], { type: mimeType })
    const thumbnail = await makeThumbnail(draft.file, draft.kind)
    const doc: TravelDocument = {
      id: newId(),
      label: draft.label.trim() || 'Document',
      fileName: draft.file.name,
      mimeType,
      kind: draft.kind,
      blob,
      thumbnail,
      addedAt: Date.now(),
      lastUsedAt: Date.now(),
      bytes: draft.file.size,
    }
    try {
      await putDocument(doc)
    } catch {
      showToast('Could not save that file on this device.')
      return
    }
    await refresh()
    setQueue((q) => q.slice(1))
  }

  const rename = async (doc: TravelDocument, label: string) => {
    const next = { ...doc, label: label.trim() || doc.label }
    await putDocument(next)
    setDocs((rows) => rows.map((r) => (r.id === next.id ? next : r)))
  }

  const markUsed = async (id: string) => {
    const next = await touchDocument(id)
    if (next) setDocs((rows) => rows.map((r) => (r.id === id ? next : r)))
  }

  const remove = async (id: string) => {
    await deleteDocument(id)
    setConfirmId(null)
    setSelectedId(null)
    await refresh()
  }

  const emptyCount = Math.max(0, remaining)
  const slotCount = docs.length + emptyCount
  const cardH = 76
  const peek =
    slotCount <= 1
      ? cardH
      : Math.min(70, Math.max(50, Math.floor((wrapH - cardH - 12) / (slotCount - 1))))
  const stackHeight = slotCount <= 1 ? cardH + 8 : (slotCount - 1) * peek + cardH + 8

  const onDragEnter = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    dragDepth.current += 1
    setDropping(true)
  }
  const onDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    e.dataTransfer.dropEffect = 'copy'
  }
  const onDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    dragDepth.current = Math.max(0, dragDepth.current - 1)
    if (dragDepth.current === 0) setDropping(false)
  }
  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    dragDepth.current = 0
    setDropping(false)
    void ingestFiles(e.dataTransfer.files)
  }

  if (fatal) {
    return (
      <div className="fatal">
        <div>
          <h1>Travel Wallet</h1>
          <p>{fatal}</p>
        </div>
      </div>
    )
  }

  if (!ready) {
    return (
      <div className="boot">
        <div>
          <h1>Travel Wallet</h1>
          <p>Opening your pocket…</p>
        </div>
      </div>
    )
  }

  const draft = queue[0] ?? null

  return (
    <div className="stage">
      <div className="desk-mark" aria-hidden="true">
        <small>Carry less</small>
        <span>Ready at the gate.</span>
      </div>

      <div
        className={`billfold${dropping ? ' dropping' : ''}${selected || draft || confirmId ? ' has-sheet' : ''}`}
        onDragEnter={onDragEnter}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
      >
        <div className="billfold-grain" />

        <header className="topbar">
          <div className="brand">
            <small>Travel</small>
            <h1>Wallet</h1>
          </div>
          <div className="topbar-end">
            <OfflineBadge />
            <div className={`slots${full ? ' full' : ''}`} aria-live="polite">
              {docs.length} / {MAX_DOCUMENTS}
            </div>
          </div>
        </header>
        <p className="hint">
          {full
            ? 'Ten documents packed. Remove one to add another.'
            : docs.length === 0
              ? 'Keep passports, IDs, and bookings here — on this phone, no account.'
              : `${remaining} empty slot${remaining === 1 ? '' : 's'} left. Tap a card to pull it out, or the pencil to rename.`}
        </p>

        <div className="stack-wrap" ref={wrapRef}>
          <div className="stack" style={{ height: stackHeight }}>
            {docs.map((doc, index) => (
              <PassCard
                key={doc.id}
                doc={doc}
                now={now}
                offset={index * peek}
                zIndex={index + 1}
                onOpen={() => {
                  setSelectedId(doc.id)
                  void markUsed(doc.id)
                }}
                onRename={(label) => void rename(doc, label)}
              />
            ))}
            {Array.from({ length: emptyCount }, (_, i) => (
              <button
                key={`empty-${i}`}
                type="button"
                className="empty-slot"
                style={{ top: docs.length * peek + i * peek, zIndex: docs.length + i + 1 }}
                onClick={onPick}
              >
                <b>Empty slot</b>
                <span>{docs.length + i + 1} of {MAX_DOCUMENTS}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="dock">
          <button type="button" className="primary" onClick={onPick}>
            {full ? 'Wallet is full' : 'Add document'}
          </button>
          <a className="widget-entry" href="/widget">
            Home screen widget
          </a>
        </div>

        <input
          ref={fileRef}
          className="visually-hidden"
          style={{ display: 'none' }}
          type="file"
          accept={ACCEPT_ATTR}
          multiple
          onChange={(e) => {
            if (e.target.files) void ingestFiles(e.target.files)
            e.target.value = ''
          }}
        />

        {dropping && (
          <div className="drop-veil">
            <div>
              <b>Drop to add</b>
              <span>PDF, Word, Excel, or photos · {remaining} slot{remaining === 1 ? '' : 's'} left</span>
            </div>
          </div>
        )}

        {selected && (
          <DetailSheet
            key={selected.id}
            doc={selected}
            canShare={canShare}
            onClose={() => setSelectedId(null)}
            onRename={(label) => void rename(selected, label)}
            onDownload={async () => {
              downloadBlob(selected.fileName, selected.blob)
              await markUsed(selected.id)
            }}
            onOpenTab={async () => {
              openBlobInTab(selected.blob)
              await markUsed(selected.id)
            }}
            onShare={async () => {
              try {
                await shareDocument(selected.fileName, selected.mimeType, selected.blob, selected.label)
                await markUsed(selected.id)
              } catch (err) {
                if (err instanceof DOMException && err.name === 'AbortError') return
                showToast('Sharing is not available for this file here. Download it instead.')
              }
            }}
            onDelete={() => setConfirmId(selected.id)}
          />
        )}

        {draft && (
          <AddSheet
            key={`${draft.file.name}-${draft.file.size}-${draft.file.lastModified}`}
            draft={draft}
            pending={queue.length}
            remaining={remaining}
            onCancel={() => setQueue([])}
            onSkip={() => setQueue((q) => q.slice(1))}
            onSave={(label) => void saveDraft({ ...draft, label })}
          />
        )}

        {toast && <div className="toast" role="status">{toast.text}</div>}

        {confirmId && (
          <div className="modal-back">
            <div className="modal" role="dialog" aria-labelledby="del-title">
              <h3 id="del-title">Remove this document?</h3>
              <p>It will be deleted from this device. You can add the file again later.</p>
              <div className="modal-actions">
                <button type="button" className="ghost" onClick={() => setConfirmId(null)}>
                  Keep
                </button>
                <button type="button" className="danger" onClick={() => void remove(confirmId)}>
                  Remove
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

function fallbackMime(kind: TravelDocument['kind'], name: string): string {
  if (kind === 'pdf') return 'application/pdf'
  if (kind === 'word') return name.endsWith('.doc') ? 'application/msword' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  if (kind === 'excel') return name.endsWith('.xls') ? 'application/vnd.ms-excel' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  if (name.toLowerCase().endsWith('.png')) return 'image/png'
  if (name.toLowerCase().endsWith('.webp')) return 'image/webp'
  return 'image/jpeg'
}

function PassCard({
  doc,
  now,
  offset,
  zIndex,
  onOpen,
  onRename,
}: {
  doc: TravelDocument
  now: number
  offset: number
  zIndex: number
  onOpen: () => void
  onRename: (label: string) => void
}) {
  const thumbUrl = useObjectUrl(doc.thumbnail)
  const used = doc.lastUsedAt !== doc.addedAt
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(doc.label)

  const commit = () => {
    const next = draft.trim() || doc.label
    setEditing(false)
    setDraft(next)
    if (next !== doc.label) onRename(next)
  }

  return (
    <article
      className={`pass ${cardTone(doc.label)}`}
      style={{ top: offset, zIndex }}
      role="button"
      tabIndex={editing ? -1 : 0}
      onClick={() => {
        if (!editing) onOpen()
      }}
      onKeyDown={(e) => {
        if (editing) return
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onOpen()
        }
      }}
    >
      <div className="pass-head">
        <div className="pass-label-wrap">
          {editing ? (
            <input
              className="pass-rename"
              value={draft}
              aria-label="Document label"
              autoFocus
              maxLength={LABEL_MAX}
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => setDraft(e.target.value.slice(0, LABEL_MAX))}
              onBlur={commit}
              onKeyDown={(e) => {
                e.stopPropagation()
                if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
                if (e.key === 'Escape') {
                  setDraft(doc.label)
                  setEditing(false)
                }
              }}
            />
          ) : (
            <h2 className="pass-label">{doc.label}</h2>
          )}
        </div>
        {!editing && (
          <button
            type="button"
            className="rename-btn"
            aria-label={`Rename ${doc.label}`}
            onClick={(e) => {
              e.stopPropagation()
              setDraft(doc.label)
              setEditing(true)
            }}
          >
            ✎
          </button>
        )}
      </div>
      <div className="pass-meta">
        {used ? 'Used' : 'Added'} {formatWhen(used ? doc.lastUsedAt : doc.addedAt, now)} · {formatBytes(doc.bytes)}
      </div>
      <div className="thumb">
        {thumbUrl ? <img src={thumbUrl} alt="" /> : null}
      </div>
    </article>
  )
}

function DetailSheet({
  doc,
  canShare,
  onClose,
  onRename,
  onDownload,
  onOpenTab,
  onShare,
  onDelete,
}: {
  doc: TravelDocument
  canShare: boolean
  onClose: () => void
  onRename: (label: string) => void
  onDownload: () => void
  onOpenTab: () => void
  onShare: () => void
  onDelete: () => void
}) {
  const previewable = canPreviewInApp(doc.kind)
  const url = useObjectUrl(previewable ? doc.blob : doc.thumbnail)
  const [label, setLabel] = useState(doc.label)
  const [previewFailed, setPreviewFailed] = useState(false)
  const [fullScreen, setFullScreen] = useState(false)
  const canFullScreen = Boolean(previewable && url && !previewFailed)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (fullScreen) {
        e.preventDefault()
        setFullScreen(false)
        return
      }
      onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, fullScreen])

  useEffect(() => {
    if (!fullScreen) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prev
    }
  }, [fullScreen])

  const openFullScreen = () => {
    if (canFullScreen) setFullScreen(true)
  }

  return (
    <section className="sheet sheet-detail" role="dialog" aria-label={doc.label}>
      <div className="sheet-bar">
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Back to wallet">
          ←
        </button>
        <h2>Document</h2>
        <span className="icon-btn" style={{ visibility: 'hidden' }} aria-hidden="true" />
      </div>
      <div className="sheet-body">
        <input
          className="rename"
          value={label}
          aria-label="Document label"
          maxLength={LABEL_MAX}
          onChange={(e) => setLabel(e.target.value.slice(0, LABEL_MAX))}
          onBlur={() => {
            const next = label.trim() || doc.label
            setLabel(next)
            if (next !== doc.label) onRename(next)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
            if (e.key === 'Escape') {
              setLabel(doc.label)
              ;(e.target as HTMLInputElement).blur()
            }
          }}
        />
        <p className="rename-hint">Tap the name to rename this card</p>
        <div className="pass-meta" style={{ padding: 0 }}>
          {doc.fileName} · {formatBytes(doc.bytes)}
        </div>
        <div
          className={`preview-stage${canFullScreen ? ' can-full' : ''}`}
          role={canFullScreen ? 'button' : undefined}
          tabIndex={canFullScreen ? 0 : undefined}
          aria-label={canFullScreen ? 'View document full screen' : undefined}
          onClick={openFullScreen}
          onKeyDown={(e) => {
            if (!canFullScreen) return
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              openFullScreen()
            }
          }}
        >
          {previewable && !url && !previewFailed && (
            <p className="glyph">Loading preview…</p>
          )}
          {previewable && doc.kind === 'image' && url && !previewFailed && (
            <img src={url} alt={doc.label} onError={() => setPreviewFailed(true)} />
          )}
          {previewable && doc.kind === 'pdf' && url && !previewFailed && (
            <iframe title={doc.label} src={url} tabIndex={-1} />
          )}
          {(!previewable || previewFailed) && (
            <div className="office-fallback">
              <strong>Preview unavailable</strong>
              <p>
                {doc.kind === 'image'
                  ? 'This file can’t preview here. Download or share it instead.'
                  : 'This file opens best after download. Pull it out with Download or Share.'}
              </p>
            </div>
          )}
          {canFullScreen && <span className="preview-hit" aria-hidden="true" />}
        </div>
        {fullScreen &&
          canFullScreen &&
          url &&
          createPortal(
            <div className="preview-full" role="dialog" aria-modal="true" aria-label={`${doc.label} full screen`}>
              <button
                type="button"
                className="preview-full-close"
                onClick={() => setFullScreen(false)}
                aria-label="Close full screen"
              >
                Close
              </button>
              <div
                className={`preview-full-frame${doc.kind === 'image' ? ' tap-exit' : ''}`}
                onClick={doc.kind === 'image' ? () => setFullScreen(false) : undefined}
              >
                {doc.kind === 'image' && <img src={url} alt={doc.label} />}
                {doc.kind === 'pdf' && <iframe title={doc.label} src={url} />}
              </div>
            </div>,
            document.body,
          )}
        <div className="actions">
          {previewable && (
            <button type="button" className="action" onClick={onOpenTab}>
              Open
            </button>
          )}
          <button type="button" className={`action${previewable ? '' : ' wide'}`} onClick={onDownload}>
            Download
          </button>
          {canShare && (
            <button type="button" className="action" onClick={onShare}>
              Share
            </button>
          )}
          <button type="button" className="action danger" onClick={onDelete}>
            Delete
          </button>
        </div>
      </div>
    </section>
  )
}

function AddSheet({
  draft,
  pending,
  remaining,
  onCancel,
  onSkip,
  onSave,
}: {
  draft: AddDraft
  pending: number
  remaining: number
  onCancel: () => void
  onSkip: () => void
  onSave: (label: string) => void
}) {
  const [label, setLabel] = useState(draft.label)

  return (
    <section className="sheet" role="dialog" aria-label="Add document">
      <div className="sheet-bar">
        <button type="button" className="icon-btn" onClick={onCancel} aria-label="Cancel">
          ✕
        </button>
        <h2>Name this card</h2>
        <span className="icon-btn" style={{ visibility: 'hidden' }} aria-hidden="true" />
      </div>
      <div className="sheet-body">
        <div className="file-chip">
          <span>{draft.file.name}</span>
          <span>{formatBytes(draft.file.size)}</span>
        </div>
        {pending > 1 && (
          <div className="pass-meta" style={{ padding: 0 }}>
            {pending} files in queue · {remaining} slot{remaining === 1 ? '' : 's'} left
          </div>
        )}
        <input
          className="label-input"
          value={label}
          onChange={(e) => setLabel(e.target.value.slice(0, 42))}
          placeholder="Passport, ID(Taiwan), Travel doc1…"
          maxLength={LABEL_MAX}
          autoFocus
        />
        <div className="presets">
          {LABEL_PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              className={`preset${label === preset ? ' on' : ''}`}
              onClick={() => setLabel(preset)}
            >
              {preset}
            </button>
          ))}
        </div>
        <button type="button" className="primary" onClick={() => onSave(label.trim() || 'Document')}>
          Save to wallet
        </button>
        {pending > 1 && (
          <button type="button" className="ghost" onClick={onSkip}>
            Skip this file
          </button>
        )}
      </div>
    </section>
  )
}

