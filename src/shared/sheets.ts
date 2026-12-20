import type { Track } from './model'
export type Sheet = {
  id: string
  name: string
  catalogueOnly?: boolean
  cover?: string
  version: string
  difficulty: string
  key: string
  chords: string
  bpm: number
  pages: number
  credit: string
}
export type SheetResult = { rows: Sheet[]; images: string[] }
export const supportsSheets = (t?: Track) =>
  !!t &&
  !t.video &&
  (t.source === 'NC' ||
    t.source === 'QQ' ||
    (t.source === 'KG' &&
      /^[1-9]\d{0,15}$/.test(t.resourceId || '') &&
      Number.isSafeInteger(Number(t.resourceId))))
