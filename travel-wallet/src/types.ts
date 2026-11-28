export const MAX_DOCUMENTS = 10
export const MAX_FILE_BYTES = 40 * 1024 * 1024
export const TAB_COUNT = 5
export const TAB_IDS = ['tab-1', 'tab-2', 'tab-3', 'tab-4', 'tab-5'] as const
export type TabId = (typeof TAB_IDS)[number]
export const TAB_NAME_MAX = 14

export type WalletTab = {
  id: TabId
  name: string
}

export const DOC_KINDS = ['pdf', 'word', 'excel', 'image'] as const
export type DocKind = (typeof DOC_KINDS)[number]

export type TravelDocument = {
  id: string
  label: string
  fileName: string
  mimeType: string
  kind: DocKind
  blob: Blob
  thumbnail: Blob | null
  addedAt: number
  lastUsedAt: number
  bytes: number
}

export const LABEL_MAX = 42

export const LABEL_PRESETS = [
  'Passport',
  'ID(Taiwan)',
  'ID(Singapore)',
  'Booking',
  'Ticket',
  'Hotel',
  'Vaccine',
  'Itinerary',
  'Travel doc1',
  'Travel doc2',
  'Travel doc3',
  'Travel doc4',
  'Travel doc5',
] as const

export type LabelPreset = (typeof LABEL_PRESETS)[number]
