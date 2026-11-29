import { clearTabDocuments, listDocuments, putDocument, resetTabNames, writeActiveTabId } from './db.ts'
import { newId } from './files.ts'
import { TAB_IDS, type TravelDocument } from './types.ts'

export const SEED_LABELS = [
  'ID(Taiwan)',
  'ID(Singapore)',
  'Travel doc1',
  'Travel doc2',
  'Travel doc3',
  'Travel doc4',
  'Travel doc5',
  'Passport',
] as const

const TINY_PNG = Uint8Array.from(atob(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
), (c) => c.charCodeAt(0))

/** Demo wipe. Production and published builds never honor `?seed=1` and never write cards. */
export function shouldSeedFromUrl(): boolean {
  if (import.meta.env.PROD || !import.meta.env.DEV) return false
  if (typeof window === 'undefined') return false
  return new URLSearchParams(window.location.search).get('seed') === '1'
}

export async function resetAndSeedDemo(): Promise<TravelDocument[]> {
  if (import.meta.env.PROD || !import.meta.env.DEV) {
    return listDocuments('tab-1')
  }
  await Promise.all(TAB_IDS.map((id) => clearTabDocuments(id)))
  await resetTabNames()
  writeActiveTabId('tab-1')
  const now = Date.now()
  const blob = new Blob([TINY_PNG], { type: 'image/png' })
  const seeded: TravelDocument[] = []
  for (const [i, label] of SEED_LABELS.entries()) {
    const doc: TravelDocument = {
      id: newId(),
      label,
      fileName: `${label.replace(/[^\w]+/g, '-').toLowerCase()}.png`,
      mimeType: 'image/png',
      kind: 'image',
      blob,
      thumbnail: blob,
      addedAt: now + i,
      lastUsedAt: now + i,
      bytes: blob.size,
    }
    await putDocument('tab-1', doc)
    seeded.push(doc)
  }
  if (typeof window !== 'undefined') {
    const url = new URL(window.location.href)
    url.searchParams.delete('seed')
    window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`)
  }
  return seeded
}
