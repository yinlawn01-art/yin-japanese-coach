export const MAX_DOCUMENTS = 10
export const MAX_FILE_BYTES = 40 * 1024 * 1024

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

export const LABEL_PRESETS = [
  'Passport',
  'Visa',
  'Insurance',
  'Booking',
  'Ticket',
  'Hotel',
  'Vaccine',
  'Itinerary',
] as const

export type LabelPreset = (typeof LABEL_PRESETS)[number]
