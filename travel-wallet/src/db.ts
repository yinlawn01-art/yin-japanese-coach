import { mimeForDocument, readArrayBuffer } from './files.ts'
import type { TravelDocument } from './types.ts'
import { TAB_IDS, TAB_NAME_MAX, type TabId, type WalletTab } from './types.ts'

type StoredBytes = ArrayBuffer | Uint8Array | Blob

type StoredDocument = Omit<TravelDocument, 'blob' | 'thumbnail'> & {
  blob: StoredBytes
  thumbnail: StoredBytes | null
}

function isByteSource(value: unknown): value is ArrayBuffer | Uint8Array {
  return value instanceof ArrayBuffer || ArrayBuffer.isView(value)
}

function bytesToBlob(value: ArrayBuffer | ArrayBufferView, mime: string): Blob {
  const view =
    value instanceof ArrayBuffer
      ? new Uint8Array(value)
      : new Uint8Array(value.buffer, value.byteOffset, value.byteLength)
  return new Blob([view.slice()], { type: mime })
}

async function materializeBlob(value: StoredBytes | null | undefined, mime: string): Promise<Blob> {
  if (!value) return new Blob([], { type: mime })
  if (isByteSource(value)) return bytesToBlob(value, mime)
  if (value instanceof Blob) {
    try {
      const buf = await readArrayBuffer(value)
      if (buf.byteLength > 0) return new Blob([buf], { type: mime })
    } catch {
      /* Safari can yield a Blob handle with no bytes after relaunch */
    }
    if (value.size > 0 && value.type === mime) return value
    if (value.size > 0) return new Blob([value], { type: mime })
    return new Blob([], { type: mime })
  }
  return new Blob([], { type: mime })
}

async function hydrateDoc(row: StoredDocument): Promise<TravelDocument> {
  const mime = mimeForDocument(row.kind, row.fileName, row.mimeType)
  const blob = await materializeBlob(row.blob, mime)
  const thumbnail = row.thumbnail
    ? await materializeBlob(row.thumbnail, 'image/jpeg')
    : null
  return {
    ...row,
    mimeType: mime,
    blob,
    thumbnail,
    bytes: blob.size || row.bytes,
  }
}

function storedAsBytes(value: StoredBytes | null | undefined): boolean {
  return isByteSource(value) || value == null
}

async function toStored(doc: TravelDocument): Promise<StoredDocument> {
  const mime = mimeForDocument(doc.kind, doc.fileName, doc.mimeType)
  const blobBuf = await readArrayBuffer(doc.blob)
  const thumbBuf = doc.thumbnail ? await readArrayBuffer(doc.thumbnail) : null
  return {
    ...doc,
    mimeType: mime,
    blob: new Uint8Array(blobBuf),
    thumbnail: thumbBuf ? new Uint8Array(thumbBuf) : null,
    bytes: blobBuf.byteLength,
  }
}

const DB_NAME = 'travel-wallet'
const DB_VERSION = 3
const TABS_STORE = 'tabs'
const LEGACY_STORE = 'documents'
const ACTIVE_KEY = 'travel-wallet-active-tab'
const MIGRATED_FLAG = '_migrated-legacy'

export const DEFAULT_TABS: WalletTab[] = [
  { id: 'tab-1', name: 'Wallet', color: '#3d261c' },
  { id: 'tab-2', name: 'IDs', color: '#1d4f4c' },
  { id: 'tab-3', name: 'Tickets', color: '#6a2430' },
  { id: 'tab-4', name: 'Hotels', color: '#3d3560' },
  { id: 'tab-5', name: 'Other', color: '#5a3a18' },
]

export function isFolderColor(value: string | undefined): value is string {
  return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value)
}

type MemoryDb = {
  tabs: WalletTab[]
  docs: Record<TabId, TravelDocument[]>
}

let dbPromise: Promise<IDBDatabase> | null = null
let memory: MemoryDb | null = null

export function isTabId(value: string): value is TabId {
  return (TAB_IDS as readonly string[]).includes(value)
}

export function docsStore(tabId: TabId): string {
  return `docs-${tabId}`
}

export function isMemoryMode(): boolean {
  return memory !== null
}

