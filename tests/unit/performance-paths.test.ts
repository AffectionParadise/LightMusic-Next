import { afterEach, expect, it, vi } from 'vitest'
import { existsSync, linkSync, mkdirSync, mkdtempDisposableSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { DownloadProgress } from '../../src/main/downloads/progress'
import { ProgressStore } from '../../src/renderer/src/features/library/downloadProgress'
import { libraryChunks, SnapshotWriter, writeBuffers } from '../../src/main/library/snapshotWriter'
import { Library, publicInfo } from '../../src/main/library/library'
import { AudioCache } from '../../src/main/playback/mediaBuffer'
import { PerformanceCounters } from '../../src/main/diagnostics/performance'
import type { Job, DownloadBatch, Local } from '../../src/shared/model'

vi.mock('electron', () => ({ dialog: {}, shell: {} }))
afterEach(() => { vi.useRealTimers() })

const task = (id: string) =>
  ({ id, phase: 'transfer', state: '下载中', bytes: 0, total: 1000 } as Job)

it('coalesces per ID, drops stale progress across a retry and never mutates a state snapshot', () => {
  vi.useFakeTimers()
  const sent: DownloadBatch[] = []
  const transport = new DownloadProgress(b => sent.push(b))
  const a = task('a'), b = task('b')
  const store = new ProgressStore()
  const revision = transport.reset()
  store.bind({ jobs: [a,b], downloadRevision: revision })
  for (let i = 1; i <= 100; i++) {
    transport.update({ ...a, bytes: i })
    transport.update({ ...b, bytes: i + 1 })
    vi.advanceTimersByTime(10)
  }
  expect(sent).toHaveLength(4)
  expect(sent[3].updates).toHaveLength(2)
  store.receive(sent[3])
  store.receive(sent[0])
  expect(store.read(a).bytes).toBe(100)
  expect(store.read(b).bytes).toBe(101)
  expect(a.bytes).toBe(0)
  transport.update(a)
  store.bind({ jobs: [a], downloadRevision: transport.reset() })
  store.receive({ ...sent[3], sequence: 99 })
  expect(store.read(a)).toBe(a)
  vi.advanceTimersByTime(500)
  expect(sent).toHaveLength(4)
  transport.update(b)
  b.state = '已暂停'
  vi.advanceTimersByTime(500)
  expect(sent).toHaveLength(4)
})

it('splits all large fields including history, listening, jobs and UTF-8 without breaking JSON', () => {
  const rows = Array.from({ length: 50000 }, (_, key) => ({ key, title: '合成曲目', slots: {1: key} }))
  const fields = {
    version: 1, lists: [], queue: [], historyLog: { toJSON: () => rows },
    listening: rows.slice(0, 5000), jobs: rows.slice(0, 5000), extra: '文𝄞'.repeat(100000)
  }
  const chunks = Array.from(libraryChunks(fields, {}, new Set()))
  expect(chunks.every(c => Buffer.byteLength(c) <= 256 * 1024)).toBe(true)
  const json = Buffer.concat(chunks.map(c => Buffer.from(c))).toString()
  expect(json).toBe(JSON.stringify({ ...fields, data: {} }))
})

it('saves the latest edit on exit even if another write is invalidated during shutdown', async () => {
  const tmp = mkdtempDisposableSync(join(tmpdir(), 'lm-final-'))
  try {
    const file = join(tmp.path, 'library.json')
    const lib = new Library(tmp.path)
    lib.s.lists[0].ids = Array.from({length: 10000}, (_, i) => String(i))
    lib.save()
    const old = readFileSync(file, 'utf8')
    lib.later()
    const finish = lib.finish()
    lib.s.lists[0].ids.push('late')
    lib.later()
    await finish
    expect(JSON.parse(readFileSync(file,'utf8')).lists[0].ids.at(-1)).toBe('late')
    expect(readFileSync(file + '.bak','utf8')).toBe(old)
    writeFileSync(file, 'broken')
    const recovered = new Library(tmp.path)
    expect(recovered.s.lists[0].ids).toHaveLength(10000)
  } finally {
    tmp.remove()
  }
})

it('keeps only aggregate samples and detaches the loop monitor', () => {
  const counters = new PerformanceCounters()
  try {
    counters.start('encode')()
    counters.count('send', 2)
    const before = counters.snapshot()
    counters.count('send')
    expect(before.counts.send).toBe(2)
    expect(counters.snapshot().spans.encode.count).toBe(1)
  } finally {
    counters.close()
  }
})

it('preserves zero, false and optional public tags in the local projection without revealing paths', () => {
  const input = {
    id: 't', title: 'sample', artist: '', album: '', filename: 'test.wav',
    path: join(tmpdir(), 'sample', 'test.wav'), format: 'WAV', duration: 0, bytes: 0,
    cover: 'light://cover/abc', coverSource: 'embedded', trackNo: 0, lossless: false,
    missing: false, bitrate: 0, artists: ['a', 'b'], addedAt: 10, video: false
  } as Local
  const projected = publicInfo(input)
  expect(projected).not.toHaveProperty('path')
  expect(projected).toStrictEqual(publicInfo({ ...input, playbackNotes: { marks: [] } }))
})

it('freezes the active event and its listening slots together while later ticks continue', async () => {
  const dir = mkdtempDisposableSync(join(tmpdir(), 'lm-active-'))
  try {
    const lib = new Library(dir.path)
    lib.add([{ id: 'x', title: 'sample', artist: '', album: '', format: 'WAV', duration: 180 } as Local])
    const now = Date.now()
    const book = lib.historyBook
    book.begin(lib.s.tracks.x, false, now)
    for (let i = 0; i <= 3; i++) book.tick(i, now + i * 1000)
    const snapshot = { history: book.snapshot(), log: lib.listening.snapshot() }
    expect(snapshot.history[0].ms).toBeGreaterThan(0)
    const first = structuredClone(snapshot)
    book.tick(4, now + 4000)
    expect(snapshot).toEqual(first)
    expect(book.current!.ms).toBeGreaterThan(first.history[0].ms)
    book.finish('changed')
    await lib.finish()
    const reopened = new Library(dir.path)
    expect(reopened.historyBook.toJSON().map(e => [e.key, e.ms, e.slots]))
      .toEqual(book.toJSON().map(e => [e.key, e.ms, e.slots]))
    expect(reopened.listening.toJSON()).toEqual(lib.listening.toJSON())
  } finally {
    dir.remove()
  }
})

it('advances across short vector writes without dropping UTF-8 bytes or spinning on a stalled file', async () => {
  const blocks = ['前', '后🎧', 'tail'].map(text => Buffer.from(text))
  const saved: Buffer[] = []
  await writeBuffers({
    async writev(buffers) {
      const part = Buffer.concat(buffers.map(b => Buffer.from(b.buffer, b.byteOffset, b.byteLength))).subarray(0, 4)
      saved.push(part)
      return { buffers, bytesWritten: part.length }
    }
  }, blocks)
  expect(Buffer.concat(saved).toString()).toBe('前后🎧tail')
  await expect(writeBuffers({
    async writev(buffers) { return { buffers, bytesWritten: 0 } }
  }, blocks)).rejects.toThrow('no progress')
})

it('waits for a cancelled write before reusing staging files and never publishes its backup', async () => {
  const dir = mkdtempDisposableSync(join(tmpdir(), 'lm-cancel-save-'))
  try {
    const file = join(dir.path, 'library.json')
    writeFileSync(file, 'original')
    const writer = new SnapshotWriter()
    let next: Promise<boolean> | undefined
    const cancelled = writer.save(file, function* () {
      yield 'x'.repeat(1024 * 1024)
      next = writer.save(file, () => ['new'])
      yield 'stale'
    })
    expect(await cancelled).toBe(false)
    expect(await next).toBe(true)
    expect(readFileSync(file, 'utf8')).toBe('new')
    expect(readFileSync(file + '.bak', 'utf8')).toBe('original')
    expect(existsSync(file + '.saving.bak')).toBe(false)
  } finally {
    dir.remove()
  }
})

it('does not touch the original on a blocked staging path or interrupted write, then accepts a retry', async () => {
  const dir = mkdtempDisposableSync(join(tmpdir(), 'lm-write-'))
  try {
    const file = join(dir.path, 'library.json')
    const writer = new SnapshotWriter()
    writeFileSync(file, 'previous')
    await expect(writer.save(file, function* () {
      yield 'partial'
      throw Object.assign(Error('disk full'), { code: 'ENOSPC' })
    })).rejects.toMatchObject({ code: 'ENOSPC' })
    expect(readFileSync(file, 'utf8')).toBe('previous')
    expect(existsSync(file + '.saving')).toBe(false)
    await expect(writer.save(file, () => ['latest'])).resolves.toBe(true)
    mkdirSync(file + '.saving')
    await expect(writer.save(file, () => ['failed'])).rejects.toThrow()
    expect(readFileSync(file, 'utf8')).toBe('latest')
    expect(readFileSync(file + '.bak', 'utf8')).toBe('previous')
  } finally {
    dir.remove()
  }
})

it('only reclaims stale single-link stream files before media startup', async () => {
  const dir = mkdtempDisposableSync(join(tmpdir(), 'lm-stream-'))
  try {
    const cache = new AudioCache(dir.path)
    const name = (digit: string) => join(dir.path, 'stream-' + digit.repeat(36) + '.tmp')
    const other = join(dir.path, 'stream-custom.tmp')
    writeFileSync(name('1'), 'stale')
    writeFileSync(other, 'keep')
    linkSync(other, name('2'))
    await cache.cleanPreviousSession()
    expect(existsSync(name('1'))).toBe(false)
    expect(readFileSync(name('2'), 'utf8')).toBe('keep')
    expect(readFileSync(other, 'utf8')).toBe('keep')
  } finally {
    dir.remove()
  }
})
