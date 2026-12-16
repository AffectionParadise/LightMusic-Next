import { Worker } from 'node:worker_threads'
import { maxArt, type TagDetails } from '../shared/tags'
import { dialog, app, nativeImage } from 'electron'
import { join } from 'node:path'
import { scan } from './media'
import type { Library } from './library'
import type { TagPatch, State } from '../shared/model'
import { parseLyric, type Line } from '../core/lyrics'
function task<T>(path: URL, workerData: unknown, signal?: AbortSignal) {
  return new Promise<T>((resolve, reject) => {
    signal?.throwIfAborted()
    const worker = new Worker(path, { workerData })
    const abort = () => {
      void worker.terminate()
    }
    signal?.addEventListener('abort', abort, { once: true })
    worker.once('message', resolve)
    worker.once('error', reject)
    worker.once('exit', () => {
      signal?.removeEventListener('abort', abort)
      reject(Error('任务已结束'))
    })
  })
}
function tagFiles(lib: Library, ids: string[]) {
  return [...new Set(ids)].flatMap((id) => {
    const t = lib.data[id]
    return t?.path && !t.source && !t.video ? [t.path] : []
  })
}
export function readTags(lib: Library, ids: string[]) {
  return task<TagDetails>(new URL('./metadata.js', import.meta.url), { files: tagFiles(lib, ids) })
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
    const { response } = await dialog.showMessageBox({
      type: 'question',
      buttons: en ? ['Cancel', 'Back up and save'] : ['取消', '备份并写入'],
      defaultId: 0,
      cancelId: 0,
      message: en
        ? 'Change tags in ' + files.length + ' files?'
        : '修改 ' + files.length + ' 个原始音乐文件的标签？',
      detail:
        (en
          ? 'A .bak copy will be kept beside each original.\n'
          : '将在原文件旁保留带 .bak 后缀的备份。\n') +
        files.slice(0, 8).join('\n') +
        (files.length > 8 ? '\n…' : '')
    })
    if (response !== 1) return ''
    const written = await task<string[]>(new URL('./metadata.js', import.meta.url), { files, patch })
    if (written.length) lib.add(await scan(written, { ...lib.s.prefs, minimum: 0 }, cache))
    if (written.length !== files.length) {
      const saved = new Set(written),
        failed = files.filter((path) => !saved.has(path))
      await dialog.showMessageBox({
        type: 'warning',
        message: en ? 'Skipped ' + failed.length + ' files' : '有 ' + failed.length + ' 个文件未写入',
        detail:
          (en
            ? 'Check file access, format and tag support. Original files are kept.'
            : '请检查文件权限、格式及字段兼容性。未写入的原始文件已保留。') +
          '\n' +
          failed.slice(0, 20).join('\n') +
          (failed.length > 20 ? '\n…' : ''),
        buttons: [en ? 'OK' : '知道了']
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
let sourceText = ''
export function lyricText() {
  return sourceText
}
export function displayLyrics(
  s: State,
  refresh: () => void,
  source?: Partial<import('../services/lyricFormats').LyricsData>
) {
  if (source) {
    s.lyricFormat = source.format
    sourceText = source.sourceText ?? source.rawTtml ?? source.lyric ?? ''
    raw = parseLyric(source.lyric ?? '', source.translation, source.roman, source.voices)
  }
  conversion?.abort()
  const { romaji, script, traditionalLyric } = s.prefs
  function prepare(l: Line): Line {
    return {
      ...l,
      ...(l.backing && { backing: l.backing.map(prepare) }),
      romanWords: romaji ? l.romanWords : undefined,
      roman: romaji ? l.roman : undefined
    }
  }
  s.lines = raw.map(prepare)
  if (!raw.length || (!romaji && !traditionalLyric && script === 'original')) return
  const token = s.session,
    ctrl = (conversion = new AbortController())
  const dict = join(app.getAppPath(), 'node_modules/kuromoji/dict')
  void task<Line[]>(
    new URL('./language.js', import.meta.url),
    { lines: s.lines, script, romaji, traditionalLyric, dict },
    ctrl.signal
  )
    .then((lines) => {
      if (!ctrl.signal.aborted && s.session === token) {
        s.lines = lines
        refresh()
      }
    })
    .catch(() => {
      if (!ctrl.signal.aborted && s.session === token) {
        s.error = '歌词转换失败，已保留原文'
        refresh()
      }
    })
}