export function readActiveTabId(): TabId {
  try {
    const raw = localStorage.getItem(ACTIVE_KEY)
    if (raw && isTabId(raw)) return raw
  } catch {
    /* private mode / blocked storage */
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

function emptyDocs(): Record<TabId, TravelDocument[]> {
  return {
    'tab-1': [],
    'tab-2': [],
    'tab-3': [],
    'tab-4': [],
    'tab-5': [],
  }
}

function createMemory(): MemoryDb {
  return {
    tabs: DEFAULT_TABS.map((tab) => ({ ...tab })),
    docs: emptyDocs(),
  }
}

function requiredStores(): string[] {
  return [TABS_STORE, ...TAB_IDS.map((id) => docsStore(id))]
}

function missingStores(db: IDBDatabase): string[] {
  return requiredStores().filter((name) => !db.objectStoreNames.contains(name))
}

function createMissingStores(db: IDBDatabase): void {
  if (!db.objectStoreNames.contains(TABS_STORE)) {
    db.createObjectStore(TABS_STORE, { keyPath: 'id' })
  }
  for (const id of TAB_IDS) {
    const name = docsStore(id)
    if (!db.objectStoreNames.contains(name)) {
      db.createObjectStore(name, { keyPath: 'id' })
    }
  }
}

function copyLegacyInUpgrade(db: IDBDatabase, tx: IDBTransaction): void {
  if (!db.objectStoreNames.contains(LEGACY_STORE)) return
  if (!db.objectStoreNames.contains(docsStore('tab-1'))) return
  try {
    const oldStore = tx.objectStore(LEGACY_STORE)
    const nextStore = tx.objectStore(docsStore('tab-1'))
    const req = typeof oldStore.getAll === 'function' ? oldStore.getAll() : null
    if (req) {
      req.onsuccess = () => {
        for (const row of (req.result as TravelDocument[] | undefined) ?? []) {
          try {
            nextStore.put(row)
          } catch {
            /* keep copying */
          }
        }
      }
      req.onerror = () => {
        /* leave migration for after-open */
      }
      return
    }
    oldStore.openCursor().onsuccess = (event) => {
      const cursor = (event.target as IDBRequest<IDBCursorWithValue | null>).result
      if (!cursor) return
      try {
        nextStore.put(cursor.value)
      } catch {
        /* keep walking */
      }
      cursor.continue()
    }
  } catch {
    /* Safari can throw if a store is mid-create; after-open migrate will retry */
  }
}

function requestToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed.'))
  })
}

function getAll<T>(store: IDBObjectStore): Promise<T[]> {
  if (typeof store.getAll === 'function') {
    return requestToPromise(store.getAll() as IDBRequest<T[]>)
  }
  return new Promise((resolve, reject) => {
    const rows: T[] = []
    const req = store.openCursor()
    req.onsuccess = () => {
      const cursor = req.result
      if (!cursor) {
        resolve(rows)
        return
      }
      rows.push(cursor.value as T)
      cursor.continue()
    }
    req.onerror = () => reject(req.error ?? new Error('IndexedDB cursor failed.'))
  })
}

function openAt(version: number): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    let settled = false
    const finish = (fn: () => void) => {
      if (settled) return
      settled = true
      fn()
    }
    let req: IDBOpenDBRequest
    try {
      req = indexedDB.open(DB_NAME, version)
    } catch (err) {
      reject(err instanceof Error ? err : new Error('IndexedDB open threw.'))
      return
    }
    req.onupgradeneeded = (event) => {
      const db = req.result
      createMissingStores(db)
      const tx = (event.target as IDBOpenDBRequest).transaction ?? req.transaction
      if (tx) copyLegacyInUpgrade(db, tx)
    }
    req.onsuccess = () => {
      const db = req.result
      db.onversionchange = () => {
        db.close()
        dbPromise = null
      }
      finish(() => resolve(db))
    }
    req.onerror = () => {
      finish(() => reject(req.error ?? new Error('IndexedDB failed to open.')))
    }
    req.onblocked = () => {
      window.setTimeout(() => {
        if (!settled) finish(() => reject(new Error('IndexedDB open blocked.')))
      }, 2500)
    }
  })
}

