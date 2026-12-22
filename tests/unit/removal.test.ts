import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  renameSync,
  symlinkSync,
  writeFileSync
} from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { shell } from 'electron'
import type { Job } from '../../src/shared/model'
import type { Decision } from '../../src/shared/decision'
import { commandSchema } from '../../src/main/commands'
import { Library } from '../../src/main/library/library'
import { Downloads } from '../../src/main/downloads/downloads'
import { answerDecision, ask, connectDecisions, disconnectDecisions } from '../../src/main/decision'
import { recycle } from '../../src/main/library/recycle'
import { entries } from '../../src/core/queue'

vi.mock('electron', () => ({ shell: { trashItem: vi.fn() }, dialog: {} }))
let dir: string, lib: Library, downloads: Downloads
const trash = vi.mocked(shell.trashItem)

beforeEach(() => {
  dir = realpathSync.native(mkdtempSync(join(tmpdir(), 'lightmusic-test-')))
  lib = new Library(dir)
  downloads = new Downloads(lib, () => {})
  trash.mockReset()
})
afterEach(() => disconnectDecisions())

function download(id: string, fileName = id + '.flac', kind: Job['kind'] = 'music') {
  const path = join(dir, fileName)
  const job: Job = { id, kind, title: id, bytes: 6, total: 6, state: '已完成', fileName }
  if (!existsSync(path)) writeFileSync(path, 'sample')
  lib.published[id] = path
  lib.s.jobs.push(job)
  return { job, path }
}

function decide(
  answer: 'confirm' | 'cancel' | 'trash' | 'trashLyrics' | 'trashAllLyrics',
  review?: (d: Decision) => void
) {
  let seen: Decision | undefined
  connectDecisions(({ token, decision }) => {
    if (!decision) return
    seen = decision
    review?.(decision)
    answerDecision(token, answer)
  })
  return () => seen
}

function play(path: string) {
  lib.add([{ id: 'local-a', title: 'local', artist: '', album: '', duration: 1, format: 'FLAC', path }])
  lib.s.lists[0].ids.push('local-a')
  lib.s.queue = entries(['local-a'])
  lib.s.current = lib.s.queue[0].key
}

it('keeps files on cancellation and on the default records-only path', async () => {
  const { job, path } = download('a')
  decide('cancel')
  await downloads.remove([job])
  expect(lib.s.jobs).toEqual([job])
  expect(lib.published.a).toBe(path)
  decide('confirm')
  await downloads.remove([job])
  expect(lib.s.jobs).toHaveLength(0)
  expect(lib.published.a).toBeUndefined()
  expect(trash).not.toHaveBeenCalled()
  expect(existsSync(path)).toBe(true)
})

it('requires explicit job IDs for selected removal and reserves clearing for clearJobs', () => {
  const base = { type: 'manageJobs', action: 'remove' }
  expect(commandSchema.safeParse(base).success).toBe(false)
  expect(commandSchema.safeParse({ ...base, jobIds: [] }).success).toBe(false)
  expect(commandSchema.safeParse({ ...base, jobIds: ['a'], recordsOnly: true }).success).toBe(false)
  expect(commandSchema.safeParse({ ...base, jobIds: ['a'] }).success).toBe(true)
  expect(commandSchema.safeParse({ type: 'clearJobs' }).success).toBe(true)
})

it('reviews media and lyrics but defaults to keeping both and still allows undo', async () => {
  const { job, path } = download('keyboard')
  job.lyricFormat = 'lrc'
  const lyric = join(dir, 'keyboard.lrc')
  writeFileSync(lyric, 'lyrics')
  const cancelled = decide('cancel')
  await downloads.remove([job])
  expect(cancelled()?.files).toEqual({ count: 1, bytes: 6 })
  expect(cancelled()?.lyrics).toHaveLength(1)
  expect(lib.s.jobs).toEqual([job])
  decide('confirm')
  await downloads.remove([job])
  expect(lib.s.jobs).toEqual([])
  expect(lib.s.downloadsUndo).toBe(1)
  expect(trash).not.toHaveBeenCalled()
  expect(existsSync(path)).toBe(true)
  expect(existsSync(lyric)).toBe(true)
  downloads.restore()
  expect(lib.s.jobs).toEqual([job])
  expect(lib.published.keyboard).toBe(path)
})

