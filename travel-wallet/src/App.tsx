import { useCallback, useEffect, useRef, useState, type DragEvent, type PointerEvent } from 'react'
import { createPortal } from 'react-dom'
import {
  DEFAULT_TABS,
  deleteDocument,
  ensureTabs,
  isIndexedDbAvailable,
  listDocuments,
  listTabs,
  putDocument,
  readActiveTabId,
  renameTab,
  saveTab,
  touchDocument,
  writeActiveTabId,
} from './db.ts'
import FileFallback from './FileFallback.tsx'
import {
  ACCEPT_ATTR,
  cardTone,
  classifyFile,
  copyAsTypedBlob,
  formatBytes,
  formatWhen,
  guessLabel,
  makeThumbnail,
  mimeForDocument,
  newId,
} from './files.ts'
import ImagePreview from './ImagePreview.tsx'
import OfflineBadge from './OfflineBadge.tsx'
import PdfScroll from './PdfScroll.tsx'
import {
  APP_VERSION,
  COLOR_PALETTE,
  LABEL_MAX,
  LABEL_PRESETS,
  MAX_DOCUMENTS,
  TAB_NAME_MAX,
  type TabId,
  type TravelDocument,
  type WalletTab,
} from './types.ts'
import { FOLIO_PATH } from './folioShape.ts'
import { useObjectUrl } from './useObjectUrl.ts'

type Toast = { id: number; text: string }
type AddDraft = { file: File; kind: TravelDocument['kind']; label: string }
type ColorTarget = { kind: 'tab'; id: TabId } | { kind: 'card'; id: string }

