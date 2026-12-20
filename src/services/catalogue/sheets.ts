import { createHash, randomInt } from 'node:crypto'
import { type Sheet, type SheetResult, supportsSheets } from '../../shared/sheets'
import type { Local } from '../../shared/model'
import { kgCatalogue } from './kgCatalogue'
import { chordSets, registerClips, scorePreview } from './kgScorePreview'
import { get, qqRequest, asRows } from './catalogue'
import { clean, obj, rowsOf } from '../media/remote'
const pictures = new Map<string, string>()
const seen = new WeakMap<Local, Set<string>>()
export const sheetImage = (key: string) => pictures.get(key)
function picture(raw: unknown, qq=false) {
  if (typeof raw !== 'string' || raw.length > 4096) return
  const url = URL.parse(raw.replace(/^http:/, 'https:'))
  if (
    !url ||
    url.protocol !== 'https:' ||
    url.port ||
    url.username ||
    url.password ||
    (qq ? !qqPage(raw) : !url.hostname.endsWith('.music.126.net'))
  )
    return
  const key = 'sheet-' + createHash('sha256').update(url.href).digest('hex')
  if (pictures.size >= 1024) pictures.delete(pictures.keys().next().value!)
  pictures.set(key, url.href)
  return 'light://art/' + key
}
const count = (v: unknown) =>
  Number.isSafeInteger(Number(v)) && Number(v) > 0 && Number(v) < 10000 ? Number(v) : 0
const qqPage = (url: unknown): url is string =>
  typeof url === 'string' &&
  /^https:\/\/y\.gtimg\.cn\/music\/photo_new\/T063M000[a-zA-Z0-9_-]{1,80}\.jpg$/.test(url)
// The renderer gets a temporary decimal handle, never a URL or an arbitrary score ID.
const qqPreviews = new WeakMap<Local, Map<string, { mid: string; pages: string[] }>>()
async function qqSheets(t: Local, mid: string, key?: string): Promise<SheetResult> {
  if (t.video || !/^[a-zA-Z0-9]{5,64}$/.test(mid)) throw Error('Unsupported song')
  if (key !== undefined) {
    const entry = qqPreviews.get(t)?.get(key)
    if (!entry || entry.mid !== mid) throw Error('Unknown sheet')
    return { rows: [], images: entry.pages.flatMap((url) => picture(url, true) || []) }
  }
  const d = await qqRequest(
    'music.mir.SheetMusicSvr',
    'GetMoreSheetMusic',
    {
      songMid: mid,
      begin: 0,
      end: 100,
      scoreType: -1,
      ttype: 0
    },
    AbortSignal.timeout(7500)
  )
  const handles = new Map<string, { mid: string; pages: string[] }>()
  const rows: Sheet[] = []
  const ids = new Set<string>()
  for (const r of asRows(d.result).slice(0, 100)) {
    const score = clean(r.scoreMID)
    if (r.songMID !== mid || !/^[a-zA-Z0-9]{1,64}$/.test(score) || ids.has(score) || !clean(r.scoreName))
      continue
    ids.add(score)
    const id = String(randomInt(1e12, 1e13))
    const pages = Array.isArray(r.picURLs) ? r.picURLs.slice(0, 50).filter(qqPage) : []
    handles.set(id, { mid, pages })
    rows.push({
      id,
      name: clean(r.scoreName),
      credit: clean(r.author),
      pages: pages.length,
      version: [r.strInsType, r.strScoreType, r.version].map(clean).filter(Boolean).join(' · '),
      key: clean(r.tonality2),
      difficulty: clean(r.difficulty),
      chords: '',
      bpm: 0
    })
  }
  qqPreviews.set(t, handles)
  return { rows, images: [] }
}

export async function sheets(t: Local, sheet?: string): Promise<SheetResult> {
  const id = String(t.remote?.id)
  if(t.source==='QQ')return qqSheets(t,id,sheet)
  if (t.source === 'KG') {
    if (
      t.video ||
      t.remote?.kgMixId !== id ||
      !supportsSheets({ ...t, resourceId: id })
    )
      throw Error('Unsupported song')
    if (sheet !== undefined) return scorePreview(t, id, sheet)
    const signal = AbortSignal.timeout(7500)
    const results = await Promise.allSettled(
      ['1', '2', '3', '4'].map(async (instruments) => {
        const d = await kgCatalogue('/opern/v1/detail/song_info', signal, {
          mixsongid: id,
          instruments,
          opern_level: '0'
        })
        if (String(d.mixsongid) !== id || !Array.isArray(d.list)) throw Error('Invalid sheet list')
        return { instrument: Number(instruments), list: rowsOf(d.list).slice(0, 50) }
      })
    )
    if (results.every((r) => r.status === 'rejected')) throw Error('Sheet service unavailable')
    const register = registerClips(t, id)
    const rows: Sheet[] = [],
      seen = new Set<string>()
    for (const result of results) {
      if (result.status === 'rejected') continue
      for (const row of result.value.list) {
        const instrument = row.instruments == null ? undefined : Number(row.instruments)
        if (instrument != null && instrument !== result.value.instrument) continue
        const opern = clean(row.opern_id),
          key = (instrument || 0) + ':' + opern,
          name = clean(row.opern_name)
        if (
          !name ||
          seen.has(key) ||
          !/^\d{1,16}_\d{1,8}_\d{1,20}$/.test(opern) ||
          !opern.startsWith(id + '_') ||
          String(row.mixsongid) !== id ||
          Number(row.status) !== 1 ||
          Number(row.can_play) !== 1 ||
          Number(row.privacy) !== 1
        )
          continue
        seen.add(key)
        const info = obj(row.opern_file_info)
        const levels = register(row.pre_download_file, instrument || 0)
        const preferred = levels.find((l) => l.level === Number(row.use_level)) || levels[0]
        rows.push({
          id: preferred?.id || key,
          name,
          instrument,
          levels,
          catalogueOnly: !preferred,
          chordSets: chordSets(row),
          credit: clean(row.opern_author),
          version: [row.opern_type_name, row.opern_draw_type_name].map(clean).filter(Boolean).join(' · '),
          difficulty: /^[012]$/.test(String(row.opern_level)) ? String(row.opern_level) : '',
          key: clean(row.original_tune || info.original_tune),
          chords: clean(info.extra_beat),
          pages: 0,
          bpm: count(info.extra_bpm)
        })
      }
    }
    return { rows, images: [] }
  }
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
