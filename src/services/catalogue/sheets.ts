import { createHash } from 'node:crypto'
import { type Sheet, type SheetResult, supportsSheets } from '../../shared/sheets'
import type { Local } from '../../shared/model'
import { get } from './catalogue'
import { clean, obj, rowsOf } from '../media/remote'
const pictures = new Map<string, string>()
const seen = new WeakMap<Local, Set<string>>()
export const sheetImage = (key: string) => pictures.get(key)
function picture(raw: unknown) {
  if (typeof raw !== 'string' || raw.length > 4096) return
  const url = URL.parse(raw.replace(/^http:/, 'https:'))
  if (
    !url ||
    url.protocol !== 'https:' ||
    url.port ||
    url.username ||
    url.password ||
    !url.hostname.endsWith('.music.126.net')
  )
    return
  const key = 'sheet-' + createHash('sha256').update(url.href).digest('hex')
  if (pictures.size >= 1024) pictures.delete(pictures.keys().next().value!)
  pictures.set(key, url.href)
  return 'light://art/' + key
}
const count = (v: unknown) =>
  Number.isSafeInteger(Number(v)) && Number(v) > 0 && Number(v) < 10000 ? Number(v) : 0
export async function sheets(t: Local, sheet?: string): Promise<SheetResult> {
  const id = String(t.remote?.id)
  if (!supportsSheets(t) || !/^\d{1,24}$/.test(id)) throw Error('Unsupported song')
  if (sheet !== undefined && !seen.get(t)?.has(sheet)) throw Error('Unknown sheet')
  const url =
    'https://music.163.com/api/music/sheet/' +
    (sheet ? 'preview/info?id=' + sheet : 'list/v1?id=' + id + '&abTest=b')
  const result = await get(url, AbortSignal.timeout(12000))
  if (result.code !== 200) throw Error('Sheet service unavailable')
  if (sheet) {
    if (!Array.isArray(result.data)) throw Error('Invalid preview')
    return {
      rows: [],
      images: rowsOf(result.data)
        .slice(0, 100)
        .flatMap((r) => {
          const img = picture(r.url)
          return img ? [img] : []
        })
    }
  }
  const data = obj(result.data)
  if (data.errorCode && Number(data.errorCode) !== 0 && Number(data.errorCode) !== 200)
    throw Error('Sheet service unavailable')
  const values = data.musicSheetSimpleInfoVOS
  if (values !== null && !Array.isArray(values)) throw Error('Invalid sheet list')
  const rows: Sheet[] = []
  const ids = new Set<string>()
  for (const row of rowsOf(values).slice(0, 200)) {
    const key = String(row.id)
    if (!/^\d{1,24}$/.test(key) || ids.has(key) || !clean(row.name)) continue
    ids.add(key)
    rows.push({
      id: key,
      name: clean(row.name),
      credit: clean(row.sourceDesc),
      cover: picture(row.coverImageUrl),
      version: clean(row.playVersion),
      difficulty: clean(row.difficulty),
      key: clean(row.musicKey),
      chords: clean(row.chordName),
      pages: count(row.totalPageSize),
      bpm: count(row.bpm)
    })
  }
  seen.set(t, ids)
  return { rows, images: [] }
}