it('keeps current, shared, unlinked, mismatched and invalid files out of the trash option', async () => {
  const a = download('a'),
    b = download('b'),
    c = download('c'),
    d = download('d')
  const e = download('e', 'e.txt'),
    f = download('f'),
    g = download('g')
  download('alias', 'b.flac')
  play(a.path)
  delete lib.published.c
  writeFileSync(d.path, 'changed')
  f.job.state = '中断'
  g.job.total = g.job.bytes = 0
  const seen = decide('cancel')
  await downloads.remove([a.job, b.job, c.job, d.job, e.job, f.job, g.job])
  expect(seen()?.files).toEqual({ count: 0, bytes: 0 })
  expect(seen()?.items?.every((i) => i.reason)).toBe(true)
  expect(trash).not.toHaveBeenCalled()
})

it('does not follow links, guess paths from file names or trust directories', async () => {
  const a = download('a'),
    b = download('b')
  const dirPath = join(dir, 'folder')
  mkdirSync(dirPath)
  renameSync(a.path, join(dir, 'sample.flac'))
  symlinkSync(dirPath, a.path, process.platform === 'win32' ? 'junction' : 'dir')
  renameSync(b.path, join(dir, 'demo.flac'))
  mkdirSync(b.path)
  const seen = decide('cancel')
  await downloads.remove([a.job, b.job])
  expect(seen()?.files?.count).toBe(0)
  expect(trash).not.toHaveBeenCalled()
})

it('deduplicates selected paths, updates the local index and never targets adjacent files', async () => {
  const a = download('a'),
    b = download('b', 'a.flac'),
    c = download('song', 'song.lrc', 'lyrics'),
    d = download('clip', 'clip.mp4', 'video')
  writeFileSync(join(dir, 'a.lrc'), 'lyrics')
  play(a.path)
  lib.s.queue = []
  lib.s.lists[1].ids.push('local-a')
  const seen = decide('trash')
  await downloads.remove([a.job, b.job, c.job, d.job])
  expect(seen()?.files).toEqual({ count: 3, bytes: 18 })
  expect(trash.mock.calls.flat()).toEqual([a.path, c.path, d.path])
  expect(lib.s.jobs).toEqual([])
  expect(lib.s.lists[0].ids).toEqual([])
  expect(lib.s.tracks['local-a'].missing).toBe(true)
  expect(lib.s.lists[1].ids).toEqual(['local-a'])
})

it('keeps failed, replaced, newly playing, relinked and newly shared records during a batch', async () => {
  const a = download('a'),
    b = download('b'),
    c = download('c'),
    d = download('d'),
    e = download('e'),
    f = download('f')
  trash.mockRejectedValueOnce(new Error('no trash'))
  decide('trash', () => {
    renameSync(b.path, join(dir, 'old.flac'))
    writeFileSync(b.path, 'newest')
    play(c.path)
    lib.published.d = join(dir, 'renamed.flac')
    download('alias', 'e.flac')
  })
  const result = await downloads.remove([a.job, b.job, c.job, d.job, e.job, f.job])
  expect(trash.mock.calls.flat()).toEqual([a.path, f.path])
  expect(lib.s.jobs.map((j) => j.id)).toEqual(['a', 'b', 'c', 'd', 'e', 'alias'])
  expect(lib.published.a).toBe(a.path)
  expect(existsSync(a.path)).toBe(true)
  expect(result).toContain('5')
})

it.each(['trash', 'trashLyrics', 'trashAllLyrics'] as const)(
  'keeps unconfirmed legacy companions on %s',
  async (answer) => {
    const { job, path } = download('a')
    job.lyricFormat = 'yrc'
    const files = [
      'a.yrc',
      'a.trans.lrc',
      'a.roma.yrc',
      'a.lrc',
      'a.jpg',
      'a.txt',
      'a (1).lrc',
      'a.trans.exe'
    ].map((n) => join(dir, n))
    for (const file of files) writeFileSync(file, 'lyrics')
    const seen = decide(answer)
    await downloads.remove([job])
    expect(
      seen()
        ?.lyrics?.filter((l) => !l.inferred)
        .map((l) => l.path)
    ).toEqual([files[0]])
    expect(seen()?.lyrics?.filter((l) => l.inferred)).toHaveLength(3)
    const count = answer === 'trash' ? 0 : answer === 'trashLyrics' ? 1 : 4
    expect(trash.mock.calls.flat().sort()).toEqual([path, ...files.slice(0, count)].sort())
  }
)

