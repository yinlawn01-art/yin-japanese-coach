import { LABEL_MAX, LABEL_PRESETS, MAX_FILE_BYTES, type DocKind, type LabelPreset } from './types.ts'

const MIME_BY_EXT: Record<string, string> = {
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  heic: 'image/heic',
  heif: 'image/heif',
}

const KIND_BY_EXT: Record<string, DocKind> = {
  pdf: 'pdf',
  doc: 'word',
  docx: 'word',
  xls: 'excel',
  xlsx: 'excel',
  jpg: 'image',
  jpeg: 'image',
  png: 'image',
  webp: 'image',
  heic: 'image',
  heif: 'image',
}

const MIMES_BY_KIND: Record<DocKind, ReadonlySet<string>> = {
  pdf: new Set(['application/pdf']),
  word: new Set([
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  ]),
  excel: new Set([
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ]),
  image: new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/heic', 'image/heif']),
}

const DEFAULT_MIME: Record<DocKind, string> = {
  pdf: 'application/pdf',
  word: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  excel: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  image: 'image/jpeg',
}

const ALLOWED_MIMES = new Set(Object.values(MIME_BY_EXT))

function normalizeMime(raw?: string): string {
  const value = (raw || '').split(';')[0].trim().toLowerCase()
  if (value === 'image/jpg') return 'image/jpeg'
  return value
}

function isAllowedMime(value: string): boolean {
  return ALLOWED_MIMES.has(value) || value === 'image/jpg'
}

export const ACCEPT_ATTR = [
  '.pdf',
  '.doc',
  '.docx',
  '.xls',
  '.xlsx',
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.heic',
  '.heif',
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
].join(',')

export function extensionOf(name: string): string {
  const i = name.lastIndexOf('.')
  return i >= 0 ? name.slice(i + 1).toLowerCase() : ''
}

export function classifyFile(file: File): { ok: true; kind: DocKind } | { ok: false; reason: string } {
  if (file.size <= 0) return { ok: false, reason: 'That file is empty.' }
  if (file.size > MAX_FILE_BYTES) {
    return { ok: false, reason: 'Each file must be 40 MB or smaller.' }
  }

  const ext = extensionOf(file.name)
  if (ext) {
    const kind = KIND_BY_EXT[ext]
    if (kind) return { ok: true, kind }
    return {
      ok: false,
      reason: 'Use a PDF, Word, Excel, or photo file (JPG, PNG, WebP, HEIC).',
    }
  }

  const mime = normalizeMime(file.type)
  for (const kind of Object.keys(MIMES_BY_KIND) as DocKind[]) {
    if (MIMES_BY_KIND[kind].has(mime)) return { ok: true, kind }
  }

  return {
    ok: false,
    reason: 'Use a PDF, Word, Excel, or photo file (JPG, PNG, WebP, HEIC).',
  }
}

export function guessLabel(fileName: string): string {
  const n = fileName.toLowerCase()
  const hits: Array<[RegExp, LabelPreset]> = [
    [/passport|passporte|epass/, 'Passport'],
    [/taiwan|tw[-_ ]?id/, 'ID(Taiwan)'],
    [/singapore|sg[-_ ]?id|singpass/, 'ID(Singapore)'],
    [/book|reserv|confirm/, 'Booking'],
    [/ticket|boarding|flight|e-?tix/, 'Ticket'],
    [/hotel|check-?in/, 'Hotel'],
    [/vaccin|vax|covid|immun/, 'Vaccine'],
    [/itinerar|schedule|plan/, 'Itinerary'],
    [/travel[-_ ]?doc\s*1\b/, 'Travel doc1'],
    [/travel[-_ ]?doc\s*2\b/, 'Travel doc2'],
    [/travel[-_ ]?doc\s*3\b/, 'Travel doc3'],
    [/travel[-_ ]?doc\s*4\b/, 'Travel doc4'],
    [/travel[-_ ]?doc\s*5\b/, 'Travel doc5'],
  ]
  for (const [re, label] of hits) {
    if (re.test(n)) return label
  }
  const base = fileName.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim()
  if (!base || /^(photo|image|pic|picture|img)$/i.test(base)) return 'Document'
  return (base.slice(0, 1).toUpperCase() + base.slice(1, LABEL_MAX)).slice(0, LABEL_MAX)
}

