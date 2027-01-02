import { downloadIdle } from '../helpers/download-idle'
import { deferred } from '../helpers/deferred'
import { it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, realpathSync, writeFileSync, readFileSync, rmSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { tagDownload } from '../../src/main/downloads/downloadTags'
import { guideWave } from '../helpers/guide-wave.mjs'
import { shell } from 'electron'
import { search as searchKg } from '../../src/services/sources/kg/search'
import * as online from '../../src/services/online'
import * as mediaStream from '../../src/services/media/onlineStream'
import { downloadMirror } from '../../src/services/media/mediaResponse'
import { qiParts } from '../../src/services/media/qiVideo'
import { Library } from '../../src/main/library/library'
import { metadataTask } from '../../src/main/worker'
import { Downloads, embeddedText } from '../../src/main/downloads/downloads'
import { dashRange, type DashTrack } from '../../src/services/media/biliDash'
import { PlaybackHttpError, renditionChecksums } from '../../src/services/media/mediaResponse'
import * as transferPolicy from '../../src/main/downloads/transferPolicy'
import { TransferCheckpoint, checkpointProblem } from '../../src/main/downloads/transferCheckpoint'
import { Bandwidth, reserveSpace } from '../../src/main/downloads/transferPolicy'
import { applyMeasuredRate, checksum, betterQuality } from '../../src/main/downloads/downloadInspection'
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
let idle: ReturnType<typeof downloadIdle>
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
  idle = downloadIdle()
  d = new Downloads(lib, idle.refresh)
  vi.mocked(shell.trashItem).mockReset()
  connectDecisions(({ token }) => answerDecision(token, 'confirm'))
})
afterEach(() => {
  d.shutdown()
  disconnectDecisions()
  vi.unstubAllGlobals()
  rmSync(dir, { recursive: true, force: true, maxRetries: 4 })
})
function delayedSpace() {
  let resolve!: (bytes: number) => void
  const result = new Promise<number>((done) => { resolve = done })
  return { result, resolve }
}

it.each(['newer', 'folder', 'shutdown'] as const)('discards late storage replies after %s', async (reason) => {
  const pending = delayedSpace()
  const measure = vi.spyOn(transferPolicy, 'freeSpace').mockReturnValueOnce(pending.result)
  try {
    lib.s.downloadFree = 8
    const first = op('storage')
    if (reason === 'newer') {
      measure.mockResolvedValueOnce(32)
      await op('storage')
    } else if (reason === 'folder') {
      lib.setDownloadFolders(join(dir, 'other'), '')
      lib.setDownloadFolders(dir, '')
    } else d.shutdown()
    pending.resolve(16)
    await first
    expect(lib.s.downloadFree).toBe(reason === 'newer' ? 32 : reason === 'folder' ? undefined : 8)
  } finally {
    measure.mockRestore()
  }
})

it('新建任务记住封面策略，重试不跟随之后修改的设置', () => {
  lib.s.prefs.embedDownloadCover = false
  d.add('a', 'music', false, undefined, {}, undefined, true)
  const job = lib.s.jobs.find(j => j.id === 'a')!
  expect(job.embedCover).toBe(false)
  lib.s.prefs.embedDownloadCover = true
  job.state = '失败'
  d.add('a', 'music', false, undefined, {}, job.id, true)
  const retried = lib.s.jobs.find(j => j.id === 'a')!
  expect(retried).not.toBe(job)
  expect(retried.embedCover).toBe(false)
  lib.save()
  const restored = new Library(dir)
  expect(restored.s.prefs.embedDownloadCover).toBe(true)
  expect(restored.s.jobs.find(j => j.id === job.id)?.embedCover).toBe(false)
})

it('关闭嵌图后主图和备用图均不请求，仍写入歌词和曲名', async () => {
  const file = join(dir, 'audio.part')
  writeFileSync(file, guideWave(1))
  const picture = vi.fn(async (_url: string) => new Response(null, { status: 404 }))
  vi.stubGlobal('fetch', picture)
  const first = { ...lib.data.a, remote: { albumThumbUrl: 'https://p1.music.126.net/main.jpg' } }
  const second = { ...lib.data.a, remote: { albumThumbUrl: 'https://p1.music.126.net/backup.jpg' } }
  const lyric = { text: '歌词样本', written: false }
  const signal = new AbortController().signal
  const writer = vi.mocked(metadataTask)
  writer.mockImplementationOnce(async task =>
    task && typeof task === 'object' && 'files' in task && Array.isArray(task.files) ? task.files : [])
  await tagDownload(file, '.wav', first, signal, second, undefined, 'withoutCover', lyric)
  expect(picture).not.toHaveBeenCalled()
  expect(writer).toHaveBeenCalledWith(expect.objectContaining({
    patch: expect.objectContaining({ lyrics: lyric.text, title: first.title })
  }), expect.any(AbortSignal))
  expect(lyric.written).toBe(true)
  await tagDownload(file, '.wav', first, signal, second, undefined, 'cover')
  expect(picture.mock.calls.map(call => String(call[0]))).toEqual(expect.arrayContaining([
    expect.stringContaining('/main.jpg'), expect.stringContaining('/backup.jpg')
  ]))
})

it('releases the slot after publication while the space display is still pending', async () => {
  const pending = delayedSpace()
  const measure = vi.spyOn(transferPolicy, 'freeSpace').mockReturnValueOnce(pending.result)
  const content = Buffer.alloc(64000)
  content.write('ID3')
  vi.stubGlobal('fetch', async (input: URL | string) => {
    const url = new URL(input)
    if (url.pathname.includes('player/url'))
      return Response.json({ data: [{ id: 13, code: 200, type: 'mp3', url: 'https://cdn.music.126.net/full.mp3' }] })
    if (url.hostname === 'cdn.music.126.net')
      return new Response(content, { headers: { 'content-type': 'audio/mpeg', 'content-length': '64000' } })
    throw Error('未预期的请求')
  })
  try {
    d.add('a')
    await vi.waitFor(() => expect(measure).toHaveBeenCalledWith(dir), { timeout: 3000 })
    expect(lib.s.jobs[0].state).toBe('已完成')
    expect(d.running.size).toBe(0)
    expect(readFileSync(lib.published.a)).toEqual(content)
    pending.resolve(32)
    await vi.waitFor(() => expect(lib.s.downloadFree).toBe(32))
  } finally {
    pending.resolve(32)
    measure.mockRestore()
  }
})