it('keeps every lyric if audio removal fails, and rechecks each companion after the prompt', async () => {
  const a = download('a'),
    b = download('b')
  for (const { job } of [a, b]) {
    job.lyricFormat = 'yrc'
    for (const suffix of ['yrc', 'lrc', 'trans.lrc', 'roma.yrc'])
      writeFileSync(join(dir, job.id + '.' + suffix), 'lyrics')
  }
  trash.mockRejectedValueOnce(Error('Audio in use'))
  decide('trashAllLyrics', () => {
    renameSync(join(dir, 'b.yrc'), join(dir, 'backup.yrc'))
    writeFileSync(join(dir, 'b.yrc'), 'newest')
    download('translation', 'b.trans.lrc', 'lyrics')
  })
  const result = await downloads.remove([a.job, b.job])
  expect(trash.mock.calls.flat().sort()).toEqual(
    [a.path, b.path, join(dir, 'b.lrc'), join(dir, 'b.roma.yrc')].sort()
  )
  expect(lib.s.jobs.map((j) => j.id)).toEqual(['a', 'translation'])
  expect(result).toContain('保留 6 份歌词')
})

it('requires a separate choice for old translations if the main lyric has gone missing', async () => {
  const { job, path } = download('old')
  job.lyricFormat = 'yrc'
  const extra = join(dir, 'old.trans.lrc')
  writeFileSync(extra, 'translation')
  const seen = decide('trashAllLyrics')
  await downloads.remove([job])
  expect(seen()?.lyrics).toEqual([{ path: extra, bytes: 11, inferred: true }])
  expect(trash.mock.calls.flat()).toEqual([path, extra])
})

it('reports a failed lyric move, keeps that lyric and continues with the other files', async () => {
  const { job, path } = download('song')
  job.lyricFormat = 'krc'
  const main = join(dir, 'song.krc'),
    roman = join(dir, 'song.roma.lrc')
  writeFileSync(main, 'main')
  writeFileSync(roman, 'reading')
  trash.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('locked'))
  decide('trashAllLyrics')
  const message = await downloads.remove([job])
  expect(trash.mock.calls.flat()).toEqual([path, main, roman])
  expect(existsSync(main)).toBe(true)
  expect(message).toContain('保留 1 份歌词')
})

it('excludes shared stems, untrusted paths and unknown adjacent files', async () => {
  const a = download('shared'),
    b = download('bad'),
    c = download('other')
  download('second', 'shared.mp3')
  a.job.lyricFormat = 'lrc'
  b.job.lyricFiles = [{ suffix: '../other.lrc', sha256: 'x', bytes: 1 }]
  for (const name of ['shared.lrc', 'bad.lrc', 'other.lrc']) writeFileSync(join(dir, name), 'test')
  const seen = decide('cancel')
  await downloads.remove([a.job, b.job, c.job])
  expect(seen()?.lyrics).toEqual([])
})

it('offers the same verified lyric when recycling a download from the local library', async () => {
  const { job, path } = download('a')
  job.lyricFormat = 'lrc'
  const lyric = join(dir, 'a.lrc')
  writeFileSync(lyric, 'lines')
  play(path)
  lib.s.queue = []
  const seen = decide('trashLyrics')
  await recycle(lib, ['local-a'])
  expect(seen()?.lyrics?.map((l) => l.path)).toEqual([lyric])
  expect(trash.mock.calls.flat()).toEqual([path, lyric])
})

it('serializes decisions, rejects stale and invalid replies and cancels on disconnect', async () => {
  const tokens: string[] = []
  connectDecisions(({ token }) => tokens.push(token))
  const spec: Decision = { kind: 'edit', title: 'Example', description: '', confirm: 'OK' }
  const a = ask(spec),
    b = ask(spec)
  answerDecision('invalid', 'confirm')
  answerDecision(tokens[0], 'trash')
  answerDecision(tokens[0], 'trashLyrics')
  answerDecision(tokens[0], 'trashAllLyrics')
  expect(tokens).toHaveLength(1)
  answerDecision(tokens[0], 'confirm')
  expect(await a).toBe('confirm')
  expect(tokens).toHaveLength(2)
  answerDecision(tokens[0], 'confirm')
  disconnectDecisions()
  expect(await b).toBe('cancel')
  expect(await ask(spec)).toBe('cancel')
})

it('withdraws an aborted download question without affecting the next decision', async () => {
  const events: string[] = []
  connectDecisions(({ token, decision }) => events.push((decision ? 'show' : 'close') + token))
  const action = new AbortController()
  const spec: Decision = { kind: 'edit', title: 'Name', description: '', confirm: 'Rename' }
  const a = ask(spec, action.signal),
    b = ask(spec)
  action.abort()
  expect(await a).toBe('cancel')
  expect(events[1]).toBe('close' + events[0].slice(4))
  answerDecision(events[2].slice(4), 'confirm')
  expect(await b).toBe('confirm')
})
