import { it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, realpathSync, writeFileSync, readFileSync, rmSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { shell } from 'electron'
import { Library } from '../../src/main/library/library'
import { Downloads } from '../../src/main/downloads/downloads'
import { checkpointProblem } from '../../src/main/downloads/transferCheckpoint'
import {
  applyMeasuredRate,
  Bandwidth,
  checksum,
  reserveSpace,
  betterQuality
} from '../../src/main/downloads/transferPolicy'
import {
  exportRecords,
  importRecords,
  flagDuplicates,
  verifyFile
} from '../../src/main/downloads/downloadRecords'
import { connectDecisions, answerDecision, disconnectDecisions } from '../../src/main/decision'
import {
  jobProgress,
  moveJobs,
  queueOrder,
  nextJob,
  jobGroup,
  canManage,
  type CenterOp
} from '../../src/shared/downloadCenter'
import { acceptsJob } from '../../src/shared/download'
import type { Job } from '../../src/shared/model'
import { commandSchema } from '../../src/main/commands'

vi.mock('electron', () => ({ dialog: {}, shell: { trashItem: vi.fn() } }))
vi.mock('../../src/main/worker', () => ({ metadataTask: vi.fn(async () => []) }))
let dir: string, lib: Library, d: Downloads
const make = (id: string, state = '等待中'): Job => ({
  id,
  state,
  title: id,
  kind: 'music',
  bytes: 0,
  total: 0
})
const op = (operation: CenterOp, jobIds?: string[], at?: number) =>
  d.operations({ type: 'downloadCenter', operation, jobIds, at })
beforeEach(() => {
  dir = realpathSync.native(mkdtempSync(join(tmpdir(), 'lightmusic-transfer-')))
  lib = new Library(dir)
  lib.folder = dir
  lib.s.prefs.downloadLyrics = false
  lib.s.prefs.javaResolvers = false
  lib.s.prefs.downloadSwitch = false
  lib.add(
    ['a', 'b', 'c'].map((id) => ({
      id,
      title: id,
      artist: '海',
      album: '专辑',
      source: 'NC',
      format: 'NC',
      duration: 4,
      remote: { id: 13 }
    }))
  )
  d = new Downloads(lib, () => {})
  vi.mocked(shell.trashItem).mockReset()
  connectDecisions(({ token }) => answerDecision(token, 'confirm'))
})
afterEach(() => {
  d.shutdown()
  disconnectDecisions()
  vi.unstubAllGlobals()
  rmSync(dir, { recursive: true, force: true, maxRetries: 4 })
})
it('distinguishes unsafe range responses without accepting weak validators', () => {
  expect(checkpointProblem(new Response(), 500)).toBe('noTag')
  expect(checkpointProblem(new Response(null, { headers: { etag: 'W/"weak"' } }), 500)).toBe('weakTag')
  expect(checkpointProblem(new Response(null, { headers: { etag: '"ok"' } }), 0)).toBe('size')
  expect(
    checkpointProblem(new Response(null, { headers: { etag: '"ok"', 'content-encoding': 'gzip' } }), 500)
  ).toBe('encoded')
  expect(checkpointProblem(new Response(null, { headers: { etag: '"ok"' } }), 500)).toBeUndefined()
})
it('uses measured MP3 rates without overwriting known tiers or advertising unsupported lyrics', () => {
  const job: Job = {
    ...make('one', '已完成'),
    fileName: 'one.mp3',
    originalSource: 'FS',
    actualQuality: 'MP3',
    bitrate: 128012
  }
  applyMeasuredRate(job)
  expect(job.actualQuality).toBe('MP3 · 128 kbps')
  expect(betterQuality(job.actualQuality, 'MP3 · 192 kbps')).toBe(true)
  expect(canManage(job, 'repairLyrics')).toBe(false)
  job.actualQuality = 'FLAC · Hi-Res'
  applyMeasuredRate(job)
  expect(job.actualQuality).toBe('FLAC · Hi-Res')
})
it('moves a waiting job in both directions, including onto the last row', () => {
  const jobs = ['b', 'a'].map((id) => make(id))
  moveJobs(jobs, [jobs[1]], 'move', 'b')
  expect(queueOrder(jobs).map((j) => j.id)).toEqual(['b', 'a'])
  moveJobs(jobs, [jobs[1]], 'move', 'b')
  expect(queueOrder(jobs).map((j) => j.id)).toEqual(['a', 'b'])
})
it('orders pending jobs independently of the active transfer and skips future and paused jobs', () => {
  const jobs = ['d', 'c', 'b', 'a'].map((x) => make(x))
  jobs[3].state = '下载中'
  jobs[3].speed = 100
  jobs[3].bytes = 27
  jobs[3].total = 100
  jobs[2].state = '已暂停'
  jobs[1].startAt = 5000
  expect(jobProgress(jobs)).toEqual({ active: 1, paused: 1, waiting: 2, speed: 100, percent: 27 })
  expect(nextJob(jobs, 4000)?.id).toBe('d')
  expect(nextJob(jobs, 5000)?.id).toBe('c')
  moveJobs(jobs, [jobs[0]], 'move', 'b')
  expect(queueOrder(jobs).map((j) => j.id)).toEqual(['a', 'd', 'b', 'c'])
  moveJobs(jobs, [jobs[0]], 'down')
  moveJobs(jobs, [jobs[1]], 'up')
  expect(queueOrder(jobs).map((j) => j.id)).toEqual(['a', 'b', 'c', 'd'])
  moveJobs(jobs, [jobs[0], jobs[1]], 'first')
  expect(queueOrder(jobs).map((j) => j.id)).toEqual(['a', 'c', 'd', 'b'])
})
it('retains a scheduled batch across restart, never retries cancelled or paused tasks', async () => {
  const at = Date.now() + 100000
  await d.enqueue({ type: 'queueDownloads', ids: ['a', 'a', 'b', 'c'], name: '晚安', at })
  expect(lib.s.jobs).toHaveLength(3)
  expect(new Set(lib.s.jobs.map((j) => j.batchId)).size).toBe(1)
  expect(lib.s.jobs[0].batchName).toBe('晚安')
  await op('pause', ['a'])
  d.hold(
    lib.s.jobs.filter((j) => j.id === 'b'),
    true
  )
  d.retryFailed()
  expect(d.running.size).toBe(0)
  lib.save()
  const restored = new Library(dir)
  expect(restored.s.jobs.map((j) => j.state)).toEqual(['等待中', '已取消', '已暂停'])
  expect(restored.s.jobs[0].startAt).toBe(at)
  expect(acceptsJob(restored.s.jobs[1], 'retry')).toBe(false)
  expect(canManage(restored.s.jobs[2], 'resume')).toBe(true)
  expect(acceptsJob(restored.s.jobs[2], 'remove')).toBe(false)
  expect(await op('schedule', ['a'], Date.now() - 500)).toBeTruthy()
  expect(await op('schedule', ['a'], at + 500)).toBe('')
  expect(lib.s.jobs[2].state).toBe('等待中')
})
it.each([false, true])(
  'restores verified bytes only and emits one queue completion (alternate source %s)',
  async (alternate) => {
    const bytes = Buffer.from('ID3-Audio-Example')
    const ranges: (string | null)[] = []
    const drained = vi.fn()
    lib.s.prefs.downloadQuality = 128000
    const replacement = { ...lib.data.a, id: 'nc-alternative' }
    if (alternate) lib.data.a.source = 'KG'
    d = new Downloads(
      lib,
      () => {},
      alternate ? () => ({ duration: 4, replacement }) : undefined,
      undefined,
      drained
    )
    vi.stubGlobal('fetch', async (input: string | URL, init: RequestInit) => {
      const u = new URL(input)
      if (u.pathname.endsWith('player/url/v1'))
        return Response.json({
          data: [{ id: 13, code: 200, type: 'mp3', url: 'https://cdn.music.126.net/demo.mp3' }]
        })
      if (u.hostname !== 'cdn.music.126.net') throw Error('Unexpected source')
      const range = new Headers(init.headers).get('range')
      ranges.push(range)
      const headers = { etag: '"full"', 'content-type': 'audio/mpeg' }
      if (range)
        return new Response(bytes.subarray(6), {
          status: 206,
          headers: { ...headers, 'content-range': 'bytes 6-16/17', 'content-length': '11' }
        })
      return new Response(
        new ReadableStream({
          start(c) {
            c.enqueue(bytes.subarray(0, 6))
          }
        }),
        { headers: { ...headers, 'content-length': '17' } }
      )
    })
    d.add('a', 'music', alternate)
    await vi.waitFor(() => expect(lib.s.jobs[0].bytes).toBe(6), { timeout: 3500 })
    await op('pause', ['a'])
    await vi.waitFor(() => expect(d.running.size).toBe(0))
    expect(lib.s.jobs[0].state).toBe('已暂停')
    expect(lib.s.jobs[0].checkpointBytes).toBe(6)
    expect(drained).not.toHaveBeenCalled()
    await op('resume', ['a'])
    await vi.waitFor(() => expect(d.running.size).toBe(0), { timeout: 4000 })
    expect(ranges).toEqual([null, 'bytes=6-'])
    expect(lib.s.jobs[0].actualSource).toBe('NC')
    expect(lib.s.jobs[0].originalSource).toBe(alternate ? 'KG' : 'NC')
    expect(lib.s.jobs[0].resumedBytes).toBe(6)
    expect(lib.s.jobs[0].checkpointBytes).toBeUndefined()
    expect(lib.s.jobs[0].state).toBe('已完成')
    expect(readFileSync(lib.published.a)).toEqual(bytes)
    expect(lib.s.jobs[0].digest).toBe(await checksum(lib.published.a))
    expect(readdirSync(lib.resumeDir)).toEqual([])
    expect(drained).toHaveBeenCalledTimes(1)
  }
)
it('wakes for a scheduled job and keeps the previous file on a non-improving upgrade', async () => {
  const first = await media()
  first.actualQuality = 'FLAC · 880 kbps'
  const received = vi.fn()
  vi.stubGlobal('fetch', async (url: URL | string) => {
    const u = new URL(url)
    if (u.pathname.endsWith('player/url/v1'))
      return Response.json({
        data: [{ id: 13, code: 200, type: 'mp3', url: 'https://cdn.music.126.net/sample.mp3' }]
      })
    if (u.hostname !== 'cdn.music.126.net') throw Error('Unexpected source')
    received()
    return new Response(Buffer.from('ID3-Sample'), {
      headers: { 'content-type': 'audio/mpeg', 'content-length': '10' }
    })
  })
  await d.enqueue({ type: 'queueDownloads', ids: ['b'], at: Date.now() + 100 })
  expect(d.running.size).toBe(0)
  await vi.waitFor(() => expect(lib.s.jobs[0].state).toBe('已完成'), { timeout: 3000 })
  expect(received).toHaveBeenCalledOnce()
  lib.data.a.album = ''
  await op('upgrade', ['a'])
  await vi.waitFor(() => expect(d.running.size).toBe(0), { timeout: 3000 })
  expect(lib.s.jobs[0].upgradeOf).toBe('a')
  expect(lib.s.jobs[0].state).toBe('已跳过')
  expect(readFileSync(lib.published.a, 'utf8')).toBe('ID3-aaa')
})
it('exports an allowlist and imports stopped, unlinked records without file ownership', () => {
  const input = {
    ...make('a', '已完成'),
    fileName: 'a.mp3',
    digest: 'f'.repeat(64),
    reason: 'private',
    startAt: 4000,
    coverFile: { suffix: 'cover.png', bytes: 10, sha256: 'a' }
  }
  const packed = exportRecords([input, make('b', '已暂停')])
  expect(JSON.stringify(packed)).not.toMatch(/private|coverFile|startAt/)
  const [first, second] = importRecords(packed, lib)
  expect(first.fileName).toBeUndefined()
  expect(first.previousName).toBe('a.mp3')
  expect(jobGroup(first)).toBe('retry')
  expect(second.state).toBe('中断')
  lib.s.jobs = [first, second]
  expect(importRecords(packed, lib)).toEqual([])
  expect(importRecords(exportRecords([make('__proto__')]), lib)).toEqual([])
  expect(() => importRecords({ version: 10, records: [] }, lib)).toThrow()
})
async function media() {
  const path = join(dir, 'a.mp3')
  writeFileSync(path, 'ID3-aaa')
  const job: Job = {
    ...make('a', '已完成'),
    bytes: 7,
    total: 7,
    fileName: 'a.mp3',
    digest: await checksum(path)
  }
  lib.s.jobs = [job]
  lib.published.a = path
  return job
}
it('identifies equal bytes, protects a same-size replacement and can undo the record-only operation', async () => {
  const job = await media()
  expect(await verifyFile(lib, job)).toBe(true)
  const copy = { ...job, id: 'b' }
  expect(flagDuplicates([job, copy])).toBe(1)
  expect(copy.duplicateOf).toBe('a')
  writeFileSync(lib.published.a, 'ID3-bbb')
  expect(await verifyFile(lib, job)).toBe(false)
  expect(job.integrity).toBe('changed')
  expect(jobGroup(job)).toBe('retry')
  let offered
  connectDecisions(({ token, decision }) => {
    offered = decision?.files?.count
    answerDecision(token, 'confirm')
  })
  await d.remove([job])
  expect(offered).toBe(0)
  expect(lib.s.jobs).toEqual([])
  await op('undo')
  expect(lib.s.jobs).toEqual([job])
  expect(readFileSync(lib.published.a, 'utf8')).toBe('ID3-bbb')
  expect(shell.trashItem).not.toHaveBeenCalled()
})
it('accepts only offered companion categories and moves just translations and standalone artwork', async () => {
  const job = await media()
  const files = await Promise.all(
    ['lrc', 'trans.lrc', 'cover.png'].map(async (suffix) => {
      const path = join(dir, 'a.' + suffix)
      writeFileSync(path, 'test')
      return { suffix, sha256: await checksum(path), bytes: 4 }
    })
  )
  job.lyricFiles = files.slice(0, 2)
  job.coverFile = files[2]
  connectDecisions(({ token }) => {
    answerDecision(token, 'companions:4')
    answerDecision(token, 'companions:10')
  })
  await d.remove([job])
  expect(vi.mocked(shell.trashItem).mock.calls.map(([p]) => p)).toEqual(
    ['a.mp3', 'a.cover.png', 'a.trans.lrc'].map((n) => join(dir, n))
  )
})
it('limits bandwidth, observes cancellation, validates disk space and quality upgrades', async () => {
  const controller = new AbortController()
  let limit = 1
  const b = new Bandwidth(() => limit)
  const waiting = b.take(1000000, controller.signal)
  controller.abort()
  await expect(waiting).rejects.toThrow()
  const start = performance.now()
  await Promise.all([b.take(128, new AbortController().signal), b.take(128, new AbortController().signal)])
  expect(performance.now() - start).toBeGreaterThan(120)
  limit = 0
  await b.take(100000, new AbortController().signal)
  await expect(reserveSpace(dir, Number.MAX_SAFE_INTEGER, 0)).rejects.toMatchObject({ code: 'ENOSPC' })
  expect(betterQuality('MP3 · 320 kbps', 'FLAC · 880 kbps')).toBe(true)
  expect(betterQuality('FLAC · 880 kbps', 'MP3 · 320 kbps')).toBe(false)
  expect(betterQuality(undefined, 'FLAC')).toBe(false)
})
it('rejects invented operations, empty selections, path injection and invalid dates at the boundary', () => {
  const c = { type: 'downloadCenter', operation: 'pause', jobIds: ['a'] }
  expect(commandSchema.safeParse(c).success).toBe(true)
  for (const invalid of [{ operation: 'delete' }, { jobIds: [] }, { path: 'C:/elsewhere' }, { at: -1 }])
    expect(commandSchema.safeParse({ ...c, ...invalid }).success).toBe(false)
})
