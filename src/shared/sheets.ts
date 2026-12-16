import type { Track } from './model'
export type Sheet = {
  id: string
  name: string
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
export const supportsSheets = (t?: Track) => t?.source === 'NC' && !t.video
