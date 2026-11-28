import type { TravelDocument } from './types.ts'

const DB_NAME = 'travel-wallet'
const DB_VERSION = 1
const STORE = 'documents'

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: 'id' })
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

export async function listDocuments(): Promise<TravelDocument[]> {
  const db = await openDb()
  try {
    const tx = db.transaction(STORE, 'readonly')
    const store = tx.objectStore(STORE)
    const rows = await requestToPromise(store.getAll() as IDBRequest<TravelDocument[]>)
    return [...rows].sort((a, b) => a.addedAt - b.addedAt)
  } finally {
    db.close()
  }
}

export async function putDocument(doc: TravelDocument): Promise<void> {
  const db = await openDb()
  try {
    const tx = db.transaction(STORE, 'readwrite')
    await requestToPromise(tx.objectStore(STORE).put(doc))
  } finally {
    db.close()
  }
}

export async function deleteDocument(id: string): Promise<void> {
  const db = await openDb()
  try {
    const tx = db.transaction(STORE, 'readwrite')
    await requestToPromise(tx.objectStore(STORE).delete(id))
  } finally {
    db.close()
  }
}

export async function touchDocument(id: string): Promise<TravelDocument | null> {
  const db = await openDb()
  try {
    const tx = db.transaction(STORE, 'readwrite')
    const store = tx.objectStore(STORE)
    const current = await requestToPromise(store.get(id) as IDBRequest<TravelDocument | undefined>)
    if (!current) return null
    const next = { ...current, lastUsedAt: Date.now() }
    await requestToPromise(store.put(next))
    return next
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