async function migrateLegacyAfterOpen(db: IDBDatabase): Promise<void> {
  if (!db.objectStoreNames.contains(LEGACY_STORE)) return
  if (!db.objectStoreNames.contains(docsStore('tab-1'))) return
  const names = [LEGACY_STORE, docsStore('tab-1')]
  if (db.objectStoreNames.contains(TABS_STORE)) names.push(TABS_STORE)
  try {
    const tx = db.transaction(names, 'readwrite')
    if (db.objectStoreNames.contains(TABS_STORE)) {
      const flag = await requestToPromise(
        tx.objectStore(TABS_STORE).get(MIGRATED_FLAG) as IDBRequest<WalletTab | undefined>,
      )
      if (flag) {
        return
      }
    }
    const oldRows = await getAll<TravelDocument>(tx.objectStore(LEGACY_STORE))
    const nextStore = tx.objectStore(docsStore('tab-1'))
    const existing = await getAll<TravelDocument>(nextStore)
    const seen = new Set(existing.map((row) => row.id))
    if (existing.length === 0) {
      for (const row of oldRows) {
        await requestToPromise(nextStore.put(row))
        seen.add(row.id)
      }
    } else {
      for (const row of oldRows) {
        if (seen.has(row.id)) continue
        await requestToPromise(nextStore.put(row))
      }
    }
    if (db.objectStoreNames.contains(TABS_STORE)) {
      await requestToPromise(
        tx.objectStore(TABS_STORE).put({ id: MIGRATED_FLAG, name: '1' } as unknown as WalletTab),
      )
    }
  } catch {
    /* keep the app usable even if legacy copy fails */
  }
}

async function openAndRepair(): Promise<IDBDatabase> {
  let db = await openAt(DB_VERSION)
  if (missingStores(db).length > 0) {
    const nextVersion = Math.max(DB_VERSION, db.version + 1)
    db.close()
    db = await openAt(nextVersion)
  }
  await migrateLegacyAfterOpen(db)
  return db
}

async function getDb(): Promise<IDBDatabase | null> {
  if (memory) return null
  if (!dbPromise) {
    dbPromise = openAndRepair().catch((err) => {
      memory = createMemory()
      dbPromise = null
      throw err
    })
  }
  try {
    return await dbPromise
  } catch {
    if (!memory) memory = createMemory()
    return null
  }
}

async function withStore<T>(
  storeName: string,
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => Promise<T>,
  fallback: T,
): Promise<T> {
  const db = await getDb()
  if (!db) return fallback
  if (!db.objectStoreNames.contains(storeName)) return fallback
  try {
    const tx = db.transaction(storeName, mode)
    return await fn(tx.objectStore(storeName))
  } catch {
    return fallback
  }
}

export function isIndexedDbAvailable(): boolean {
  try {
    return typeof indexedDB !== 'undefined'
  } catch {
    return false
  }
}

export async function ensureTabs(): Promise<WalletTab[]> {
  if (!isIndexedDbAvailable()) {
    if (!memory) memory = createMemory()
    return memory.tabs.map((tab) => ({ ...tab }))
  }
  const db = await getDb()
  if (!db || !db.objectStoreNames.contains(TABS_STORE)) {
    return (memory ?? createMemory()).tabs.map((tab) => ({ ...tab }))
  }
  try {
    const tx = db.transaction(TABS_STORE, 'readwrite')
    const store = tx.objectStore(TABS_STORE)
    const existing = await getAll<WalletTab>(store)
    const byId = new Map(existing.map((row) => [row.id, row]))
    const tabs: WalletTab[] = []
    for (const fallback of DEFAULT_TABS) {
      const current = byId.get(fallback.id)
      const tab: WalletTab = {
        id: fallback.id,
        name: current?.name.trim() ? current.name.slice(0, TAB_NAME_MAX) : fallback.name,
        color: isFolderColor(current?.color) ? current.color : fallback.color,
      }
      await requestToPromise(store.put(tab))
      tabs.push(tab)
    }
    return tabs
  } catch {
    return DEFAULT_TABS.map((tab) => ({ ...tab }))
  }
}

export async function listTabs(): Promise<WalletTab[]> {
  return ensureTabs()
}