export default function App() {
  const [ready, setReady] = useState(false)
  const [docs, setDocs] = useState<TravelDocument[]>([])
  const [tabs, setTabs] = useState<WalletTab[]>(DEFAULT_TABS)
  const [tabId, setTabId] = useState<TabId>(() => readActiveTabId())
  const [renamingTab, setRenamingTab] = useState<TabId | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [queue, setQueue] = useState<AddDraft[]>([])
  const [dropping, setDropping] = useState(false)
  const [toast, setToast] = useState<Toast | null>(null)
  const [manageId, setManageId] = useState<string | null>(null)
  const [confirmId, setConfirmId] = useState<string | null>(null)
  const [colorTarget, setColorTarget] = useState<ColorTarget | null>(null)
  const [extraOpen, setExtraOpen] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  const fileRef = useRef<HTMLInputElement>(null)
  const replaceRef = useRef<HTMLInputElement>(null)
  const replaceId = useRef<string | null>(null)
  const dragDepth = useRef(0)

  const selected = docs.find((d) => d.id === selectedId) ?? null
  const remaining = Math.max(0, MAX_DOCUMENTS - docs.length)
  const full = docs.length >= MAX_DOCUMENTS
  const extras = Math.max(0, docs.length - MAX_DOCUMENTS)
  const slotDocs = docs.slice(0, MAX_DOCUMENTS)
  const extraDocs = docs.slice(MAX_DOCUMENTS)

  const showToast = useCallback((text: string) => {
    const id = Date.now()
    setToast({ id, text })
    window.setTimeout(() => {
      setToast((cur) => (cur?.id === id ? null : cur))
    }, 3400)
  }, [])

  const refresh = useCallback(async () => {
    const rows = await listDocuments(tabId)
    setDocs(rows)
  }, [tabId])

  useEffect(() => {
    let cancelled = false
    ensureTabs()
      .then(async (folderTabs) => {
        if (cancelled) return
        setTabs(folderTabs)
        const active = readActiveTabId()
        setTabId(active)
        if (import.meta.env.DEV && !import.meta.env.PROD) {
          const { resetAndSeedDemo, shouldSeedFromUrl } = await import('./seed.ts')
          if (shouldSeedFromUrl()) {
            const seeded = await resetAndSeedDemo()
            if (!cancelled) {
              setTabs(await listTabs())
              setTabId('tab-1')
              setDocs(seeded)
              setReady(true)
            }
            return
          }
        }
        const next = await listDocuments(active).catch(() => [] as TravelDocument[])
        if (!cancelled) {
          setDocs(next)
          setReady(true)
          if (!isIndexedDbAvailable()) {
            showToast('This browser cannot keep files after refresh. You can still use the wallet for now.')
          }
        }
      })
      .catch(() => {
        if (cancelled) return
        setTabs(DEFAULT_TABS)
        setDocs([])
        setReady(true)
        showToast('On-device storage had a problem. The wallet is still open; files may not persist.')
      })
    return () => {
      cancelled = true
    }
  }, [showToast])

  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 30_000)
    return () => window.clearInterval(t)
  }, [])

  useEffect(() => {
    if (!ready) return
    let cancelled = false
    listDocuments(tabId)
      .then((rows) => {
        if (!cancelled) setDocs(rows)
      })
      .catch(() => {
        if (!cancelled) setDocs([])
      })
    return () => {
      cancelled = true
    }
  }, [ready, tabId])

  const ingestFiles = useCallback(
    async (list: FileList | File[]) => {
      const files = Array.from(list)
      if (files.length === 0) return
      if (full) {
        showToast('Wallet is full. Remove a document to add another. Maximum 5.')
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
        showToast('Wallet is full. Remove a document to add another. Maximum 5.')
      }
      if (drafts.length) setQueue((q) => [...q, ...drafts])
    },
    [docs.length, full, showToast],
  )

  const onPick = () => {
    if (full) {
      showToast('Wallet is full. Remove a document to add another. Maximum 5.')
      return
    }
    fileRef.current?.click()
  }

  const saveDraft = async (draft: AddDraft) => {
    if (docs.length >= MAX_DOCUMENTS) {
      showToast('Wallet is full. Remove a document to add another. Maximum 5.')
      setQueue([])
      return
    }
    const mimeType = mimeForDocument(draft.kind, draft.file.name, draft.file.type)
    const blob = await copyAsTypedBlob(draft.file, mimeType)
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
      await putDocument(tabId, doc)
    } catch {
      showToast('Could not save that file on this device.')
      return
    }
    await refresh()
    setQueue((q) => q.slice(1))
  }

  const rename = async (doc: TravelDocument, label: string) => {
    const next = { ...doc, label: label.trim() || doc.label }
    await putDocument(tabId, next)
    setDocs((rows) => rows.map((r) => (r.id === next.id ? next : r)))
  }

  const markUsed = async (id: string) => {
    const next = await touchDocument(tabId, id)
    if (next) setDocs((rows) => rows.map((r) => (r.id === id ? next : r)))
  }

  const replaceFile = async (file: File) => {
    const id = replaceId.current
    replaceId.current = null
    const doc = docs.find((row) => row.id === id)
    if (!doc) return
    const classified = classifyFile(file)
    if (!classified.ok) {
      showToast(classified.reason)
      return
    }
    const mimeType = mimeForDocument(classified.kind, file.name, file.type)
    const blob = await copyAsTypedBlob(file, mimeType)
    const thumbnail = await makeThumbnail(file, classified.kind)
    const next: TravelDocument = {
      ...doc,
      fileName: file.name,
      mimeType,
      kind: classified.kind,
      blob,
      thumbnail,
      bytes: file.size,
      lastUsedAt: Date.now(),
    }
    try {
      await putDocument(tabId, next)
    } catch {
      showToast('Could not save that file on this device.')
      return
    }
    setDocs((rows) => rows.map((row) => (row.id === next.id ? next : row)))
  }

  const remove = async (id: string) => {
    await deleteDocument(tabId, id)
    setConfirmId(null)
    setManageId(null)
    if (selectedId === id) setSelectedId(null)
    await refresh()
  }

  const selectTab = (id: TabId) => {
    if (id === tabId) {
      setRenamingTab(id)
      return
    }
    setRenamingTab(null)
    setSelectedId(null)
    setQueue([])
    setManageId(null)
    setConfirmId(null)
    setColorTarget(null)
    setExtraOpen(false)
    writeActiveTabId(id)
    setTabId(id)
  }

  const applyColor = async (hex: string) => {
    if (!colorTarget) return
    if (colorTarget.kind === 'tab') {
      const current = tabs.find((tab) => tab.id === colorTarget.id)
      if (!current) return
      const next = await saveTab({ ...current, color: hex })
      setTabs((rows) => rows.map((tab) => (tab.id === next.id ? next : tab)))
      return
    }
    const doc = docs.find((row) => row.id === colorTarget.id)
    if (!doc) return
    const next = { ...doc, color: hex }
    try {
      await putDocument(tabId, next)
    } catch {
      showToast('Could not save that color on this device.')
      return
    }
    setDocs((rows) => rows.map((row) => (row.id === next.id ? next : row)))
  }

  const commitTabName = async (id: TabId, name: string) => {
    const next = await renameTab(id, name)
    setTabs((rows) => rows.map((tab) => (tab.id === id ? next : tab)))
    setRenamingTab(null)
  }

  const manageDoc = docs.find((row) => row.id === manageId) ?? null
  const confirmDoc = docs.find((row) => row.id === confirmId) ?? manageDoc

  const emptyCount = Math.max(0, remaining)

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
  const activeTab = tabs.find((tab) => tab.id === tabId) ?? DEFAULT_TABS[0]

  return (
    <div className="stage">
      <div className="desk-mark" aria-hidden="true">
        <small>Carry less</small>
        <span>Ready at the gate.</span>
      </div>

      <div
        className={`folio${dropping ? ' dropping' : ''}${selected || draft ? ' has-sheet' : ''}`}
        style={{ ['--page-color' as string]: activeTab.color }}
        onDragEnter={onDragEnter}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
      >
        <svg className="folio-defs" viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <clipPath id="folio-clip" clipPathUnits="objectBoundingBox">
              <path d={FOLIO_PATH} />
            </clipPath>
          </defs>
        </svg>
        <div className="folio-clip">
        <svg className="folio-fill" viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true">
          <path d={FOLIO_PATH} />
        </svg>
        <div className="billfold">
        <div className="billfold-grain" />

        <header className="topbar">
          <div className="brand">
            <small>Travel · {APP_VERSION}</small>
            <h1>Wallet</h1>
          </div>
          <div className="topbar-end">
            <OfflineBadge />
            <div className={`slots${full ? ' full' : ''}`} aria-live="polite">
              {Math.min(docs.length, MAX_DOCUMENTS)} / {MAX_DOCUMENTS}
            </div>
            {extras > 0 ? (
              <button
                type="button"
                className="slots-more"
                onClick={() => setExtraOpen(true)}
              >
                +{extras} more
              </button>
            ) : null}
          </div>
        </header>
        <p className="hint">
          {extras > 0
            ? `${extras} extra card${extras === 1 ? '' : 's'} kept. Tap +more to open them.`
            : full
              ? 'Five documents packed. Remove one to add another.'
              : docs.length === 0
                ? 'Passports, IDs, and bookings — on this phone.'
                : 'Tap a name to rename, the pencil to replace or remove.'}
        </p>

        <div className="stack-wrap">
          <div className="stack">
            {slotDocs.map((doc, index) => (
              <PassCard
                key={doc.id}
                doc={doc}
                now={now}
                zIndex={index + 1}
                onOpen={() => {
                  setSelectedId(doc.id)
                  void markUsed(doc.id)
                }}
                onRename={(label) => void rename(doc, label)}
                onManage={() => {
                  setConfirmId(null)
                  setManageId(doc.id)
                }}
              />
            ))}
            {Array.from({ length: emptyCount }, (_, i) => (
              <button
                key={`empty-${i}`}
                type="button"
                className="empty-slot"
                style={{
                  zIndex: docs.length + i + 1,
                  ['--slot-color' as string]: tabs.find((tab) => tab.id === tabId)?.color ?? '#3d261c',
                }}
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
        <input
          ref={replaceRef}
          className="visually-hidden"
          style={{ display: 'none' }}
          type="file"
          accept={ACCEPT_ATTR}
          onChange={(e) => {
            const file = e.target.files?.[0]
            e.target.value = ''
            if (file) void replaceFile(file)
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
          <FullScreenDoc key={selected.id} doc={selected} onClose={() => setSelectedId(null)} />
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
        </div>

        <nav className="side-tabs" aria-label="Wallet folders">
          {tabs.map((tab) => (
            <SideTab
              key={tab.id}
              tab={tab}
              active={tab.id === tabId}
              renaming={renamingTab === tab.id}
              onSelect={() => selectTab(tab.id)}
              onRename={(name) => void commitTabName(tab.id, name)}
              onCancel={() => setRenamingTab(null)}
              onColor={() => setColorTarget({ kind: 'tab', id: tab.id })}
            />
          ))}
        </nav>
        </div>

        <svg className="folio-outline" viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true">
          <path d={FOLIO_PATH} />
        </svg>

        {manageDoc && !confirmId && (
          <div className="modal-back" onClick={() => setManageId(null)}>
            <div
              className="modal"
              role="dialog"
              aria-labelledby="manage-title"
              onClick={(e) => e.stopPropagation()}
            >
              <h3 id="manage-title">{manageDoc.label}</h3>
              <p>Replace the file on this card, change its color, or remove it from the wallet.</p>
              <div className="modal-actions">
                <button
                  type="button"
                  className="ghost"
                  onClick={() => {
                    replaceId.current = manageDoc.id
                    setManageId(null)
                    replaceRef.current?.click()
                  }}
                >
                  Replace file
                </button>
                <button type="button" className="danger" onClick={() => setConfirmId(manageDoc.id)}>
                  Remove
                </button>
              </div>
              <button
                type="button"
                className="ghost"
                style={{ marginTop: 10 }}
                onClick={() => {
                  setColorTarget({ kind: 'card', id: manageDoc.id })
                  setManageId(null)
                }}
              >
                Card color
              </button>
            </div>
          </div>
        )}

        {extraOpen && extraDocs.length > 0 && (
          <div className="modal-back" onClick={() => setExtraOpen(false)}>
            <div
              className="modal extra-list"
              role="dialog"
              aria-labelledby="extra-title"
              onClick={(e) => e.stopPropagation()}
            >
              <h3 id="extra-title">Extra cards</h3>
              <p>These were kept when this folder moved to 5 slots. They stay until you remove them.</p>
              <ul className="extra-rows">
                {extraDocs.map((doc) => (
                  <li key={doc.id}>
                    <button
                      type="button"
                      className="extra-open"
                      onClick={() => {
                        setExtraOpen(false)
                        setSelectedId(doc.id)
                        void markUsed(doc.id)
                      }}
                    >
                      {doc.label}
                    </button>
                    <button
                      type="button"
                      className="pass-pencil"
                      aria-label={`Replace or remove ${doc.label}`}
                      onClick={() => {
                        setExtraOpen(false)
                        setConfirmId(null)
                        setManageId(doc.id)
                      }}
                    >
                      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                        <path
                          fill="currentColor"
                          d="M3.2 17.2 14.8 5.6l3.6 3.6L6.8 20.8H3.2v-3.6Zm16.3-9.1-3.6-3.6 1.5-1.5a1.6 1.6 0 0 1 2.3 0l1.3 1.3a1.6 1.6 0 0 1 0 2.3l-1.5 1.5Z"
                        />
                      </svg>
                    </button>
                  </li>
                ))}
              </ul>
              <button type="button" className="ghost" onClick={() => setExtraOpen(false)}>
                Close
              </button>
            </div>
          </div>
        )}

        {colorTarget && (
          <ColorPicker
            title={
              colorTarget.kind === 'tab'
                ? `Color for ${tabs.find((tab) => tab.id === colorTarget.id)?.name ?? 'folder'}`
                : `Color for ${docs.find((row) => row.id === colorTarget.id)?.label ?? 'card'}`
            }
            value={
              colorTarget.kind === 'tab'
                ? tabs.find((tab) => tab.id === colorTarget.id)?.color ?? '#3d261c'
                : docs.find((row) => row.id === colorTarget.id)?.color ??
                  tabs.find((tab) => tab.id === tabId)?.color ??
                  '#3d261c'
            }
            onPick={(hex) => void applyColor(hex)}
            onClose={() => setColorTarget(null)}
          />
        )}

        {confirmId && (
          <div className="modal-back" onClick={() => setConfirmId(null)}>
            <div
              className="modal"
              role="dialog"
              aria-labelledby="del-title"
              onClick={(e) => e.stopPropagation()}
            >
              <h3 id="del-title">Remove this document?</h3>
              <p>
                {confirmDoc
                  ? `${confirmDoc.label} will be deleted from this device. You can add the file again later.`
                  : 'It will be deleted from this device. You can add the file again later.'}
              </p>
              <div className="modal-actions">
                <button
                  type="button"
                  className="ghost"
                  onClick={() => {
                    setConfirmId(null)
                    if (!manageDoc) setManageId(null)
                  }}
                >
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

function SideTab({
  tab,
  active,
  renaming,
  onSelect,
  onRename,
  onCancel,
  onColor,
}: {
  tab: WalletTab
  active: boolean
  renaming: boolean
  onSelect: () => void
  onRename: (name: string) => void
  onCancel: () => void
  onColor: () => void
}) {
  const [draft, setDraft] = useState(tab.name)

  useEffect(() => {
    setDraft(tab.name)
  }, [tab.name, renaming])

  const commit = () => {
    onRename(draft)
  }

  return (
    <div
      className={`side-tab${active ? ' on' : ''}`}
      style={{ ['--tab-color' as string]: tab.color }}
    >
      <button
        type="button"
        className="side-tab-swatch"
        aria-label={`Change ${tab.name} folder color`}
        style={{ background: tab.color }}
        onClick={(e) => {
          e.stopPropagation()
          onColor()
        }}
      />
      {renaming && active ? (
        <input
          className="side-tab-rename"
          value={draft}
          aria-label="Folder name"
          autoFocus
          maxLength={TAB_NAME_MAX}
          onChange={(e) => setDraft(e.target.value.slice(0, TAB_NAME_MAX))}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
            if (e.key === 'Escape') {
              setDraft(tab.name)
              onCancel()
            }
          }}
        />
      ) : (
        <button
          type="button"
          className="side-tab-name"
          aria-current={active ? 'page' : undefined}
          aria-label={active ? `Rename ${tab.name}` : `Open ${tab.name}`}
          onClick={onSelect}
        >
          {tab.name}
        </button>
      )}
    </div>
  )
}

function ColorPicker({
  title,
  value,
  onPick,
  onClose,
}: {
  title: string
  value: string
  onPick: (hex: string) => void
  onClose: () => void
}) {
  return (
    <div className="modal-back" onClick={onClose}>
      <div
        className="modal"
        role="dialog"
        aria-labelledby="color-title"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 id="color-title">{title}</h3>
        <p>Pick a color for this folder or card. It stays on this device.</p>
        <div className="swatch-grid">
          {COLOR_PALETTE.map((hex) => (
            <button
              key={hex}
              type="button"
              className={`swatch${hex.toLowerCase() === value.toLowerCase() ? ' on' : ''}`}
              style={{ background: hex }}
              aria-label={`Use ${hex}`}
              aria-pressed={hex.toLowerCase() === value.toLowerCase()}
              onClick={() => onPick(hex)}
            />
          ))}
        </div>
        <label className="custom-color">
          Custom
          <input
            type="color"
            value={/^#[0-9a-fA-F]{6}$/.test(value) ? value : '#3d261c'}
            onChange={(e) => onPick(e.target.value)}
          />
        </label>
      </div>
    </div>
  )
}

function PassCard({
  doc,
  now,
  zIndex,
  onOpen,
  onRename,
  onManage,
}: {
  doc: TravelDocument
  now: number
  zIndex: number
  onOpen: () => void
  onRename: (label: string) => void
  onManage: () => void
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
      className={`pass ${doc.color ? 'tone-custom' : cardTone(doc.label)}`}
      style={{
        zIndex,
        ...(doc.color ? { ['--slot-color' as string]: doc.color } : {}),
      }}
      onClick={() => {
        if (!editing) onOpen()
      }}
    >
      <div className="pass-head">
        <div className={`pass-label-wrap${editing ? ' editing' : ''}`}>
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
            <button
              type="button"
              className="pass-label"
              aria-label={`Rename ${doc.label}`}
              onClick={(e) => {
                e.stopPropagation()
                setDraft(doc.label)
                setEditing(true)
              }}
            >
              {doc.label}
            </button>
          )}
        </div>
        <button
          type="button"
          className="pass-pencil"
          aria-label={`Replace or remove ${doc.label}`}
          onClick={(e) => {
            e.stopPropagation()
            setEditing(false)
            setDraft(doc.label)
            onManage()
          }}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path
              fill="currentColor"
              d="M3.2 17.2 14.8 5.6l3.6 3.6L6.8 20.8H3.2v-3.6Zm16.3-9.1-3.6-3.6 1.5-1.5a1.6 1.6 0 0 1 2.3 0l1.3 1.3a1.6 1.6 0 0 1 0 2.3l-1.5 1.5Z"
            />
          </svg>
        </button>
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

function useTapToClose(onClose: () => void) {
  const origin = useRef<{ x: number; y: number } | null>(null)
  const moved = useRef(false)
  return {
    onPointerDown: (e: PointerEvent) => {
      if (e.button !== 0) return
      origin.current = { x: e.clientX, y: e.clientY }
      moved.current = false
    },
    onPointerMove: (e: PointerEvent) => {
      if (!origin.current) return
      const dx = e.clientX - origin.current.x
      const dy = e.clientY - origin.current.y
      if (dx * dx + dy * dy > 64) moved.current = true
    },
    onPointerUp: (e: PointerEvent) => {
      if (e.button !== 0) return
      if (origin.current && !moved.current) onClose()
      origin.current = null
    },
    onPointerCancel: () => {
      origin.current = null
      moved.current = true
    },
  }
}

function FullScreenDoc({ doc, onClose }: { doc: TravelDocument; onClose: () => void }) {
  const [previewFailed, setPreviewFailed] = useState(false)
  const tap = useTapToClose(onClose)
  const failPreview = useCallback(() => setPreviewFailed(true), [])
  const office = doc.kind === 'word' || doc.kind === 'excel'
  const showFallback = office || previewFailed

  useEffect(() => {
    setPreviewFailed(false)
  }, [doc.id])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prev
    }
  }, [])

  return createPortal(
    <div
      className="preview-full"
      role="dialog"
      aria-modal="true"
      aria-label={doc.label}
      {...tap}
    >
      {doc.kind === 'image' && !previewFailed && <ImagePreview doc={doc} onFail={failPreview} />}
      {doc.kind === 'pdf' && !previewFailed && (
        <PdfScroll blob={doc.blob} mimeType={doc.mimeType} onError={failPreview} />
      )}
      {showFallback && <FileFallback doc={doc} reason={office ? 'office' : 'broken'} />}
    </div>,
    document.body,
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

