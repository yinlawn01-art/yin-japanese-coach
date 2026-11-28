import type { TravelDocument } from './types.ts'
import { TAB_IDS, TAB_NAME_MAX, type TabId, type WalletTab } from './types.ts'

const DB_NAME = 'travel-wallet'
const DB_VERSION = 2
const TABS_STORE = 'tabs'
const LEGACY_STORE = 'documents'
const ACTIVE_KEY = 'travel-wallet-active-tab'

export const DEFAULT_TABS: WalletTab[] = [
  { id: 'tab-1', name: 'Wallet' },
  { id: 'tab-2', name: 'IDs' },
  { id: 'tab-3', name: 'Tickets' },
  { id: 'tab-4', name: 'Hotels' },
  { id: 'tab-5', name: 'Other' },
]

export function isTabId(value: string): value is TabId {
  return (TAB_IDS as readonly string[]).includes(value)
}

export function docsStore(tabId: TabId): string {
  return `docs-${tabId}`
}

export function readActiveTabId(): TabId {
  try {
    const raw = localStorage.getItem(ACTIVE_KEY)
    if (raw && isTabId(raw)) return raw
  } catch {
    /* ignore */
  }
  return 'tab-1'
}

export function writeActiveTabId(id: TabId): void {
  try {
    localStorage.setItem(ACTIVE_KEY, id)
  } catch {
    /* ignore */
  }
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = (event) => {
      const db = req.result
      const tx = req.transaction
      if (!tx) return
      if (!db.objectStoreNames.contains(TABS_STORE)) {
        db.createObjectStore(TABS_STORE, { keyPath: 'id' })
      }
      for (const id of TAB_IDS) {
        const name = docsStore(id)
        if (!db.objectStoreNames.contains(name)) {
          db.createObjectStore(name, { keyPath: 'id' })
        }
      }
      if (event.oldVersion < 2 && db.objectStoreNames.contains(LEGACY_STORE)) {
        const oldStore = tx.objectStore(LEGACY_STORE)
        const nextStore = tx.objectStore(docsStore('tab-1'))
        oldStore.openCursor().onsuccess = (cursorEvent) => {
          const cursor = (cursorEvent.target as IDBRequest<IDBCursorWithValue | null>).result
          if (!cursor) return
          nextStore.put(cursor.value)
          cursor.continue()
        }
        db.deleteObjectStore(LEGACY_STORE)
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error ?? new Error('IndexedDB failed to open.'))
  })
}

function requestToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed.'))
  })
}

export async function ensureTabs(): Promise<WalletTab[]> {
  const db = await openDb()
  try {
    const tx = db.transaction(TABS_STORE, 'readwrite')
    const store = tx.objectStore(TABS_STORE)
    const existing = await requestToPromise(store.getAll() as IDBRequest<WalletTab[]>)
    const byId = new Map(existing.map((row) => [row.id, row]))
    const tabs: WalletTab[] = []
    for (const fallback of DEFAULT_TABS) {
      const current = byId.get(fallback.id)
      const tab: WalletTab = {
        id: fallback.id,
        name: current?.name.trim() ? current.name.slice(0, TAB_NAME_MAX) : fallback.name,
      }
      await requestToPromise(store.put(tab))
      tabs.push(tab)
    }
    return tabs
  } finally {
    db.close()
  }
}

export async function listTabs(): Promise<WalletTab[]> {
  return ensureTabs()
}

export async function renameTab(id: TabId, name: string): Promise<WalletTab> {
  const tabs = await ensureTabs()
  const current = tabs.find((tab) => tab.id === id) ?? DEFAULT_TABS.find((tab) => tab.id === id)!
  const next: WalletTab = {
    id,
    name: name.trim().slice(0, TAB_NAME_MAX) || current.name,
  }
  const db = await openDb()
  try {
    const tx = db.transaction(TABS_STORE, 'readwrite')
    await requestToPromise(tx.objectStore(TABS_STORE).put(next))
    return next
  } finally {
    db.close()
  }
}

export async function resetTabNames(): Promise<WalletTab[]> {
  const db = await openDb()
  try {
    const tx = db.transaction(TABS_STORE, 'readwrite')
    const store = tx.objectStore(TABS_STORE)
    for (const tab of DEFAULT_TABS) {
      await requestToPromise(store.put(tab))
    }
    return DEFAULT_TABS.map((tab) => ({ ...tab }))
  } finally {
    db.close()
  }
}

export async function listDocuments(tabId: TabId): Promise<TravelDocument[]> {
  const db = await openDb()
  try {
    const tx = db.transaction(docsStore(tabId), 'readonly')
    const store = tx.objectStore(docsStore(tabId))
    const rows = await requestToPromise(store.getAll() as IDBRequest<TravelDocument[]>)
    return [...rows].sort((a, b) => a.addedAt - b.addedAt)
  } finally {
    db.close()
  }
}

export async function putDocument(tabId: TabId, doc: TravelDocument): Promise<void> {
  const db = await openDb()
  try {
    const tx = db.transaction(docsStore(tabId), 'readwrite')
    await requestToPromise(tx.objectStore(docsStore(tabId)).put(doc))
  } finally {
    db.close()
  }
}

export async function deleteDocument(tabId: TabId, id: string): Promise<void> {
  const db = await openDb()
  try {
    const tx = db.transaction(docsStore(tabId), 'readwrite')
    await requestToPromise(tx.objectStore(docsStore(tabId)).delete(id))
  } finally {
    db.close()
  }
}

export async function touchDocument(tabId: TabId, id: string): Promise<TravelDocument | null> {
  const db = await openDb()
  try {
    const tx = db.transaction(docsStore(tabId), 'readwrite')
    const store = tx.objectStore(docsStore(tabId))
    const current = await requestToPromise(store.get(id) as IDBRequest<TravelDocument | undefined>)
    if (!current) return null
    const next = { ...current, lastUsedAt: Date.now() }
    await requestToPromise(store.put(next))
    return next
  } finally {
    db.close()
  }
}

export async function clearTabDocuments(tabId: TabId): Promise<void> {
  const db = await openDb()
  try {
    const tx = db.transaction(docsStore(tabId), 'readwrite')
    await requestToPromise(tx.objectStore(docsStore(tabId)).clear())
  } finally {
    db.close()
  }
}

export function isIndexedDbAvailable(): boolean {
  try {
    return typeof indexedDB !== 'undefined'
  } catch {
    return false
  }
}