export function isPreset(label: string): boolean {
  return (LABEL_PRESETS as readonly string[]).includes(label)
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function formatWhen(ts: number, now = Date.now()): string {
  const diff = Math.max(0, now - ts)
  if (diff < 45_000) return 'Just now'
  if (diff < 60 * 60 * 1000) {
    const m = Math.round(diff / 60_000)
    return `${m} min ago`
  }
  const date = new Date(ts)
  const sameDay =
    date.getFullYear() === new Date(now).getFullYear() &&
    date.getMonth() === new Date(now).getMonth() &&
    date.getDate() === new Date(now).getDate()
  if (sameDay) {
    return date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
  }
  return date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
}

export function canPreviewInApp(kind: DocKind): boolean {
  return kind === 'pdf' || kind === 'image'
}

export function mimeForDocument(kind: DocKind, fileName: string, mimeType?: string): string {
  const fromExt = MIME_BY_EXT[extensionOf(fileName)]
  if (fromExt) return fromExt
  const given = normalizeMime(mimeType)
  if (given && MIMES_BY_KIND[kind].has(given)) return given
  return DEFAULT_MIME[kind]
}

function safeBlobMime(mimeType?: string, blobType?: string): string {
  const preferred = normalizeMime(mimeType)
  if (preferred && isAllowedMime(preferred)) return preferred === 'image/jpg' ? 'image/jpeg' : preferred
  const fallback = normalizeMime(blobType)
  if (fallback && isAllowedMime(fallback)) return fallback === 'image/jpg' ? 'image/jpeg' : fallback
  return 'application/octet-stream'
}

export function readArrayBuffer(blob: Blob): Promise<ArrayBuffer> {
  const viaReader = () =>
    new Promise<ArrayBuffer>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(reader.result as ArrayBuffer)
      reader.onerror = () => reject(reader.error ?? new Error('Could not read that file.'))
      reader.readAsArrayBuffer(blob)
    })

  if (typeof blob.arrayBuffer !== 'function') return viaReader()
  return blob
    .arrayBuffer()
    .then((buf) => buf.slice(0))
    .catch(() => viaReader())
}

/** Copy file bytes into a new Blob with an allowlisted MIME. Never persist a File handle. */
export async function copyAsTypedBlob(source: Blob, mimeType?: string): Promise<Blob> {
  const type = safeBlobMime(mimeType, source.type)
  const buf = await readArrayBuffer(source)
  return new Blob([buf], { type })
}

/** iOS Safari often returns IndexedDB blobs with an empty type that <img> and pdf.js reject. */
export async function reviveBlob(blob: Blob, mimeType?: string): Promise<Blob> {
  return copyAsTypedBlob(blob, mimeType)
}

export async function makeThumbnail(file: File, kind: DocKind): Promise<Blob | null> {
  if (kind !== 'image') return null
  try {
    const bitmap = await createImageBitmap(file)
    const max = 640
    const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height))
    const w = Math.max(1, Math.round(bitmap.width * scale))
    const h = Math.max(1, Math.round(bitmap.height * scale))
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      bitmap.close()
      return null
    }
    ctx.drawImage(bitmap, 0, 0, w, h)
    bitmap.close()
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.72),
    )
    return blob
  } catch {
    return null
  }
}

export function newId(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID()
  return `doc_${Date.now()}_${Math.random().toString(16).slice(2)}`
}

export function cardTone(label: string): string {
  const key = label.toLowerCase()
  if (key.includes('passport')) return 'tone-passport'
  if (key.includes('taiwan')) return 'tone-id-tw'
  if (key.includes('singapore')) return 'tone-id-sg'
  if (key.includes('book')) return 'tone-booking'
  if (key.includes('ticket') || key.includes('flight')) return 'tone-ticket'
  if (key.includes('hotel')) return 'tone-hotel'
  if (key.includes('vaccin') || key.includes('vax')) return 'tone-vaccine'
  if (key.includes('itiner')) return 'tone-itinerary'
  if (key.includes('travel doc')) return 'tone-travel'
  return 'tone-default'
}

export async function shareDocument(fileName: string, mimeType: string, blob: Blob, title: string) {
  const file = new File([blob], fileName, { type: safeBlobMime(mimeType, blob.type) })
  const withFiles = { files: [file], title, text: title }
  if (typeof navigator.share !== 'function') {
    throw new Error('Share is not available in this browser.')
  }
  if (navigator.canShare?.(withFiles)) {
    await navigator.share(withFiles)
    return
  }
  await navigator.share({ title, text: `${title} · ${fileName}` })
}

export function downloadBlob(fileName: string, blob: Blob, mimeType?: string) {
  const typed = new Blob([blob], { type: safeBlobMime(mimeType, blob.type) })
  const url = URL.createObjectURL(typed)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName || 'document'
  a.target = '_blank'
  a.rel = 'noopener'
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 2_000)
}

export function openBlobInTab(blob: Blob, mimeType?: string) {
  const typed = new Blob([blob], { type: safeBlobMime(mimeType, blob.type) })
  const url = URL.createObjectURL(typed)
  const a = document.createElement('a')
  a.href = url
  a.target = '_blank'
  a.rel = 'noopener'
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
