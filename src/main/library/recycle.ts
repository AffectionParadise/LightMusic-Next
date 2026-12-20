import { trackChanged } from '../../core/queueTransfer'
import { ask } from '../decision'
import { planLyricRemoval } from '../downloads/lyricRemoval'
import { shell } from 'electron'
import { fileIdentity, pathKey } from './fileIdentity'
import { describeBytes } from '../../shared/download'
import { active } from '../../shared/model'
import type { Library } from './library'

async function identify(file: string) {
  if (!/[.](?:aiff?|m4[av]|mp[34]|wav|flac|ogg|opus|aac|webm|mkv|mov|flv|m3u8)$/i.test(file)) return
  return fileIdentity(file)
}
export async function recycle(lib: Library, ids: string[]) {
  const { s, data } = lib
  const en = s.prefs.language === 'en'
  const selected = new Set(ids)
  const valid = () => new Set(s.lists.find((l) => l.id === 'local')?.ids || [])
  const current = (file: string) => {
    const playing = data[active(s)?.id ?? '']?.path
    return playing && pathKey(playing) === pathKey(file)
  }
  const local = valid()
  const files = []
  for (const id of selected) {
    const file = data[id]?.path
    if (!local.has(id) || !file || current(file)) continue
    const key = await identify(file).catch(() => undefined)
    if (key && !current(key.file)) files.push({ file, key, id })
  }
  if (!files.length)
    return en
      ? 'No eligible files. The current track is protected.'
      : '没有可移入回收站的文件，已保护当前曲目'
  const paths = new Map(files.map(({ file, key }) => [pathKey(file), key.bytes]))
  const companions = await planLyricRemoval(
    lib,
    s.jobs.filter((job) => {
      const path = lib.published[job.id]
      return (
        job.kind !== 'lyrics' &&
        typeof path === 'string' &&
        paths.get(pathKey(path)) === (job.total || job.bytes)
      )
    })
  )
  const removed = new Set<string>()
  const moved = new Set<string>()
  const answer = await ask({
    kind: 'trash',
    danger: true,
    title: en
      ? 'Move ' + files.length + ' files to the trash?'
      : '将 ' + files.length + ' 个原文件移到回收站？',
    lyrics: companions.lyrics,
    description: companions.lyrics.length
      ? en
        ? 'Review the files below. Companion files are optional.'
        : '请核对原文件，可选择一并移除附带的歌词。'
      : en
        ? 'This affects the files on disk. Separate lyric and subtitle files are kept.'
        : '这会移走磁盘上的原文件，独立歌词和字幕文件会保留。',
    items: files.map(({ id, key }) => ({
      title: data[id].title,
      detail: key.file,
      badge: describeBytes(key.bytes)
    })),
    confirm: en ? 'Move to trash' : '移到回收站'
  })
  if (answer !== 'confirm' && answer !== 'trashLyrics' && answer !== 'trashAllLyrics'&&!answer.startsWith('companions:')) return ''
  for (const { id, key, file } of files) {
    try {
      if (
        (await identify(file))?.identity !== key.identity ||
        !s.lists.find((l) => l.id === 'local')?.ids.includes(id) ||
        current(file) ||
        current(key.file) ||
        data[id]?.path !== file
      )
        continue
      await shell.trashItem(key.file)
      removed.add(id)
      moved.add(pathKey(file))
      data[id].missing = true
      s.tracks[id].missing = true
      trackChanged(s, id)
    } catch {
      /* Retain inaccessible items in their original lists. */
    }
  }
  const lyricResult = await companions.trash(answer, moved)
  const list = s.lists.find((l) => l.id === 'local')
  if (list) list.ids = list.ids.filter((id) => !removed.has(id))
  const skipped = selected.size - removed.size
  return (
    (en
      ? 'Moved ' + removed.size + ' files, skipped ' + skipped
      : '已移到回收站 ' + removed.size + ' 个，跳过 ' + skipped + ' 个') + lyricResult
  )
}
