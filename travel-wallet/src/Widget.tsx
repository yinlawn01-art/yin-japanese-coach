import { useEffect, useState } from 'react'
import { isIndexedDbAvailable, listDocuments, listTabs, readActiveTabId } from './db.ts'
import OfflineBadge from './OfflineBadge.tsx'
import { APP_VERSION, MAX_DOCUMENTS, type TravelDocument } from './types.ts'

const PREVIEW_COUNT = 4

function pickPreview(docs: TravelDocument[]): TravelDocument[] {
  const sorted = [...docs].sort((a, b) => b.lastUsedAt - a.lastUsedAt || b.addedAt - a.addedAt)
  const picked: TravelDocument[] = []
  const seen = new Set<string>()
  for (const doc of sorted) {
    const key = doc.label.trim().toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    picked.push(doc)
    if (picked.length >= PREVIEW_COUNT) return picked
  }
  for (const doc of sorted) {
    if (picked.includes(doc)) continue
    picked.push(doc)
    if (picked.length >= PREVIEW_COUNT) break
  }
  return picked
}

export default function Widget() {
  const [docs, setDocs] = useState<TravelDocument[] | null>(null)
  const [tabColor, setTabColor] = useState('#3d261c')

  useEffect(() => {
    document.title = 'Wallet'
    let cancelled = false
    if (!isIndexedDbAvailable()) {
      setDocs([])
      return () => {
        cancelled = true
      }
    }
    const tabId = readActiveTabId()
    Promise.all([listDocuments(tabId), listTabs()])
      .then(([rows, tabs]) => {
        if (cancelled) return
        setDocs(rows)
        setTabColor(tabs.find((tab) => tab.id === tabId)?.color ?? '#3d261c')
      })
      .catch(() => {
        if (!cancelled) setDocs([])
      })
    return () => {
      cancelled = true
    }
  }, [])

  const openWallet = () => {
    window.location.assign('/')
  }

  const preview = docs ? pickPreview(docs) : []
  const extra = docs ? Math.max(0, docs.length - preview.length) : 0
  const filled = docs?.length ?? 0

  return (
    <div className="widget-stage">
      <OfflineBadge />
      <button type="button" className="ios-widget" onClick={openWallet} aria-label="Open Travel Wallet">
        <header className="ios-widget-head">
          <div>
            <small>Travel · {APP_VERSION}</small>
            <strong>Wallet</strong>
          </div>
          <span className="ios-widget-slots">
            {docs ? `${filled} / ${MAX_DOCUMENTS}` : '…'}
          </span>
        </header>

        {docs === null && <p className="ios-widget-empty">Opening your pocket…</p>}

        {docs && docs.length === 0 && (
          <p className="ios-widget-empty">No documents yet. Tap to open the wallet and add one.</p>
        )}

        {preview.length > 0 && (
          <ul className="ios-widget-list">
            {preview.map((doc) => (
              <li key={doc.id}>
                <i
                  className="ios-widget-pip"
                  style={{ background: doc.color ?? tabColor }}
                  aria-hidden="true"
                />
                <span>{doc.label}</span>
              </li>
            ))}
          </ul>
        )}

        {extra > 0 && (
          <p className="ios-widget-more">
            +{extra} more · tap to open
          </p>
        )}

        {extra === 0 && docs && docs.length > 0 && (
          <p className="ios-widget-more">Tap to open wallet</p>
        )}
      </button>

      <p className="widget-caption">
        On iPhone: Share → Add to Home Screen for a compact tile. This is a web clip, not a WidgetKit widget.
      </p>
    </div>
  )
}
