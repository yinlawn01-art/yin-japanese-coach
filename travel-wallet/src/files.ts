import { LABEL_MAX, LABEL_PRESETS, MAX_FILE_BYTES, type DocKind, type LabelPreset } from './types.ts'

const IMAGE_EXT = new Set(['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif'])
const WORD_EXT = new Set(['doc', 'docx'])
const EXCEL_EXT = new Set(['xls', 'xlsx'])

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
  const mime = (file.type || '').toLowerCase()

  if (ext === 'pdf' || mime === 'application/pdf') return { ok: true, kind: 'pdf' }
  if (WORD_EXT.has(ext) || mime.includes('wordprocessingml') || mime === 'application/msword') {
    return { ok: true, kind: 'word' }
  }
  if (
    EXCEL_EXT.has(ext) ||
    mime.includes('spreadsheetml') ||
    mime === 'application/vnd.ms-excel'
  ) {
    return { ok: true, kind: 'excel' }
  }
  if (IMAGE_EXT.has(ext) || mime.startsWith('image/')) {
    if (IMAGE_EXT.has(ext) || /image\/(jpeg|jpg|png|webp|heic|heif)/.test(mime)) {
      return { ok: true, kind: 'image' }
    }
  }

  return {
    ok: false,
    reason: 'Use a PDF, Word, Excel, or photo file (JPG, PNG, WebP, HEIC).',
  }
}

export function kindBadge(kind: DocKind, fileName = ''): string {
  switch (kind) {
    case 'pdf':
      return 'PDF'
    case 'word':
      return 'Word'
    case 'excel':
      return 'Excel'
    case 'image': {
      const ext = extensionOf(fileName)
      if (ext === 'jpg' || ext === 'jpeg') return 'JPG'
      if (ext === 'png') return 'PNG'
      if (ext === 'webp') return 'WEBP'
      if (ext === 'heic' || ext === 'heif') return 'HEIC'
      return 'JPG'
    }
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
  const file = new File([blob], fileName, { type: mimeType || 'application/octet-stream' })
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

export function downloadBlob(fileName: string, blob: Blob) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  a.rel = 'noopener'
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 2_000)
}

export function openBlobInTab(blob: Blob) {
  const url = URL.createObjectURL(blob)
  const opened = window.open(url, '_blank', 'noopener')
  if (!opened) {
    URL.revokeObjectURL(url)
    downloadBlob('document', blob)
    return
  }
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