it.each(['weak', 'dated', 'matched', 'different', 'denied', 'short', 'aborted'] as const)(
  'compares only authorized mirrors for a %s video delivery',
  async (variant) => {
    const signal = new AbortController()
    const full = variant === 'weak' || variant === 'dated'
    const headers: Record<string, string> = full
      ? { 'content-length': '12' }
      : { 'content-range': 'bytes 4-11/12', 'content-length': '8' }
    const body = () => new ReadableStream<Uint8Array>()
    const makeResponse = (etag: string) =>
      new Response(body(), { status: full ? 200 : 206, headers: { ...headers, etag } })
    const first = { url: 'primary', response: makeResponse('W/"old"') }
    if (variant === 'dated') {
      first.response.headers.delete('etag')
      first.response.headers.set('last-modified', 'Fri, 18 Dec 2026 00:00:00 GMT')
      first.response.headers.set('date', 'Sat, 19 Dec 2026 00:00:00 GMT')
    }
    const ignored = makeResponse('"changed"')
    const other = makeResponse('"old"')
    if (variant === 'short') other.headers.set('content-range', 'bytes 4-11/20')
    const request = vi.fn(async (url: string) => {
      if (variant === 'denied') throw Error('HTTP 403')
      if (variant === 'aborted') signal.abort()
      return url === 'one' && !full ? ignored : other
    })
    const next = downloadMirror(
      first,
      ['one', 'two'],
      signal.signal,
      full ? null : 'bytes=4-',
      full ? undefined : variant === 'different' ? '"unknown"' : '"old"',
      request
    )
    if (variant === 'aborted') {
      await expect(next).rejects.toMatchObject({ name: 'AbortError' })
      expect(first.response.bodyUsed).toBe(true)
      expect(ignored.bodyUsed).toBe(true)
      return
    }
    const chosen = await next
    if (variant === 'matched' || full) {
      expect(chosen.response).toBe(other)
      expect(first.response.bodyUsed).toBe(true)
      if (!full) expect(ignored.bodyUsed).toBe(true)
    } else {
      expect(chosen.response).toBe(first.response)
      if (variant === 'denied') expect(request).toHaveBeenCalledOnce()
      else expect(other.bodyUsed).toBe(true)
    }
    expect(chosen.response.bodyUsed).toBe(false)
    await chosen.response.body?.cancel()
  }
)
it.each([true, false])(
  'reopens the selected alternate after it disappears from search (strong validator %s)',
  async (strong) => {
    const phase = () => lib.s.jobs[0]?.phase ?? lib.s.jobs[0]?.state ?? '未入队'
    lib.s.prefs.downloadQuality = 128000
    const match = { ...lib.data.a, id: 'same-copy' }
    lib.data.a.source = 'KG'
    const lookup = vi.spyOn(online, 'alternativeBatches').mockImplementation(async function* () {
      if (lookup.mock.calls.length === 1) yield [match]
    })
    let decisions = 0
    const paths: string[] = []
    vi.stubGlobal('fetch', async (input: string, init: RequestInit) => {
      const url = new URL(input)
      if (url.pathname.endsWith('player/url/v1')) {
        const address = 'https://cdn.music.126.net/' + ++decisions + '.mp3'
        return Response.json({ data: [{ id: 13, code: 200, type: 'mp3', url: address }] })
      }
      const request = new Headers(init.headers)
      paths.push([url.pathname, request.get('range'), request.get('if-range')].join('/'))
      const headers = { 'content-type': 'audio/mpeg', etag: strong ? '"song"' : 'W/"song"' }
      if (!strong && decisions > 1)
        return new Response('ID3-Audio-Example', { headers: { ...headers, 'content-length': '17' } })
      if (request.has('range'))
        return new Response('dio-Example', {
          status: 206,
          headers: { ...headers, 'content-range': 'bytes 6-16/17', 'content-length': '11' }
        })
      return new Response(new ReadableStream({ start: (c) => c.enqueue(Buffer.from('ID3-Au')) }), {
        headers: { ...headers, 'content-length': '17' }
      })
    })
    try {
      d.add('a', 'music', true)
      await vi.waitFor(() => expect(lib.s.jobs[0].bytes).toBe(6), { timeout: 3000 })
      // 令当前读取器过期。若原来只有弱 ETag，此候选的新响应仍须从字节零开始。
      if (!strong) vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
      try {
        await op('pause', ['a'])
        if (!strong) {
          expect(lib.s.jobs[0].checkpointBytes).toBeUndefined()
          vi.advanceTimersByTime(30001)
        }
      } finally {
        vi.useRealTimers()
      }
      await idle.wait(d, () => '暂停后 ' + phase())
      const ranges = vi.spyOn(TransferCheckpoint.prototype, 'range')
      try {
        await op('resume', ['a'])
        await idle.wait(d, () => '恢复后 ' + phase())
        expect(ranges).toHaveBeenCalledTimes(1)
      } finally {
        ranges.mockRestore()
      }
      expect(lib.s.jobs[0]).toMatchObject({
        state: '已完成',
        actualSource: 'NC',
        resumedBytes: strong ? 6 : 0
      })
      expect(lookup).toHaveBeenCalledOnce()
      expect(paths).toEqual(['/1.mp3//', strong ? '/2.mp3/bytes=6-/"song"' : '/2.mp3//'])
      expect(readFileSync(lib.published.a, 'utf8')).toBe('ID3-Audio-Example')
    } finally {
      lookup.mockRestore()
    }
  }
)
it.each(['resume', 'cancel', 'shutdown'])(
  'parks one weak response without splicing another on %s',
  async (mode) => {
    let controller!: ReadableStreamDefaultController<Uint8Array>
    const body = new ReadableStream<Uint8Array>({
      start(c) {
        controller = c
        c.enqueue(Buffer.from('ID3-Au'))
      }
    })
    const open = vi.spyOn(mediaStream, 'stream').mockResolvedValue(
      new Response(body, {
        headers: { 'content-type': 'audio/mpeg', etag: 'W/"v1"', 'content-length': '17' }
      })
    )
    try {
      lib.s.prefs.concurrency = 1
      d.add('a')
      const job = lib.s.jobs[0]
      await vi.waitFor(() => expect(job.bytes).toBe(6), { timeout: 3000 })
      await op('pause', ['a'])
      await vi.waitFor(() => expect(job.state).toBe('已暂停'))
      expect(job.checkpointBytes).toBeUndefined()
      controller.enqueue(Buffer.from('dio-Example'))
      controller.close()
      await new Promise<void>((resolve) => setImmediate(resolve))
      expect(job.bytes).toBe(6)
      if (mode === 'cancel') d.hold([job], true)
      else if (mode === 'shutdown') d.shutdown()
      else await op('resume', ['a'])
      await vi.waitFor(() => expect(d.running.size).toBe(0))
      expect(open).toHaveBeenCalledTimes(1)
      if (mode === 'resume') {
        expect(job).toMatchObject({ state: '已完成', resumedBytes: 6 })
        expect(readFileSync(lib.published.a, 'utf8')).toBe('ID3-Audio-Example')
      } else {
        expect(lib.published.a).toBeUndefined()
        expect(job.state).toBe(mode === 'cancel' ? '已取消' : '中断')
      }
    } finally {
      open.mockRestore()
    }
  }
)
it.each(['same', 'complete', 'other-track', 'size', 'tag', 'weak', 'changed'])(
  'restores only a verified DASH video prefix (%s)',
  async (mode) => {
    const checkpoint = new TransferCheckpoint(dir, 'dash-test')
    const from = join(dir, 'prefix')
    writeFileSync(from, Buffer.from('segment'))
    const size = mode === 'complete' ? 7 : 15
    const tag = mode === 'weak' ? 'W/"file"' : '"file"'
    expect(await checkpoint.saveDash(from, 'track', size, tag, 7)).toBe(mode === 'weak' ? undefined : 7)
    if (mode === 'changed') {
      const path = readdirSync(dir).find((name) => name.endsWith('.partial'))!
      writeFileSync(join(dir, path), 'damaged')
    }
    const next = new TransferCheckpoint(dir, 'dash-test')
    const bytes = await next.dashOffset(
      mode === 'other-track' ? 'other' : 'track',
      mode === 'size' ? 16 : size,
      mode === 'tag' ? '"new"' : tag
    )
    expect(bytes).toBe(['same', 'complete'].includes(mode) ? 7 : 0)
    if (bytes) {
      const to = join(dir, 'recovered')
      await next.restore(to, () => {})
      expect(readFileSync(to, 'utf8')).toBe('segment')
    }
  }
)
it.each(['ok', 'tag', 'size', 'range', 'denied', 'encoded'])(
  'validates each subsequent DASH block (%s)',
  async (mode) => {
    const track = {
      urls: ['https://cdn.bilivideo.com/v.m4s', 'https://cdn.bilivideo.com/b.m4s']
    } as DashTrack
    const fetch = vi.fn(async (_url: string, init: RequestInit) => {
      const h = new Headers(init.headers)
      expect(h.get('if-range')).toBe('"file"')
      expect(h.get('range')).toBe('bytes=4-7')
      if (mode === 'denied') return new Response(null, { status: 403 })
      return new Response('data', {
        status: 206,
        headers: {
          'content-range':
            mode === 'range' ? 'bytes 3-6/10' : mode === 'size' ? 'bytes 4-7/11' : 'bytes 4-7/10',
          etag: mode === 'tag' ? '"replacement"' : '"file"',
          ...(mode === 'encoded' ? { 'content-encoding': 'gzip' } : {})
        }
      })
    })
    vi.stubGlobal('fetch', fetch)
    const block = dashRange(track, 4, 7, new AbortController().signal, 10, '"file"')
    if (mode === 'ok') expect((await block).bytes.toString()).toBe('data')
    else await expect(block).rejects.toThrow()
    if (mode === 'denied') expect(fetch).toHaveBeenCalledOnce()
  }
)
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
it('keeps mobile KuGou results bound to the same release and never falls back after a refusal', async () => {
  const file = 'a'.repeat(32)
  const request = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ status: 1, data: { lists: [] } }))
    .mockResolvedValueOnce(
      Response.json({
        status: 1,
        data: {
          info: [
            {
              album_audio_id: 42,
              audio_id: 12,
              songname: 'Sea',
              singername: 'Coast',
              duration: 171,
              hash: file,
              album_name: 'Ocean',
              sqhash: file
            },
            { album_audio_id: 99, hash: 'bad' }
          ]
        }
      })
    )
    .mockResolvedValueOnce(Response.json({ code: 403, data: { lists: [] } }))
  vi.stubGlobal('fetch', request)
  const signal = new AbortController().signal
  const tracks = await searchKg('Sea', 1, signal)
  expect(tracks).toHaveLength(1)
  expect(tracks[0]).toMatchObject({
    artist: 'Coast',
    duration: 171,
    album: 'Ocean',
    remote: { id: '42', hash: file, sqHash: file }
  })
  await expect(searchKg('Sea', 1, signal)).rejects.toThrow('restricted')
  expect(request).toHaveBeenCalledTimes(3)
})
it('ignores only a rotated Qianqian transport token when identifying the playlist', async () => {
  async function signature(segment: string) {
    vi.stubGlobal(
      'fetch',
      async () =>
        new Response(
          ['#EXTM3U', '#EXTINF:4,', 'https://video01.dmhmusic.com/' + segment, '#EXT-X-ENDLIST'].join('\n')
        )
    )
    return (
      await qiParts(
        lib.data.a,
        new URL('https://api-m3u8.dmhmusic.com/a.m3u8'),
        new AbortController().signal
      )
    ).fingerprint
  }
  const expected = await signature('a.ts?xcode=old&v=2')
  expect(await signature('a.ts?xcode=new&v=2')).toBe(expected)
  expect(await signature('b.ts?xcode=new&v=2')).not.toBe(expected)
  expect(await signature('a.ts?xcode=new&v=3')).not.toBe(expected)
})
it('restores only complete segments of the same validated playlist and detects disk changes', async () => {
  const prefix = join(dir, 'prefix.ts')
  const data = Buffer.alloc(188 * 2, 0x47)
  writeFileSync(prefix, data)
  const next = () => new TransferCheckpoint(lib.resumeDir, 'ts')
  expect(await next().saveSegments(prefix, 'version-A', 5, 2, 375)).toBeUndefined()
  expect(await next().saveSegments(prefix, 'version-A', 5, 2, 376)).toBe(376)
  const same = next()
  expect(await same.nextSegment('version-A', 5)).toBe(2)
  const dest = join(dir, 'restored.ts')
  expect(await same.restore(dest, () => {})).toBe(376)
  expect(readFileSync(dest)).toEqual(data)
  expect(await next().nextSegment('version-B', 5)).toBe(0)
  expect(readdirSync(lib.resumeDir)).toEqual([])
  await next().saveSegments(prefix, 'version-A', 5, 2, 376)
  const partial = readdirSync(lib.resumeDir).find((f) => f.endsWith('.partial'))!
  writeFileSync(join(lib.resumeDir, partial), Buffer.alloc(data.length, 0))
  expect(await next().nextSegment('version-A', 5)).toBe(0)
})
it.each(['verified', 'backup', 'other-mirror', 'new-identity', 'changed-bytes', 'weak-tag'])(
  'matches fresh KuGou file checksums across media mirrors (%s)',
  async (variant) => {
    // 续传合并后同时检查字节、校验和与实际时长，使用可解码的四秒本地样本。
    const content = guideWave(4)
    const hash = createHash('md5').update(content).digest('hex')
    Object.assign(lib.data.a, { source: 'KG', format: 'KG', remote: { id: '44', hash } })
    lib.s.prefs.connectionRetries = 1
    const ranges: (string | null)[] = []
    let decisions = 0
    vi.stubGlobal('fetch', async (input: URL | string, init: RequestInit) => {
      const url = new URL(input)
      if (variant === 'backup' && url.hostname === 'gateway.kugou.com')
        return Response.json({ status: 1, url: [] })
      if (variant === 'backup' && url.pathname.endsWith('/getSongInfo.php'))
        return Response.json({ status: 1, url: '' })
      if (
        (url.hostname === 'gateway.kugou.com' && url.pathname === '/v5/url') ||
        (variant === 'backup' && url.hostname === 'trackercdn.kugou.com')
      ) {
        decisions++
        return Response.json({
          status: 1,
          hash: variant === 'new-identity' && decisions === 2 ? 'a'.repeat(32) : hash,
          timeLength: 4,
          url: ['https://cdn.kugou.com/music.wav']
        })
      }
      if (url.hostname !== 'cdn.kugou.com') throw Error('unexpected')
      const headers = new Headers(init.headers)
      expect(headers.get('if-range')).toBeNull()
      const range = headers.get('range')
      ranges.push(range)
      const type = { 'content-type': 'audio/wav' }
      if (ranges.length === 1) {
        return new Response(
          new ReadableStream({
            start(c) {
              c.enqueue(content.subarray(0, 4096))
            },
            pull(c) {
              c.error(Object.assign(Error('socket'), { code: 'ECONNRESET' }))
            }
          }),
          {
            headers: {
              ...type,
              'content-length': String(content.length),
              ...(variant === 'other-mirror' || variant === 'changed-bytes' ? { etag: '"first"' } : {}),
              ...(variant === 'weak-tag' ? { etag: 'W/"weak"' } : {})
            }
          }
        )
      }
      if (range) {
        const tail = Buffer.from(content.subarray(4096))
        if (variant === 'changed-bytes') tail[0]++
        return new Response(tail, {
          status: 206,
          headers: {
            ...type,
            ...(variant === 'other-mirror' || variant === 'changed-bytes' ? { etag: '"second"' } : {}),
            'content-range': 'bytes 4096-' + (content.length - 1) + '/' + content.length,
            'content-length': String(tail.length)
          }
        })
      }
      return new Response(Uint8Array.from(content), { headers: { ...type, 'content-length': String(content.length) } })
    })
    d.add('a')
    await vi.waitFor(() => expect(d.running.size).toBe(0), { timeout: 3500 })
    const reusable = ['verified', 'backup', 'other-mirror'].includes(variant)
    expect(ranges).toEqual(
      variant === 'weak-tag' ? [null, null] : reusable ? [null, 'bytes=4096-'] : [null, 'bytes=4096-', null]
    )
    expect(lib.s.jobs[0]).toMatchObject({
      state: '已完成',
      resumedBytes: reusable ? 4096 : 0
    })
    expect(readFileSync(lib.published.a)).toEqual(content)
    if (variant !== 'weak-tag') expect(readdirSync(lib.resumeDir)).toEqual([])
  }
)
it('resumes Commons with the revalidated original digest, never an unquoted HTTP validator', async () => {
  const input = join(dir, 'prefix.flac')
  writeFileSync(input, 'fLaC')
  const expected = createHash('sha1').update('fLaCwhole').digest('hex')
  const checkpoint = new TransferCheckpoint(lib.resumeDir, 'commons')
  const meta = (digest: string, etag: string, resume = false) => {
    const headers = new Headers({ etag, 'last-modified': 'Sun, 06 Oct 2013 07:09:46 GMT' })
    if (resume) headers.set('content-range', 'bytes 4-8/9')
    const r = new Response(null, { status: resume ? 206 : 200, headers })
    renditionChecksums.set(r, digest)
    return r
  }
  const opaque = 'a'.repeat(32)
  expect(checkpointProblem(meta(expected, 'W/"revision"'), 9)).toBe('weakTag')
  expect(checkpointProblem(meta('a'.repeat(32), opaque), 9)).toBe('weakTag')
  expect(await checkpoint.save(input, meta(expected, opaque), 'WM', 9)).toBe(4)
  const next = new TransferCheckpoint(lib.resumeDir, 'commons')
  expect(await next.range()).toBe('bytes=4-')
  expect(next.ifRange).toBeUndefined()
  expect(next.accepts(meta(expected, opaque, true), 'WM')).toBe(true)
  expect(next.accepts(meta(expected, opaque, true), 'another')).toBe(false)
  expect(next.accepts(meta('b'.repeat(40), opaque, true), 'WM')).toBe(false)
  expect(next.accepts(meta(expected, 'W/"revision"', true), 'WM')).toBe(false)
  const signal = new AbortController().signal
  writeFileSync(input, 'fLaCother')
  expect(await next.verifyRendition(input, signal)).toBe(false)
  writeFileSync(input, 'fLaCwhole')
  expect(await next.verifyRendition(input, signal)).toBe(true)
})

