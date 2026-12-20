import { createHash } from 'node:crypto'
import { readFile, readdir } from 'node:fs/promises'
import { basename, dirname, extname } from 'node:path'
import { shell } from 'electron'
import { companionBit, isCompanionAnswer } from '../../shared/decision'
import type { DecisionAnswer } from '../../shared/decision'
import { isLyricFormat, lyricExtensions } from '../../shared/lyricFiles'
import { active, type Job } from '../../shared/model'
import { fileIdentity, pathKey } from '../library/fileIdentity'
import type { Library } from '../library/library'

type Source = Pick<Library, 's' | 'data' | 'published'>
type Snapshot = NonNullable<Awaited<ReturnType<typeof fileIdentity>>>
type Receipt = NonNullable<Job['lyricFiles']>[number]
const stem = (file: string) => file.slice(0, file.length - extname(file).length)
const validSuffix = (suffix: string) =>
  typeof suffix === 'string' && isLyricFormat(suffix.replace(/^(trans|roma)\./, ''))

async function inspectLyric(path: string, receipt?: Receipt) {
  const snapshot = await fileIdentity(path)
  if (!snapshot || !snapshot.bytes || snapshot.bytes > 8 * 1024 * 1024) return
  if (receipt) {
    if (receipt.bytes !== snapshot.bytes) return
    const bytes = await readFile(snapshot.file)
    if (createHash('sha256').update(bytes).digest('hex') !== receipt.sha256) return
  }
  return snapshot
}

// Older downloads recorded the main lyric format only. Never glob the song
// prefix or accept arbitrary readable subtitle extensions as download outputs.
const legacySuffixes = ['lrc', ...lyricExtensions.flatMap((ext) => ['trans.' + ext, 'roma.' + ext])]

export async function planLyricRemoval(lib: Source, parents: Job[]) {
  const owners = new Set(parents)
  const folders = new Map<string, Set<string>>()
  const targets = new Map<
    string,
    Snapshot & {
      owner: Job
      path: string
      inferred: boolean
      receipt?: Receipt
      suffix: string
    }
  >()
  // Do not consume a standalone lyric job or a different recording sharing the
  // stem. At execution time only successfully trashed parents stop protecting it.
  function protectedFiles(removed?: Set<string>) {
    const files = new Set<string>()
    const stems = new Set<string>()
    for (const other of lib.s.jobs) {
      const path = lib.published[other.id]
      if (typeof path !== 'string') continue
      const key = pathKey(path)
      files.add(key)
      if (other.kind === 'video' || (owners.has(other) && (!removed || removed.has(key)))) continue
      const base = stem(key)
      if (other.kind !== 'lyrics') stems.add(base)
      if (Array.isArray(other.lyricFiles)) {
        for (const receipt of other.lyricFiles.slice(0, 4))
          if (receipt && validSuffix(receipt.suffix)) files.add(base + '.' + receipt.suffix)
      } else if (other.lyricFormat && isLyricFormat(other.lyricFormat)) {
        files.add(base + '.' + other.lyricFormat)
      }
    }
    const playing = lib.data[active(lib.s)?.id || '']?.path
    if (playing) stems.add(stem(pathKey(playing)))
    return (path: string, file: string) => files.has(pathKey(file)) || stems.has(stem(pathKey(path)))
  }
  const blocked = protectedFiles()
  for (const owner of owners) {
    const path = lib.published[owner.id]
    if (
      owner.kind === 'video' ||
      owner.state !== '已完成' ||
      typeof path !== 'string' ||
      basename(path) !== owner.fileName
    )
      continue
    const base = stem(path)
    async function add(suffix: string, inferred: boolean, receipt?: Receipt) {
      if (!validSuffix(suffix) && !(suffix === 'cover.png' && receipt && receipt === owner.coverFile))
        return
      const file = base + '.' + suffix
      if (blocked(path, file)) return
      const snapshot = await inspectLyric(file, receipt).catch(() => undefined)
      if (!snapshot || blocked(path, snapshot.file)) return
      const key = pathKey(snapshot.file)
      if (!targets.has(key) || !inferred)
        targets.set(key, { ...snapshot, owner, path, inferred, receipt, suffix })
    }
    if (owner.coverFile?.suffix === 'cover.png') await add('cover.png', false, owner.coverFile)
    if (Array.isArray(owner.lyricFiles)) {
      for (const receipt of owner.lyricFiles.slice(0, 4)) {
        if (receipt) await add(receipt.suffix, false, receipt)
      }
    } else if (
      owner.lyricFiles === undefined &&
      owner.kind !== 'lyrics' &&
      owner.lyricFormat &&
      isLyricFormat(owner.lyricFormat)
    ) {
      await add(owner.lyricFormat, false)
      const dir = dirname(base)
      let names = folders.get(dir)
      if (!names) {
        names = new Set(await readdir(dir).catch(() => []))
        folders.set(dir, names)
      }
      for (const suffix of legacySuffixes)
        if (suffix !== owner.lyricFormat && names.has(basename(base) + '.' + suffix))
          await add(suffix, true)
    }
  }
  const lyrics = Array.from(targets.values(), ({ file, bytes, inferred, suffix }) => ({
    path: file,
    ...(!inferred && companionBit(file) !== companionBit('.' + suffix)
      ? { bit: companionBit('.' + suffix) }
      : {}),
    bytes,
    inferred
  }))
  async function trash(answer: DecisionAnswer, removed: Set<string>) {
    const mask =
      answer === 'trashAllLyrics'
        ? 23
        : answer === 'trashLyrics'
          ? 7
          : isCompanionAnswer(answer)
            ? Number(answer.slice(11))
            : 0
    if (!mask) return ''
    let moved = 0,
      kept = 0
    for (const target of targets.values()) {
      if (!(mask & (target.inferred ? 16 : companionBit('.' + target.suffix)))) continue
      kept++
      const { owner, path, file } = target
      if (!removed.has(pathKey(path))) continue
      try {
        const now = await inspectLyric(file, target.receipt)
        if (
          now?.identity !== target.identity ||
          !lib.s.jobs.includes(owner) ||
          owner.state !== '已完成' ||
          lib.published[owner.id] !== path ||
          protectedFiles(removed)(path, file)
        )
          continue
        await shell.trashItem(file)
        moved++
        kept--
      } catch {
        // Never permanently delete a companion when the OS trash is unavailable.
      }
    }
    if (mask & 8)
      return lib.s.prefs.language === 'en'
        ? '. Companion files moved: ' + moved + ', kept: ' + kept
        : '，移走 ' + moved + ' 个附属文件，保留 ' + kept + ' 个'
    return lib.s.prefs.language === 'en'
      ? '. Moved ' + moved + ' lyric files to trash' + (kept ? ', kept ' + kept : '')
      : '，另移走 ' + moved + ' 份歌词' + (kept ? '，保留 ' + kept + ' 份歌词' : '')
  }
  return { lyrics, trash }
}