export async function saveTab(next: WalletTab): Promise<WalletTab> {
  const tab: WalletTab = {
    id: next.id,
    name: next.name.trim().slice(0, TAB_NAME_MAX) || next.name,
    color: isFolderColor(next.color) ? next.color : DEFAULT_TABS.find((row) => row.id === next.id)?.color ?? '#3d261c',
  }
  if (memory) {
    memory.tabs = memory.tabs.map((row) => (row.id === tab.id ? tab : row))
    return tab
  }
  await withStore(TABS_STORE, 'readwrite', async (store) => {
    await requestToPromise(store.put(tab))
    return undefined
  }, undefined)
  return tab
}

export async function renameTab(id: TabId, name: string): Promise<WalletTab> {
  const tabs = await ensureTabs()
  const current = tabs.find((tab) => tab.id === id) ?? DEFAULT_TABS.find((tab) => tab.id === id)!
  return saveTab({
    ...current,
    name: name.trim().slice(0, TAB_NAME_MAX) || current.name,
  })
}

export async function resetTabNames(): Promise<WalletTab[]> {
  const tabs = DEFAULT_TABS.map((tab) => ({ ...tab }))
  if (memory) {
    memory.tabs = tabs.map((tab) => ({ ...tab }))
    return tabs
  }
  await withStore(TABS_STORE, 'readwrite', async (store) => {
    for (const tab of tabs) {
      await requestToPromise(store.put(tab))
    }
    return undefined
  }, undefined)
  return tabs
}

export async function listDocuments(tabId: TabId): Promise<TravelDocument[]> {
  if (memory) {
    return [...(memory.docs[tabId] ?? [])].sort((a, b) => a.addedAt - b.addedAt)
  }
  const stored = await withStore(
    docsStore(tabId),
    'readonly',
    (store) => getAll<StoredDocument>(store),
    [] as StoredDocument[],
  )
  const docs = await Promise.all(stored.map((row) => hydrateDoc(row)))
  for (let i = 0; i < stored.length; i++) {
    if (!storedAsBytes(stored[i].blob) && docs[i].blob.size > 0) {
      try {
        await putDocument(tabId, docs[i])
      } catch {
        /* keep the in-memory card even if the rewrite fails */
      }
    }
  }
  return docs.sort((a, b) => a.addedAt - b.addedAt)
}

export async function putDocument(tabId: TabId, doc: TravelDocument): Promise<void> {
  if (memory) {
    const rows = memory.docs[tabId] ?? []
    const index = rows.findIndex((row) => row.id === doc.id)
    if (index >= 0) rows[index] = doc
    else rows.push(doc)
    memory.docs[tabId] = rows
    return
  }
  const stored = await toStored(doc)
  if (stored.bytes <= 0) throw new Error('Could not save that file on this device.')
  const ok = await withStore(
    docsStore(tabId),
    'readwrite',
    async (store) => {
      await requestToPromise(store.put(stored))
      return true
    },
    false,
  )
  if (!ok) throw new Error('Could not save that file on this device.')
}

export async function deleteDocument(tabId: TabId, id: string): Promise<void> {
  if (memory) {
    memory.docs[tabId] = (memory.docs[tabId] ?? []).filter((row) => row.id !== id)
    return
  }
  await withStore(
    docsStore(tabId),
    'readwrite',
    async (store) => {
      await requestToPromise(store.delete(id))
      return undefined
    },
    undefined,
  )
}

export async function touchDocument(tabId: TabId, id: string): Promise<TravelDocument | null> {
  if (memory) {
    const rows = memory.docs[tabId] ?? []
    const current = rows.find((row) => row.id === id)
    if (!current) return null
    const next = { ...current, lastUsedAt: Date.now() }
    memory.docs[tabId] = rows.map((row) => (row.id === id ? next : row))
    return next
  }
  return withStore(
    docsStore(tabId),
    'readwrite',
    async (store) => {
      const current = await requestToPromise(store.get(id) as IDBRequest<StoredDocument | undefined>)
      if (!current) return null
      const next = { ...current, lastUsedAt: Date.now() }
      await requestToPromise(store.put(next))
      return hydrateDoc(next)
    },
    null,
  )
}

export async function clearTabDocuments(tabId: TabId): Promise<void> {
  if (memory) {
    memory.docs[tabId] = []
    return
  }
  await withStore(
    docsStore(tabId),
    'readwrite',
    async (store) => {
      await requestToPromise(store.clear())
      return undefined
    },
    undefined,
  )
}