it('discards a range with a changed version even if Date and file length still look valid', async () => {
  const prefix = join(dir, 'prefix.mp3')
  writeFileSync(prefix, 'ID3')
  const part = new TransferCheckpoint(lib.resumeDir, 'version')
  const headers = {
    'last-modified': 'Thu, 17 Dec 2026 00:00:00 GMT',
    date: 'Fri, 18 Dec 2026 00:00:00 GMT'
  }
  expect(await part.save(prefix, new Response(null, { headers }), 'source', 10)).toBe(3)
  expect(await part.range()).toBe('bytes=3-')
  const reply = (modified: string) =>
    new Response(null, {
      status: 206,
      headers: { ...headers, 'last-modified': modified, 'content-range': 'bytes 3-9/10' }
    })
  expect(part.accepts(reply(headers['last-modified']), 'source')).toBe(true)
  expect(part.accepts(reply('Thu, 17 Dec 2026 00:00:01 GMT'), 'source')).toBe(false)
})
it('never uses a weak ETag, a malformed date or a nearly simultaneous modification as If-Range', () => {
  const modified = 'Thu, 17 Dec 2026 00:00:00 GMT'
  const problem = (extra: Record<string, string>) =>
    checkpointProblem(
      new Response(null, {
        headers: {
          'last-modified': modified,
          date: 'Fri, 18 Dec 2026 00:00:00 GMT',
          ...extra
        }
      }),
      500
    )
  expect(problem({})).toBeUndefined()
  expect(problem({ date: 'Thu, 17 Dec 2026 00:00:30 GMT' })).toBe('noTag')
  expect(problem({ 'last-modified': 'unknown' })).toBe('noTag')
  expect(problem({ date: 'Wed, 16 Dec 2026 00:00:00 GMT' })).toBe('noTag')
  expect(problem({ etag: 'W/"test"' })).toBe('weakTag')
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
it.each(['folder', 'quality', 'name', 'duplicate', 'missing', 'recording'])(
  '下载预览确认前发生变更时整批停止并要求复核（%s）',
  async (change) => {
    connectDecisions(({ token }) => {
      if (change === 'folder') lib.folder = join(dir, 'other')
      if (change === 'quality') lib.s.prefs.downloadQuality = 128000
      if (change === 'name') lib.s.prefs.downloadPattern = '{title}'
      if (change === 'duplicate') lib.s.prefs.duplicate = 'skip'
      if (change === 'missing') delete lib.data.a
      if (change === 'recording') lib.data.b.remote = { id: 14 }
      answerDecision(token, 'alternate')
    })
    const result = await d.enqueue({ type: 'queueDownloads', ids: ['a', 'b'], preview: true })
    expect(result).toContain('重新确认')
    expect(lib.s.jobs).toEqual([])
  }
)

it('预览期间有同类任务入队时不会静默缩减普通下载批次', async () => {
  connectDecisions(({ token }) => {
    lib.s.jobs.push(make('a', '已暂停'))
    answerDecision(token, 'alternate')
  })
  const result = await d.enqueue({ type: 'queueDownloads', ids: ['a', 'b'], preview: true })
  expect(result).toContain('重新确认')
  expect(lib.s.jobs.map((job) => job.id)).toEqual(['a'])
})

it('音乐批次允许并行加入歌词任务或调整视频清晰度', async () => {
  connectDecisions(({ token }) => {
    lib.s.jobs.push({ ...make('lyric-a', '已暂停'), trackId: 'a', kind: 'lyrics' })
    lib.s.prefs.mvDownloadQuality = 720
    answerDecision(token, 'alternate')
  })
  const result = await d.enqueue({ type: 'queueDownloads', ids: ['a', 'b'], preview: true })
  expect(result).toBe('')
  expect(lib.s.jobs.map((job) => job.id)).toEqual(['b', 'a', 'lyric-a'])
})

it.each(['queued', 'settings'])('does not silently change a directory batch during preview (%s)', async change => {
  lib.s.prefs.downloadSwitch = true
  connectDecisions(({ token }) => {
    if (change === 'queued') lib.s.jobs = [make('a', '已暂停')]
    else lib.s.prefs.downloadSwitch = false
    answerDecision(token, 'alternate')
  })
  const publish = vi.fn()
  const result = await d.enqueue({ type: 'queueDownloads', ids: ['a', 'b'], preview: true }, {
    separate: false, skipped: 0, alternatives: new Set(['b']),
    tracks: new Map([['a', lib.data.a], ['b', lib.data.b]]), publish
  })
  expect(result).toContain('重新确认')
  expect(publish).not.toHaveBeenCalled()
  expect(lib.s.jobs.map(j => j.id)).toEqual(change === 'queued' ? ['a'] : [])
})

it.each([true, false])('uses the previewed directory for the actual transfer (subfolder %s)', async separate => {
  const target = separate ? join(dir, '晚安_现场') : dir
  const open = vi.spyOn(mediaStream, 'stream').mockResolvedValue(
    new Response('ID3-Audio-Example', {headers: { 'content-type': 'audio/mpeg', 'content-length': '17' }})
  )
  let preview: string | undefined
  connectDecisions(({token,decision}) => {
    preview = decision?.items?.[0]?.detail
    answerDecision(token, 'alternate')
  })
  try {
    const publish = vi.fn()
    await d.enqueue({type:'queueDownloads',ids:['a','a'],name:'晚安/现场',preview:true},
      { separate, tracks:new Map([['a',lib.data.a]]), skipped:0, publish })
    expect(preview).toBe(target)
    expect(publish).toHaveBeenCalledOnce()
    expect(lib.s.jobs).toHaveLength(1)
    expect(lib.s.jobs[0].state).toBe('已暂停')
    lib.save()
    expect(new Library(dir).s.jobs[0].subfolder).toBe(separate ? '晚安_现场' : undefined)
    await op('resume', ['a'])
    await vi.waitFor(() => expect(lib.s.jobs[0].state).toBe('已完成'), {timeout:4000})
    expect(dirname(lib.published.a)).toBe(target)
    expect(readFileSync(lib.published.a, 'utf8')).toBe('ID3-Audio-Example')
  } finally {
    open.mockRestore()
  }
})
it('skips only intact copies in the requested destination, including copies after reload', async () => {
  const path = join(dir, 'saved.mp3')
  writeFileSync(path, 'original')
  lib.s.jobs = [
    {
      ...make('copy-1', '已完成'),
      trackId: 'a',
      total: 8,
      bytes: 8,
      integrity: 'ok',
      digest: await checksum(path),
      verifiedAt: Date.now(),
      fileName: 'saved.mp3',
      format: 'mp3'
    }
  ]
  lib.published['copy-1'] = path
  lib.save()
  const restored = new Library(dir)
  restored.folder = dir
  const manager = new Downloads(restored, () => {})
  try {
    const preview = vi.fn()
    connectDecisions(({ token }) => {
      preview()
      answerDecision(token, 'cancel')
    })
    const enqueue = (separate = false) =>
      manager.enqueue(
        { type: 'queueDownloads', ids: ['a'], name: 'work', preview: true },
        { separate, tracks: new Map([['a', lib.data.a]]), skipped: 0, publish: vi.fn() }
      )
    expect(await enqueue()).toContain('已保存')
    expect(preview).not.toHaveBeenCalled()
    await enqueue(true)
    expect(preview).toHaveBeenCalledOnce()
    restored.s.jobs[0].verifiedAt = 1
    writeFileSync(path, 'modified')
    await enqueue()
    rmSync(path)
    await enqueue()
    expect(preview).toHaveBeenCalledTimes(3)
  } finally {
    manager.shutdown()
  }
})
it.each(['rename', 'skip', 'ask'] as const)(
  'keeps an existing file under concurrent %s publication',
  async (duplicate) => {
    lib.s.prefs.duplicate = duplicate
    lib.s.prefs.concurrency = 3
    for (const id of ['a', 'b', 'c']) lib.data[id].title = 'same'
    const target = join(dir, '海 - same.mp3')
    writeFileSync(target, 'original')
    const stream = vi
      .spyOn(mediaStream, 'stream')
      .mockImplementation(
        async () =>
          new Response('ID3-Audio-Example', {
            headers: { 'content-type': 'audio/mpeg', 'content-length': '17' }
          })
      )
    try {
      await d.enqueue({ type: 'queueDownloads', ids: ['a', 'b', 'c'], name: 'batch' })
      await vi.waitFor(
        () =>
          expect(
            lib.s.jobs.filter((j) => j.state === (duplicate === 'skip' ? '已跳过' : '已完成'))
          ).toHaveLength(3),
        { timeout: 5000 }
      )
      expect(readFileSync(target, 'utf8')).toBe('original')
      expect(new Set(Object.values(lib.published)).size).toBe(duplicate === 'skip' ? 0 : 3)
    } finally {
      stream.mockRestore()
    }
  }
)

it('round-trips a 10,000-track paused batch and preserves order through scheduling', async () => {
  const ids = Array.from({ length: 10000 }, (_, i) => 'large-' + i)
  const tracks = new Map(ids.map((id) => [id, { ...lib.data.a, id, title: id }]))
  connectDecisions(({ token }) => answerDecision(token, 'alternate'))
  await d.enqueue(
    { type: 'queueDownloads', ids, name: 'big', preview: true },
    { separate: true, tracks, skipped: 0, publish: () => lib.add([...tracks.values()]) }
  )
  lib.save()
  const jobs = new Library(dir).s.jobs
  expect(queueOrder(jobs).map((job) => job.id)).toEqual(ids)
  expect(jobs.every((j) => j.state === '已暂停' && j.subfolder === 'big')).toBe(true)
  await op('schedule', ids, Date.now() + 60000)
  expect(lib.s.jobs.every((j) => j.state === '等待中')).toBe(true)
  await op('pause', ids)
  expect(lib.s.jobs.every((j) => j.state === '已暂停')).toBe(true)
}, 15000)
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
it.each([
  [false, false],
  [true, false],
  [false, true],
  [true, true]
])(
  'restores verified bytes and emits one queue completion (alternate %s, date %s)',
  async (alternate, dateOnly) => {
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
      const modified = 'Thu, 17 Dec 2026 00:00:00 GMT'
      const headers: Record<string, string> = { 'content-type': 'audio/mpeg' }
      if (dateOnly) {
        headers['last-modified'] = modified
        headers.date = 'Fri, 18 Dec 2026 00:00:00 GMT'
      } else headers.etag = '"full"'
      expect(new Headers(init.headers).get('if-range')).toBe(
        range ? (dateOnly ? modified : '"full"') : null
      )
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
it.each([false, true])('播放提示的 HQ 单独获准后断线重试仍下载该档，换源开关 %s', async switched => {
  const track = lib.data.a
  const replacement = switched ? { ...track, source: 'KW', id: 'KW_44', remote: { id: '44' } } : undefined
  d = new Downloads(lib, idle.refresh, () => ({ duration: 4, replacement, quality: 'MP3 · ≈320 kbps' }))
  Object.assign(lib.s.prefs, { downloadQuality: 999000, downloadSwitch: switched, connectionRetries: 1 })
  const hq = Buffer.alloc(160000)
  hq.write('ID3')
  let disconnected = false
  const catalog = vi.spyOn(online, 'alternativeBatches').mockImplementation(async function* () { yield [] })
  const open = vi.spyOn(mediaStream, 'stream').mockImplementation(async (_, __, ___, level) => {
    const high = level === 320000
    const headers = { 'content-type': 'audio/mpeg', 'content-length': high ? '160000' : '64000' }
    if (high && !disconnected) {
      disconnected = true
      return new Response(new ReadableStream({
        start(controller) { controller.error(Object.assign(Error('断线'), { code: 'ECONNRESET' })) }
      }), { headers })
    }
    return new Response(high ? hq : hq.subarray(0, 64000), { headers })
  })
  try {
    d.add('a')
    await vi.waitFor(() => expect(d.running.size).toBe(0), { timeout: 3500 })
    const target = switched ? 'KW' : 'NC'
    expect(open.mock.calls.map(([t, , , level, purpose]) => [t.source, level, purpose])).toEqual([
      ['NC', 999000, 'download'],
      ...(switched ? [['KW', 999000, 'download']] : []),
      [target, 320000, 'download'], [target, 320000, 'download']
    ])
    if (!switched) expect(catalog).not.toHaveBeenCalled()
    expect(lib.s.jobs[0]).toMatchObject({ state: '已完成', actualSource: target, actualQuality: 'MP3 · ≈320 kbps' })
    expect(readFileSync(lib.published.a)).toEqual(hq)
  } finally {
    open.mockRestore()
    catalog.mockRestore()
  }
})

it.each([false, true])('正文提前结束时沿用同一 HQ 的有效断点，替代来源 %s', async switched => {
  const replacement = switched ? { ...lib.data.a, source: 'KW', id: 'KW_44', remote: { id: '44' } } : undefined
  d = new Downloads(lib, idle.refresh, () => ({ duration: 4, replacement }))
  Object.assign(lib.s.prefs, { downloadQuality: 320000, downloadSwitch: switched, connectionRetries: 1 })
  const high = Buffer.alloc(160000, 13)
  high.write('ID3')
  const source = switched ? 'KW' : 'NC'
  const open = vi.spyOn(mediaStream, 'stream').mockImplementation(async (item, range) => {
    const headers = { 'content-type': 'audio/mpeg', etag: '"hq"' }
    if (item.source !== source)
      return new Response(high.subarray(0, 64000), { headers: { ...headers, 'content-length': '64000' } })
    if (!range) return new Response(high.subarray(0, 4096), { headers: { ...headers, 'content-length': '160000' } })
    return new Response(high.subarray(4096), {
      status: 206,
      headers: { ...headers, 'content-length': '155904', 'content-range': 'bytes 4096-159999/160000' }
    })
  })
  try {
    d.add('a')
    await vi.waitFor(() => expect(d.running.size).toBe(0), { timeout: 3500 })
    expect(open.mock.calls.map(([item, range, , level, , , , tag]) => [item.source, range, level, tag])).toEqual([
      ...(switched ? [['NC', null, 320000, undefined]] : []),
      [source, null, 320000, undefined], [source, 'bytes=4096-', 320000, '"hq"']
    ])
    expect(lib.s.jobs[0]).toMatchObject({
      state: '已完成', actualSource: source, actualQuality: 'MP3 · ≈320 kbps', resumedBytes: 4096
    })
    expect(readFileSync(lib.published.a).equals(high)).toBe(true)
  } finally {
    open.mockRestore()
  }
})

it('进度定时器排队时，仍能在首段写入后立即暂停并保存准确的断点', async () => {
  const firstWrite = deferred<number | undefined>()
  d = new Downloads(lib, () => {
    idle.refresh()
    const job = lib.s.jobs[0]
    if (job?.bytes && job.state === '下载中') firstWrite.resolve(job.bytes)
  })
  const open = vi.spyOn(mediaStream, 'stream').mockImplementation(async () => new Response(
    new ReadableStream({ start(c) { c.enqueue(Buffer.from('ID3-Au')) } }),
    { headers: { 'content-type': 'audio/mpeg', 'content-length': '17', etag: '"song"' } }
  ))
  // 仅挂起周期刷新，保留文件系统、任务超时和队列完成通知的真实时序。
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
  const timer = setTimeout(() => firstWrite.resolve(undefined), 2000)
  try {
    d.add('a')
    expect(await firstWrite.promise, '未收到正确的首次写入进度').toBe(6)
    await op('pause', ['a'])
    await idle.wait(d, () => '暂停首段')
    expect(lib.s.jobs[0]).toMatchObject({ state: '已暂停', bytes: 6, checkpointBytes: 6 })
    expect(lib.published.a).toBeUndefined()
  } finally {
    clearTimeout(timer)
    vi.useRealTimers()
    await d.shutdown()
    open.mockRestore()
  }
})

it.each(['忽略范围', '版本变化', '重启后恢复', '仍然降档', '临时故障'])(
  '下载恢复时重新核实原 HQ，%s', async mode => {
    const high = Buffer.alloc(160000, 7)
    high.write('ID3')
    const low = Buffer.alloc(64000, 2)
    low.write('ID3')
    Object.assign(lib.s.prefs, { downloadQuality: 999000, playQuality: 128000, connectionRetries: 1 })
    const headers = { 'content-type': 'audio/mpeg', etag: '"hq"', 'content-length': String(high.length) }
    let first = true, failed = false, restored = false
    const phase = () => mode + ' ' + (lib.s.jobs[0]?.phase ?? lib.s.jobs[0]?.state ?? '未入队')
    const open = vi.spyOn(mediaStream, 'stream').mockImplementation(async (_, range, __, level) => {
      if (first) {
        first = false
        return new Response(new ReadableStream({ start(c) { c.enqueue(high.subarray(0, 4096)) } }), { headers })
      }
      if (range && mode === '临时故障' && !failed) {
        failed = true
        throw new PlaybackHttpError(new Response(null, { status: 503 }))
      }
      if (range && (mode === '版本变化' || mode === '临时故障' || restored)) {
        const same = mode === '临时故障' || restored
        const data = same ? high : low
        return new Response(data.subarray(4096), { status: 206, headers: {
          ...headers, etag: same ? '"hq"' : '"lq"', 'content-length': String(data.length - 4096),
          'content-range': 'bytes 4096-' + (data.length - 1) + '/' + data.length
        } })
      }
      if (level === 320000 && mode !== '仍然降档') return new Response(high, { headers })
      return new Response(low, { headers: { ...headers, etag: '"lq"', 'content-length': String(low.length) } })
    })
    try {
      d.add('a')
      await vi.waitFor(() => expect(lib.s.jobs[0].bytes).toBe(4096), { timeout: 3200 })
      await op('pause', ['a'])
      await idle.wait(d, phase)
      expect(lib.s.jobs[0]).toMatchObject({ actualQuality: 'MP3 · ≈320 kbps', checkpointBytes: 4096 })
      lib.s.prefs.downloadQuality = 128000
      if (mode === '重启后恢复') {
        d.shutdown()
        lib.save()
        lib = new Library(dir)
        lib.folder = dir
        d = new Downloads(lib, idle.refresh)
      }
      await op('resume', ['a'])
      await idle.wait(d, phase, performance.now(), 3500)
      const job = lib.s.jobs[0]
      expect(open.mock.calls[1][1]).toBe('bytes=4096-')
      expect(open.mock.calls[1][7]).toBe('"hq"')
      expect(open.mock.calls.every(([, range, , level, purpose, , , tag]) =>
        purpose === 'download' && level !== 128000 && (range ? tag === '"hq"' : !tag))).toBe(true)
      if (mode === '仍然降档') {
        expect(job).toMatchObject({ state: '失败', checkpointBytes: 4096, actualQuality: 'MP3 · ≈320 kbps' })
        expect(job.reason).toContain('音质')
        expect(await new TransferCheckpoint(lib.resumeDir!, job.id).range()).toBe('bytes=4096-')
        expect(lib.published.a).toBeUndefined()
        restored = true
        d.retry(job.id)
        await idle.wait(d, phase, performance.now(), 3500)
        expect(lib.s.jobs[0]).toMatchObject({
          state: '已完成', resumedBytes: 4096, actualQuality: 'MP3 · ≈320 kbps', requested: 999000
        })
        expect(readFileSync(lib.published.a).equals(high)).toBe(true)
      } else {
        expect(job).toMatchObject({ state: '已完成', actualQuality: 'MP3 · ≈320 kbps', requested: 999000,
          resumedBytes: mode === '临时故障' ? 4096 : 0 })
        expect(readFileSync(lib.published.a).equals(high)).toBe(true)
      }
    } finally {
      open.mockRestore()
    }
  }
)

it('resumes a higher tier selected automatically without sending its validator to the original source', async () => {
  const track = lib.data.a
  const replacement = { ...track, source: 'KW', id: 'KW_44', remote: { id: '44' } }
  d = new Downloads(
    lib,
    () => {},
    () => ({ duration: 4, replacement })
  )
  Object.assign(lib.s.prefs, { downloadQuality: 320000, downloadSwitch: true })
  const content = Buffer.alloc(160000)
  content.write('ID3')
  const requests: string[] = []
  vi.stubGlobal('fetch', async (input: URL | string, init: RequestInit) => {
    const url = new URL(input)
    if (url.pathname.includes('player/url'))
      return Response.json({
        data: [{ id: 13, code: 200, type: 'mp3', url: 'https://cdn.music.126.net/original.mp3' }]
      })
    if (url.hostname === 'mobi.kuwo.cn')
      return Response.json({ data: { url: 'https://file.kuwo.cn/candidate.mp3', duration: 4 } })
    const h = new Headers(init.headers)
    requests.push(url.pathname + ' ' + (h.get('if-range') || 'full'))
    const headers = { 'content-type': 'audio/mpeg' }
    if (url.hostname === 'cdn.music.126.net')
      return new Response('ID3', { headers: { ...headers, 'content-length': '64000' } })
    if (url.hostname !== 'file.kuwo.cn') throw Error('unexpected')
    if (h.get('range') === 'bytes=4096-')
      return new Response(content.subarray(4096), {
        status: 206,
        headers: {
          ...headers,
          etag: '"other"',
          'content-length': '155904',
          'content-range': 'bytes 4096-159999/160000'
        }
      })
    return new Response(
      new ReadableStream({
        start(c) {
          c.enqueue(content.subarray(0, 4096))
        }
      }),
      { headers: { ...headers, etag: '"other"', 'content-length': '160000' } }
    )
  })
  d.add('a')
  await vi.waitFor(() => expect(lib.s.jobs[0].bytes).toBe(4096), { timeout: 3200 })
  await op('pause', ['a'])
  await vi.waitFor(() => expect(d.running.size).toBe(0))
  expect(lib.s.jobs[0].checkpointBytes).toBe(4096)
  await op('resume', ['a'])
  await vi.waitFor(() => expect(d.running.size).toBe(0), { timeout: 3500 })
  expect(requests).toEqual(['/original.mp3 full', '/candidate.mp3 full', '/candidate.mp3 "other"'])
  expect(lib.s.jobs[0]).toMatchObject({ state: '已完成', actualSource: 'KW', resumedBytes: 4096 })
  expect(readFileSync(lib.published.a)).toEqual(content)
})
it.each(['KW', 'QQ'])(
  'reports the provider refusal and only switches on an opted-in exact match for %s',
  async (source) => {
    const track = lib.data.a
    Object.assign(track, { source, format: source, remote: { id: '44', mediaMid: '44' } })
    const replacement = { ...track, source: 'NC', id: 'NC_13', remote: { id: 13 } }
    d = new Downloads(
      lib,
      () => {},
      () => ({ duration: 4, replacement })
    )
    const content = Buffer.alloc(64000)
    content.write('ID3')
    const calls: string[] = []
    vi.stubGlobal('fetch', async (input: URL | string) => {
      const u = new URL(input)
      calls.push(u.hostname)
      if (u.hostname === 'mobi.kuwo.cn')
        return Response.json({
          code: 407,
          msg: '当前地区不可用',
          data: { url: 'https://file.kuwo.cn/notice.mp3' }
        })
      if (u.hostname === 'u.y.qq.com')
        return Response.json({
          code: 0,
          req: { code: 0, data: { midurlinfo: [{ songmid: '44', result: 104003, purl: '' }] } }
        })
      if (u.pathname.includes('player/url'))
        return Response.json({
          data: [{ id: 13, code: 200, type: 'mp3', url: 'https://cdn.music.126.net/full.mp3' }]
        })
      if (u.hostname === 'cdn.music.126.net')
        return new Response(content, {
          headers: { 'content-type': 'audio/mpeg', 'content-length': '64000' }
        })
      throw Error('unexpected')
    })
    d.add('a')
    await vi.waitFor(() => expect(d.running.size).toBe(0))
    expect(lib.s.jobs[0].reason).toMatch(source === 'QQ' ? /104003/ : /地区|region/)
    expect(calls).toEqual([source === 'QQ' ? 'u.y.qq.com' : 'mobi.kuwo.cn'])
    lib.s.prefs.downloadSwitch = true
    lib.s.jobs = []
    d.add('a')
    await vi.waitFor(() => expect(d.running.size).toBe(0), { timeout: 3000 })
    expect(lib.s.jobs[0]).toMatchObject({ actualSource: 'NC', state: '已完成' })
    expect(readFileSync(lib.published.a)).toEqual(content)
  }
)
it('recovers Hi-Res from FLAC stream info even when a range omitted the header', () => {
  const job = { ...make('a'), actualQuality: 'FLAC · ≈2220 kbps', sampleRate: 96000, bitDepth: 24 }
  applyMeasuredRate(job)
  applyMeasuredRate(job)
  expect(job.actualQuality).toBe('FLAC · Hi-Res · ≈2220 kbps')
  expect(betterQuality('FLAC', job.actualQuality)).toBe(true)
})
it('publishes one verified file per queued track over loopback, even with duplicate selections', async () => {
  const sound = guideWave(4)
  const received: string[] = []
  const server = createServer((request, response) => {
    received.push(request.url!)
    response.writeHead(200, { 'content-type': 'audio/wav', 'content-length': sound.length })
    response.end(sound)
  })
  const local = globalThis.fetch
  vi.stubGlobal('fetch', vi.fn(() => { throw Error('Unexpected external request') }))
  const open = vi.spyOn(mediaStream, 'stream').mockImplementation(async (track, range, signal, _, purpose) => {
    const address = server.address()
    if (!address || typeof address === 'string' || purpose !== 'download' || range) throw Error('Unexpected transfer')
    return local('http://127.0.0.1:' + address.port + '/' + track.source, { signal, redirect: 'error' })
  })
  try {
    await new Promise<void>((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve))
    const sources = ['NC', 'QQ', 'KG', 'BI'] as const
    const ids = sources.map(source => 'sample-' + source)
    lib.add(sources.map((source, i) => ({
      ...lib.data.a, id: ids[i], title: ids[i], source, format: source, remote: { id: i + 1 }
    })))
    await d.enqueue({ type: 'queueDownloads', ids: [...ids, ...ids] })
    await vi.waitFor(() => expect(lib.s.jobs.map(j => j.state)).toEqual(ids.map(() => '已完成')), { timeout: 4000 })
    expect(received.sort()).toEqual(sources.map(s => '/' + s).sort())
    expect(open).toHaveBeenCalledTimes(4)
    expect(new Set(ids.map(id => lib.published[id])).size).toBe(4)
    for (const id of ids) expect(readFileSync(lib.published[id]).equals(sound)).toBe(true)
  } finally {
    open.mockRestore()
    server.closeAllConnections()
    await new Promise<void>(resolve => server.close(() => resolve()))
  }
})
it.each([
  [{ freeTrialInfo: { start: 0, end: 30 } }, '试听片段'],
  [{ isTrial: 1 }, '试听片段'],
  [{ canDownload: false }, '未开放完整歌曲下载']
] as const)('does not transfer or publish a restricted response %o', async (flags, reason) => {
  const fetch = vi.fn(async (input: string | URL) => {
    if (!new URL(input).pathname.endsWith('player/url/v1')) throw Error('Unexpected media request')
    return Response.json({ data: [{ id: 13, code: 200, type: 'mp3', url: 'https://cdn.music.126.net/test.mp3', ...flags }] })
  })
  vi.stubGlobal('fetch', fetch)
  await d.enqueue({ type: 'queueDownloads', ids: ['a'] })
  await vi.waitFor(() => expect(lib.s.jobs[0].state).toBe('失败'), { timeout: 3000 })
  expect(lib.s.jobs[0]).toMatchObject({ bytes: 0, issue: 'source', reason: expect.stringContaining(reason) })
  expect(lib.published.a).toBeUndefined()
  expect(fetch).toHaveBeenCalledTimes(1)
  expect(readdirSync(dir).filter(name => /\.(mp3|part)$/.test(name))).toEqual([])
})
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

it.each([
  [false, false, true],
  [true, false, true],
  [true, true, true],
  [true, true, false],
  [false, true, true]
])('downloads with embedding %s, sidecar %s, lyric tag accepted %s', async (embed, sidecar, accepted) => {
  expect(lib.s.prefs.embedLyrics).toBe(false)
  lib.s.prefs.embedLyrics = embed
  lib.s.prefs.downloadLyrics = sidecar
  lib.save()
  expect(new Library(dir).s.prefs.embedLyrics).toBe(embed)
  const open = vi
    .spyOn(mediaStream, 'stream')
    .mockResolvedValue(
      new Response('ID3-Audio-Example', {
        headers: { 'content-type': 'audio/mpeg', 'content-length': '17' }
      })
    )
  const source = {
    lyric: '[00:01.00]<1000,500>海<1500,200>风\r\n[00:03.00]再次相遇',
    native: { format: 'lrc' as const, bytes: Buffer.from('[00:01.00]海风') },
    tracks: {}
  }
  expect(embeddedText({ ...source, lyric: 'a\0b' })).toBe('')
  expect(embeddedText({ ...source, lyric: 'a'.repeat(1000001) })).toBe('')
  const fetchLyrics = vi.spyOn(online, 'lyrics').mockResolvedValue(source)
  const writer = vi.mocked(metadataTask)
  const attempts: (string | undefined)[] = []
  writer.mockImplementation(async (task) => {
    const { files, patch } = task as { files: string[]; patch: { lyrics?: string } }
    attempts.push(patch.lyrics)
    return patch.lyrics && !accepted ? [] : files
  })
  try {
    await d.enqueue({ type: 'queueDownloads', ids: ['a'] })
    await vi.waitFor(() => expect(lib.s.jobs[0].state).toBe('已完成'), { timeout: 4000 })
    const job = lib.s.jobs[0]
    expect(job.embeddedLyrics).toBe(embed ? accepted : undefined)
    expect(job.tagWarning).toBeUndefined()
    expect(!!job.lyricFiles?.length).toBe(sidecar)
    expect(fetchLyrics).toHaveBeenCalledTimes(embed || sidecar ? 1 : 0)
    expect(attempts[0]).toBe(embed ? '[00:01.00]海风\n[00:03.00]再次相遇' : undefined)
    if (embed && !accepted) expect(attempts).toHaveLength(2)
    expect(readFileSync(lib.published.a, 'utf8')).toBe('ID3-Audio-Example')
  } finally {
    open.mockRestore()
    fetchLyrics.mockRestore()
    writer.mockImplementation(async () => [])
  }
})
