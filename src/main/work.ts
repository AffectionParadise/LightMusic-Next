import { needsFurigana, sourceFurigana } from '../core/furigana'
import { needsReading, allowHanReadings, parseReadings } from '../core/japanese'
import { task, metadataTask } from './worker'
import { maxArt, type TagDetails } from '../shared/tags'
import { ask } from './decision'
import { app, nativeImage } from 'electron'
import { join } from 'node:path'
import { scan } from './playback/media'
import type { Library } from './library/library'
import type { Local, TagPatch, State } from '../shared/model'
import { parseLyric, type Line } from '../core/lyrics'
import { placeLyric } from '../core/lyricSync'
function tagFiles(lib: Library, ids: string[]) {
  return [...new Set(ids)].flatMap((id) => {
    const t = lib.data[id]
    return t?.path && !t.source && !t.video ? [t.path] : []
  })
}
export function readTags(lib: Library, ids: string[]) {
  return metadataTask<TagDetails>({ files: tagFiles(lib, ids) })
}
let busy = false
export async function editTags(lib: Library, ids: string[], patch: TagPatch, cache: string) {
  const files = tagFiles(lib, ids),
    en = lib.s.prefs.language === 'en'
  if (!files.length || !Object.keys(patch).length) return en ? 'No changes' : '没有需要保存的更改'
  if (busy) return en ? 'Already saving tags' : '上一批标签仍在保存'
  if (patch.cover) {
    const bytes = Buffer.from(patch.cover.split(',')[1], 'base64')
    if (
      bytes.length > maxArt ||
      !bytes
        .subarray(0, patch.cover.startsWith('data:image/png;') ? 8 : 3)
        .equals(
          Buffer.from(patch.cover.startsWith('data:image/png;') ? '89504e470d0a1a0a' : 'ffd8ff', 'hex')
        ) ||
      nativeImage.createFromBuffer(bytes).isEmpty()
    )
      return en ? 'Invalid cover image' : '封面图片无效'
  }
  busy = true
  try {
    const selection = new Map(ids.map(id => [id, lib.data[id]]))
    const originals = new Map<string, Local>()
    const expected = new Map<string, { bytes: number; modified: number }>()
    for (const [id, song] of selection) {
      if (song?.path && song.bytes !== undefined && song.modified !== undefined) {
        originals.set(id, song)
        expected.set(song.path, { bytes: song.bytes, modified: song.modified })
      }
    }
    const answer = await ask({
      kind: 'edit',
      title: en ? 'Change tags in ' + files.length + ' files?' : '修改 ' + files.length + ' 个原始音乐文件的标签？',
      description: en ? 'A .bak copy will be kept beside each original.' : '将在原文件旁保留带 .bak 后缀的备份。',
      items: files.map((title) => ({ title })),
      confirm: en ? 'Back up and save' : '备份并写入'
    })
    if (answer !== 'confirm') return ''
    if (ids.some(id => selection.get(id) !== lib.data[id]))
      return en ? 'Selection changed. Open the tag editor again.' : '曲目已变化，请重新打开标签编辑器。'
    const written = await metadataTask<string[]>({ files, patch, expected })
    if (written.length) lib.add(await scan(written, { ...lib.s.prefs, minimum: 0 }, cache), { originals, patch })
    if (written.length !== files.length) {
      const saved = new Set(written),
        failed = files.filter((path) => !saved.has(path))
      await ask({
        kind: 'warning',
        title: en ? 'Skipped ' + failed.length + ' files' : '有 ' + failed.length + ' 个文件未写入',
        description: en ? 'Rescan files that have changed. Check file access, format and tag support. Original files are kept.'
          : '文件有变化时请重新扫描。请检查文件权限、格式及字段兼容性。未写入的原始文件已保留。',
        items: failed.map((title) => ({ title }))
      })
    }
    return en
      ? 'Saved ' + written.length + ', skipped or failed ' + (files.length - written.length)
      : '已保存 ' + written.length + ' 个文件，跳过或失败 ' + (files.length - written.length) + ' 个'
  } finally {
    busy = false
  }
}
let conversion: AbortController | undefined
let raw: Line[] = []
let renderedScript: string | undefined
let sourceText = ''
let graphic: Buffer | undefined
let graphicRevision = 0
export function lyricGraphic() {
  return graphic?.toString('base64') ?? ''
}
export function lyricText() {
  return sourceText
}
export function placeCurrentLyric(s: State, refresh: () => void, revision: number, index: number, ms: number) {
  if (s.lyricRevision !== revision || s.loadingLyrics) return false
  const updated = placeLyric(raw, index, ms, s.duration, s.prefs.offset)
  if (!updated) return false
  raw = updated
  s.lyricRevision = revision + 1
  renderedScript = undefined
  displayLyrics(s, refresh)
  return true
}
export function displayLyrics(
  s: State,
  refresh: () => void,
  source?: Partial<import('../services/lyrics/lyricFormats').LyricsData>
) {
  if (source) {
    s.lyricRevision = (s.lyricRevision ?? 0) + 1
    // Keep the review selection across corrections, never across source replacements.
    s.lyricDocument = s.lyricRevision
    renderedScript = undefined
    s.loadingLyrics = false
    s.lyricFormat = source.format
    graphic = source.graphic
    s.lyricGraphic = graphic ? ++graphicRevision : undefined
    sourceText = source.sourceText ?? source.rawTtml ?? source.lyric ?? ''
    raw = parseLyric(source.lyric ?? '', source.translation, source.roman, source.voices, source.kana)
  }
  conversion?.abort()
  const { romaji, furigana, script, traditionalLyric } = s.prefs
  const mode = s.songReadings?.mode || 'auto'
  const generate = romaji && mode !== 'provided'
  const allowHan = (generate || furigana) && allowHanReadings(raw, mode === 'provided' ? 'auto' : mode)
  const overrides =
    generate && s.songReadings?.corrections ? parseReadings(s.songReadings.corrections) : undefined
  function prepare(l: Line): Line {
    return {
      ...l,
      ...(l.backing && { backing: l.backing.map(prepare) }),
      furigana: furigana ? sourceFurigana(l, allowHan) : undefined,
      kana: undefined,
      romanWords: romaji ? l.romanWords : undefined,
      providedRoman: !romaji ? l.roman : undefined,
      providedRomanWords: !romaji ? l.romanWords : undefined,
      roman: romaji
        ? l.roman?.trim()
          ? l.roman
          : overrides?.get(l.text.trim().normalize('NFKC'))
        : undefined
    }
  }
  const prepared = raw.map(prepare)
  const needsJapanese = prepared.some(
    (l) => (generate && needsReading(l, allowHan)) || (furigana && needsFurigana(l, allowHan))
  )
  const target = traditionalLyric ? 'tw' : script
  s.preparingReadings = needsJapanese
  if (!raw.length || (target === 'original' && !needsJapanese)) {
    s.lines = prepared
    renderedScript = target
    return
  }
  // An annotation-only change must not publish the unconverted document for
  // one worker round trip. New documents and script changes never reuse it.
  if (renderedScript !== target) {
    s.lines = prepared
    renderedScript = undefined
  }
  // A deferred stream can start while the same lyric document is converting.
  // Changing the document or the language settings aborts this exact job.
  const ctrl = (conversion = new AbortController())
  const dict = join(app.getAppPath(), 'node_modules/kuromoji/dict')
  void task<Line[]>(
    new URL('./language.js', import.meta.url),
    {
      lines: prepared,
      script,
      romaji: generate,
      furigana,
      traditionalLyric,
      dict,
      allowHan,
      dictionary: s.readingDictionary
    },
    ctrl.signal
  )
    .then((lines) => {
      if (!ctrl.signal.aborted) {
        renderedScript = target
        s.lines = lines
        s.preparingReadings = false
        refresh()
      }
    })
    .catch(() => {
      if (!ctrl.signal.aborted) {
        s.lines = prepared
        renderedScript = undefined
        s.preparingReadings = false
        s.error = '歌词转换失败，已保留原文'
        refresh()
      }
    })
}
