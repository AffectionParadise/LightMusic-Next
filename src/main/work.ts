import { needsFurigana, sourceFurigana } from '../core/furigana'
import { needsReading, allowHanReadings, parseReadings } from '../core/japanese'
import { task, metadataTask } from './worker'
import { maxArt, type TagDetails } from '../shared/tags'
import { ask } from './decision'
import { app, nativeImage } from 'electron'
import { join } from 'node:path'
import { scan } from './playback/localConversion'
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
let rendered: {
  source: Line[]
  lines: Line[]
  script: string
  complete?: Line[]
  mode: string
  corrections?: string
  dictionary: State['readingDictionary']
} | undefined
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
    // 校正期间保留审阅选择，更换来源时清除。
    s.lyricDocument = s.lyricRevision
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
  function prepare(l: Line, withKana: boolean): Line {
    return {
      ...l,
      ...(l.backing && { backing: l.backing.map(child => prepare(child, withKana)) }),
      furigana: withKana ? sourceFurigana(l, allowHan, true) : undefined,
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
  const prepared = raw.map(line => prepare(line, furigana))
  const needsJapanese = prepared.some(
    (l) => (generate && needsReading(l, allowHan)) || (furigana && needsFurigana(l, allowHan))
  )
  const target = traditionalLyric ? 'tw' : script
  // 换文档和校时均会替换原始数组。只合并同一份原稿、同一字形且仍在显示的行，不能按时间或文本猜测对应关系。
  const previous = rendered?.source === raw && rendered.script === target && rendered.lines === s.lines
    ? rendered : undefined
  const corrections = s.songReadings?.corrections
  const dictionary = s.readingDictionary
  const cached = previous && previous.mode === mode && previous.corrections === corrections &&
    previous.dictionary === dictionary ? previous.complete : undefined
  s.preparingReadings = needsJapanese && !cached
  function annotate(lines: Line[], shown: Line[], keepGenerated: boolean): Line[] {
    return lines.map((line, i) => {
      const prior = shown[i]
      return {
        ...line,
        text: prior.text,
        words: prior.words,
        roman: line.roman ?? (generate && keepGenerated ? prior.roman : undefined),
        furigana: !furigana || line.text.length !== prior.text.length
          ? undefined : (keepGenerated && prior.furigana) || line.furigana,
        ...(line.backing && prior.backing && { backing: annotate(line.backing, prior.backing, keepGenerated) })
      }
    })
  }
  function publish(lines: Line[], complete?: Line[]) {
    s.lines = lines
    rendered = { source: raw, lines, script: target, mode, corrections, dictionary, complete }
  }
  // 现成读音无需等待其他行加载日语词典。工作线程仍接收原稿，以免用繁简转换后的文字查词。
  if (previous) publish(annotate(prepared, cached ?? previous.lines, !!cached), cached)
  else if (target === 'original' || !raw.length) publish(prepared)
  else {
    s.lines = prepared
    rendered = undefined
  }
  if (rendered && (!needsJapanese || cached)) return
  // 生成罗马音已需载入整套词典。同一任务算出对应的假名，未开启的注音只留在本份文档内，
  // 不发给窗口。换源、校时、字形或读音规则变化时均重新计算。
  const both = needsJapanese && generate
  // 延后供流可能在同一歌词文档转换时启动。修改文档或语言设置会中止本次任务。
  const ctrl = (conversion = new AbortController())
  const { lyricDocument, lyricRevision, lines: pending } = s
  const current = () => conversion === ctrl && !ctrl.signal.aborted && pending === s.lines &&
    lyricDocument === s.lyricDocument && lyricRevision === s.lyricRevision
  const dict = join(app.getAppPath(), 'node_modules/kuromoji/dict')
  void task<Line[]>(
    new URL('./language.js', import.meta.url),
    {
      lines: both && !furigana ? raw.map(line => prepare(line, true)) : prepared,
      script,
      romaji: generate,
      furigana: furigana || both,
      traditionalLyric,
      dict,
      allowHan,
      dictionary: s.readingDictionary
    },
    ctrl.signal
  )
    .then((lines) => {
      if (current()) {
        if (both) publish(annotate(prepared, lines, true), lines)
        else publish(lines)
        s.preparingReadings = false
        refresh()
      }
    })
    .catch(() => {
      if (current()) {
        s.preparingReadings = false
        s.error = previous ? '歌词注音失败，已保留已有歌词' : '歌词转换失败，已保留原文'
        refresh()
      }
    })
}
