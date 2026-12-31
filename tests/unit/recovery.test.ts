import { it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest'
import { deflateSync } from 'node:zlib'
import { picture } from '../../src/shared/appearance'
import { readLyrics } from '../../src/services/lyrics/localLyrics'
import { join } from 'node:path'
import {
  renameSync,
  mkdtempSync,
  mkdirSync,
  mkdtempDisposableSync,
  realpathSync,
  writeFileSync,
  readFileSync,
  readdirSync,
  existsSync
} from 'node:fs'
import { Order, entries } from '../../src/core/queue'
import { Failures } from '../../src/core/failures'
import { fitWindow } from '../../src/core/layout'
import { Library } from '../../src/main/library/library'
import { downloadIdle } from '../helpers/download-idle'
import { Downloads } from '../../src/main/downloads/downloads'
import { metadataTask } from '../../src/main/worker'
import { audit } from '../../src/main/audit'
import { recycle } from '../../src/main/library/recycle'
import { shell, dialog } from 'electron'
import { answerDecision, connectDecisions, disconnectDecisions } from '../../src/main/decision'
// 这些传输样本仅含合成头。真实标签往返由 tests/e2e/metadata.mjs 和
// tests/e2e/download-ui.mjs 在已构建工作线程上验证。
vi.mock('../../src/main/worker', () => ({ metadataTask: vi.fn() }))
const tagWorker = vi.mocked(metadataTask)
vi.mock('electron', () => ({
  nativeImage: {
    createFromBuffer: () => ({
      isEmpty: () => false,
      getSize: () => ({ width: 1, height: 1 }),
      toPNG: () => Buffer.from('cover')
    })
  },
  dialog: {
    showOpenDialog: vi.fn()
  },
  shell: { showItemInFolder: vi.fn(), trashItem: vi.fn() }
}))
let dir: string, lib: Library, d: Downloads
let mode: string, requests: number
const title = '海岸',
  file = '测试 - 海岸'
const bytes = Buffer.from('ID3-Audio-Example')
const done = async () => vi.waitFor(() => expect(d.running.size).toBe(0), { timeout: 4000, interval: 20 })
// 同一套回归只申请一个父目录，避免数百份曲库和断点积累在系统临时目录中。
let root: string
beforeAll(() => {
  mkdirSync('.scratch', { recursive: true })
  const suite = mkdtempDisposableSync(join('.scratch', 'download-recovery-'))
  root = realpathSync.native(suite.path)
  return () => suite.remove()
})
beforeEach(() => {
  tagWorker.mockReset().mockResolvedValue([])
  vi.mocked(shell.trashItem).mockReset()
  connectDecisions(({ token }) => answerDecision(token, 'confirm'))
  // 重新关联 Windows 文件夹时按 realpath 返回的文件系统大小写匹配。
  dir = realpathSync.native(mkdtempSync(join(root, '轻音 下载回归 ')))
  lib = new Library(dir)
  lib.folder = dir
  lib.add([
    {
      id: 'x',
      title,
      artist: '测试',
      album: '',
      format: 'NC',
      source: 'NC',
      duration: 4,
      remote: { id: 13 }
    }
  ])
  d = new Downloads(lib, () => {})
  mode = 'ok'
  requests = 0
  vi.stubGlobal('fetch', async (url: string | URL, opts: RequestInit) => {
    if (String(url).includes('player/url'))
      return Response.json({
        data: [{ code: 200, type: 'mp3', url: 'https://cdn.music.126.net/test.mp3', freeTrialInfo: null }]
      })
    if (mode === 'multi' && String(url).includes('song/lyric'))
      return Response.json({
        yrc: { lyric: '[1000,300](1000,300,0)风' },
        ytlrc: { lyric: '[00:01]Wind' },
        yromalrc: { lyric: '[1000,300](1000,300,0)feng' }
      })
    if (mode === 'yrc' && String(url).includes('song/lyric'))
      return Response.json({ lrc: { lyric: '[00:01]风' }, yrc: { lyric: '[1000,300](1000,300,0)风' } })
    if (String(url).includes('song/lyric'))
      return Response.json({ lrc: { lyric: mode === 'timed' ? '[00:01]<0,50>风' : '[00:01]风' } })
    expect(String(url)).toBe('https://cdn.music.126.net/test.mp3')
    expect(opts.headers).toEqual({})
    requests++
    if (mode === 'stalled')
      return new Response(
        new ReadableStream({
          start(controller) {
            controller.enqueue(bytes)
          }
        }),
        { headers: { 'content-type': 'audio/mpeg' } }
      )
    if (mode === 'delay')
      return new Promise<Response>((_, reject) =>
        opts.signal?.addEventListener('abort', () => reject(Error('stop')), { once: true })
      )
    return new Response(mode === 'short' ? bytes.subarray(0, 3) : bytes, {
      status: mode === 'range' ? 206 : 200,
      headers: { 'content-type': 'audio/mpeg', 'content-length': String(bytes.length) }
    })
  })
})
afterEach(async () => {
  disconnectDecisions()
  vi.unstubAllGlobals()
  // 结束上一项的延迟保存，不能让旧写入在下一次换源时继续占用磁盘。
  await lib.finish()
})
it('imports Java scene settings alongside the library and restores the previous profile', async () => {
  const original = { name: '夜', value: { ...picture, blur: 27 } }
  lib.s.designs = [original]
  const backup = join(dir, 'config.lmd')
  writeFileSync(
    backup,
    deflateSync(
      JSON.stringify({
        history: [],
        backgroundProfiles: {
          GLOBAL: { style: 'AURORA', blur: 68 },
          presets: { 夜: { blur: 10 }, 风: { style: 'MESH' } }
        },
        behavior: { cleanup: 2 },
        rankTabEnabled: true,
        autoUpdate: false
      })
    )
  )
  vi.mocked(dialog.showOpenDialog).mockResolvedValueOnce({ canceled: false, filePaths: [backup] })
  await lib.import()
  const saved = new Library(dir).s
  expect(saved.scenes.home).toMatchObject({ texture: 'aurora', blur: 68 })
  expect(saved.designs).toMatchObject([original, { name: '风', value: { texture: 'mesh' } }])
  expect(saved.prefs).toMatchObject({
    cachePolicy: 'manual',
    rankTabEnabled: true,
    autoCheckUpdates: false
  })
  expect(await lib.restore()).toBe('restart')
  const restored = new Library(dir).s
  expect(restored.scenes).toEqual({})
  expect(restored.designs).toEqual([original])
  expect(restored.prefs.cachePolicy).toBe('trim')
})
it('keeps the original YRC payload for both downloads and can read the result back', async () => {
  mode = 'yrc'
  d.add('x')
  await done()
  d.add('x', 'lyrics')
  await done()
  for (const name of [file + '.yrc', file + ' (1).yrc']) {
    expect(readFileSync(join(dir, name), 'utf8')).toBe('[1000,300](1000,300,0)风')
    expect((await readLyrics(join(dir, name))).lyric).toBe('[00:01.000]<0,300>风')
  }
  expect(lib.s.jobs[0].format).toBe('yrc')
  expect(lib.s.jobs[1].lyricFormat).toBe('yrc')
  expect(await d.completed('lyric-x')).toBe(join(dir, file + ' (1).yrc'))
  expect(existsSync(join(dir, file + '.lrc'))).toBe(false)
})
it('keeps each independent lyric file in its own format and honors the auxiliary track switch', async () => {
  mode = 'multi'
  d.add('x')
  await done()
  expect(readFileSync(join(dir, file + '.trans.lrc'), 'utf8')).toBe('[00:01]Wind')
  expect(readFileSync(join(dir, file + '.roma.yrc'), 'utf8')).toBe('[1000,300](1000,300,0)feng')
  lib.s.prefs.downloadLyricTracks = false
  d.add('x', 'lyrics')
  await done()
  expect(existsSync(join(dir, file + ' (1).yrc'))).toBe(true)
  expect(readdirSync(dir).filter((name) => name.startsWith(file + ' (1).'))).toEqual([file + ' (1).yrc'])
})
it.each(['music', 'lyrics'] as const)(
  'removes all %s lyric tracks after a rename and restart',
  async (kind) => {
    mode = 'multi'
    lib.s.prefs.lyricLrcCopy = true
    const original = join(dir, file + (kind === 'music' ? '.mp3' : '.yrc'))
    writeFileSync(original, 'unchanged')
    d.add('x', kind)
    await done()
    lib.save()
    const restored = new Library(dir)
    const queue = new Downloads(restored, () => {})
    const base = join(dir, file + ' (1).')
    const suffixes = ['yrc', 'trans.lrc', 'roma.yrc', 'lrc']
    if (kind === 'music') suffixes.unshift('mp3')
    const paths = suffixes.map((suffix) => base + suffix)
    const job = restored.s.jobs[0]
    expect(job.lyricFiles?.map((f) => f.suffix)).toEqual(suffixes.slice(1))
    const reviewed: string[] = []
    connectDecisions(({ token, decision }) => {
      for (const item of decision?.lyrics || []) reviewed.push(item.path)
      answerDecision(token, decision?.lyrics?.length ? 'trashLyrics' : 'cancel')
    })
    vi.mocked(shell.trashItem).mockImplementation(async (path) => renameSync(path, path + '.recycled'))
    await queue.remove([job])
    expect(reviewed).toEqual(paths.slice(1))
    expect(vi.mocked(shell.trashItem).mock.calls.flat()).toEqual(paths)
    expect(paths.every((p) => !existsSync(p) && existsSync(p + '.recycled'))).toBe(true)
    expect(readFileSync(original, 'utf8')).toBe('unchanged')
    expect(restored.s.jobs).toEqual([])
  }
)

it('gives different audio formats separate lyrics when keeping both copies', async () => {
  mode = 'multi'
  lib.s.prefs.duplicate = 'rename'
  const original = join(dir, file)
  writeFileSync(original + '.flac', 'audio')
  writeFileSync(original + '.yrc', 'original')
  d.add('x')
  await done()
  const job = lib.s.jobs[0]
  expect(job.fileName).toBe(file + ' (1).mp3')
  expect(job.lyricFiles?.map((f) => f.suffix)).toContain('yrc')
  expect(readFileSync(original + '.yrc', 'utf8')).toBe('original')
  expect(existsSync(original + ' (1).yrc')).toBe(true)
})
it('protects pre-existing translations and edited lyrics even if byte counts match', async () => {
  mode = 'multi'
  lib.s.prefs.lyricLrcCopy = true
  const base = join(dir, file)
  writeFileSync(base + '.trans.lrc', '[00:01]Breeze')
  d.add('x')
  await done()
  writeFileSync(base + '.roma.yrc', '[1000,300](1000,300,0)wind')
  writeFileSync(base + '.jpg', 'cover')
  connectDecisions(({ token, decision }) =>
    answerDecision(token, decision?.lyrics?.length ? 'trashLyrics' : 'cancel')
  )
  await d.remove(lib.s.jobs)
  expect(vi.mocked(shell.trashItem).mock.calls.flat()).toEqual(
    ['.mp3', '.yrc', '.lrc'].map((ext) => base + ext)
  )
})

it('retains embedded translation and readings when converting the primary timeline to LRC', async () => {
  const normal = fetch
  const raw = '<tt><body><p begin="00:00:01.000" end="00:00:02.000">風' +
    '<span role="x-translation">Wind</span><span role="x-roman">kaze</span></p></body></tt>'
  vi.stubGlobal('fetch', async (url: string | URL, init: RequestInit) =>
    String(url).includes('song/lyric') ? Response.json({ lrc: { lyric: raw } }) : normal(url, init))
  lib.s.prefs.verbatimTimeline = false
  d.add('x')
  await done()
  expect(readFileSync(join(dir, file + '.lrc'), 'utf8')).toContain('風')
  expect(readFileSync(join(dir, file + '.trans.lrc'), 'utf8')).toContain('Wind')
  expect(readFileSync(join(dir, file + '.roma.lrc'), 'utf8')).toContain('kaze')
})

it('does not overwrite a user-provided translation during an audio download', async () => {
  mode = 'multi'
  const translation = join(dir, file + '.trans.lrc')
  writeFileSync(translation, '[00:01]Breeze')
  d.add('x')
  await done()
  expect(readFileSync(translation, 'utf8')).toBe('[00:01]Breeze')
  expect(existsSync(join(dir, file + '.roma.yrc'))).toBe(true)
})
it('exports only line-timed lyrics when word timing is off, for both jobs and audio companions', async () => {
  mode = 'yrc'
  lib.s.prefs.verbatimTimeline = false
  lib.s.prefs.lyricLrcCopy = true
  lib.s.prefs.downloadPattern = '{title} - {artist}'
  d.add('x')
  await done()
  d.add('x', 'lyrics')
  await done()
  const stem = title + ' - 测试'
  for (const name of [stem + '.lrc', stem + ' (1).lrc'])
    expect(readFileSync(join(dir, name), 'utf8')).toBe('[00:01.000]风')
  expect(readdirSync(dir).some((name) => name.endsWith('.yrc'))).toBe(false)
})

it('can also save the line timestamps for both sidecar and standalone lyric downloads', async () => {
  mode = 'yrc'
  lib.s.prefs.lyricLrcCopy = true
  d.add('x')
  await done()
  d.add('x', 'lyrics')
  await done()
  for (const name of [file + '.lrc', file + ' (1).lrc'])
    expect(readFileSync(join(dir, name), 'utf8')).toBe('[00:01.000]风')
  expect(existsSync(join(dir, file + '.yrc'))).toBe(true)
})
it('retries only interrupted or failed jobs and keeps active jobs when clearing history', async () => {
  mode = 'short'
  d.add('x')
  await done()
  d.add('x', 'lyrics')
  await done()
  expect(lib.s.jobs.map((j) => j.state)).toEqual(['已完成', '失败'])
  mode = 'delay'
  d.retryFailed()
  await vi.waitFor(() => expect(requests).toBe(2))
  expect(lib.s.jobs.map((j) => j.state)).toEqual(['下载中', '已完成'])
  d.clearFinished()
  expect(lib.s.jobs.map((j) => j.state)).toEqual(['下载中'])
  expect(readFileSync(join(dir, file + '.lrc'), 'utf8')).toBe('[00:01]风')
  d.stop('x')
  await done()
  mode = 'ok'
  d.retryFailed()
  await done()
  expect(lib.s.jobs.map((j) => j.state)).toEqual(['已完成'])
})
it('selects a separate MV quality and stores an MP4 without sidecar lyrics', async () => {
  lib.data.x.video = true
  lib.s.prefs.mvDownloadQuality = 480
  const urls: string[] = []
  vi.stubGlobal('fetch', async (url: string | URL) => {
    urls.push(String(url))
    if (String(url).endsWith('/weapi/song/enhance/play/mv/url'))
      return Response.json({ code: 200, data: { canDownload: true, url: 'https://a.vod.126.net/480' } })
    if (String(url).includes('mv/detail'))
      return Response.json({
        data: {
          brs: {
            240: 'https://a.vod.126.net/240',
            480: 'https://a.vod.126.net/480',
            720: 'https://a.vod.126.net/720'
          }
        }
      })
    return new Response(bytes, { headers: { 'content-type': 'video/mp4' } })
  })
  d.add('x')
  await done()
  expect(urls).toHaveLength(2)
  expect(urls[1]).toBe('https://a.vod.126.net/480')
  expect(lib.s.jobs[0].kind).toBe('video')
  expect(readdirSync(dir)).toEqual([file + '.mp4'])
})
it('separates media folders across restarts without publishing paths in renderer state', async () => {
  const mv = join(dir, '独立视频')
  lib.setDownloadFolders(dir, mv)
  lib.data.x.video = true
  vi.stubGlobal('fetch', async (url: string) =>
    String(url).endsWith('/weapi/song/enhance/play/mv/url')
      ? Response.json({ code: 200, data: {} })
      : String(url).includes('mv/detail')
        ? Response.json({ data: { canDownload: true, brs: { 480: 'https://a.vod.126.net/480' } } })
        : new Response(bytes, { headers: { 'content-type': 'video/mp4' } })
  )
  d.add('x', 'lyrics')
  expect(lib.s.jobs).toHaveLength(0)
  d.add('x')
  await done()
  expect(readdirSync(mv)).toEqual([file + '.mp4'])
  lib.save()
  const other = new Library(dir)
  expect(other.videoFolder).toBe(mv)
  expect(other.s.videoDestination).toBe('独立视频')
  expect(JSON.stringify(other.s)).not.toContain(JSON.stringify(mv).slice(1, -1))
  const queue = new Downloads(other, () => {})
  expect(await queue.completed('x')).toBe(join(mv, file + '.mp4'))
  queue.batch('remove')
  expect(await queue.completed('x')).toBeUndefined()
  expect(readdirSync(mv)).toHaveLength(1)
  other.setDownloadFolders(dir, '')
  other.save()
  expect(new Library(dir).videoFolder).toBe('')
})
it('cancels running and queued selections without touching other records or starting stale work', async () => {
  lib.s.prefs.concurrency = 1
  mode = 'delay'
  d.add('x')
  d.add('x', 'lyrics')
  await vi.waitFor(() => expect(requests).toBe(1))
  const selected = lib.s.jobs.slice()
  d.batch('remove', selected)
  expect(lib.s.jobs).toHaveLength(2)
  d.batch('cancel', selected)
  await done()
  expect(lib.s.jobs.map((j) => j.state)).toEqual(['中断', '中断'])
  expect(requests).toBe(1)
  mode = 'ok'
  d.batch('retry', [selected[1]])
  await done()
  d.batch('remove', selected)
  expect(lib.s.jobs.map((j) => j.state)).toEqual(['已完成'])
  expect(readdirSync(dir)).toHaveLength(2)
})
it('recycles only confirmed unchanged local files and protects the current song', async () => {
  const files = ['a', 'b', 'c'].map((id) => join(dir, id + '.wav'))
  files.forEach((file, i) => {
    writeFileSync(file, 'sample')
    const id = String(i)
    lib.add([{ ...lib.data.x, id, path: file, remote: undefined, source: undefined }])
    lib.s.lists[0].ids.push(id)
  })
  lib.s.queue = entries(['0'])
  lib.s.current = lib.s.queue[0].key
  const ids = ['0', '1', '2', 'x']
  connectDecisions(({ token }) => answerDecision(token, 'cancel'))
  await recycle(lib, ids)
  expect(shell.trashItem).not.toHaveBeenCalled()
  connectDecisions(({ token }) => {
    writeFileSync(files[2], 'changed')
    answerDecision(token, 'confirm')
  })
  await recycle(lib, ids)
  expect(shell.trashItem).toHaveBeenCalledTimes(1)
  expect(shell.trashItem).toHaveBeenCalledWith(files[1])
  expect(lib.s.lists[0].ids).toEqual(['0', '2'])
  expect(files.every((f) => existsSync(f))).toBe(true)
})
function transferFixture(reply: (range: string | null) => Response) {
  lib.s.prefs.downloadLyrics = false
  lib.s.prefs.javaResolvers = false
  lib.s.prefs.downloadSwitch = false
  const ranges: (string | null)[] = []
  vi.stubGlobal('fetch', async (input: URL | string, init: RequestInit) => {
    const u = new URL(input)
    if (u.pathname.endsWith('player/url/v1'))
      return Response.json({
        data: [{ id: 13, code: 200, type: 'mp3', url: 'https://cdn.music.126.net/demo.mp3' }]
      })
    if (u.hostname !== 'cdn.music.126.net') throw Error('Unexpected source')
    const range = new Headers(init.headers).get('range')
    ranges.push(range)
    return reply(range)
  })
  return ranges
}

function sliceResponse(from: number, end: number, tag = '"full"', size = bytes.length) {
  return new Response(bytes.subarray(from, end), {
    status: 206,
    headers: {
      'content-type': 'audio/mpeg',
      'content-range': 'bytes ' + from + '-' + (end - 1) + '/' + size,
      'content-length': String(end - from),
      etag: tag
    }
  })
}

it.each([4, bytes.length])('verifies every byte of a CDN with a %i byte cap', async (cap) => {
  const ranges = transferFixture((range) => {
    const offset = Number(range?.match(/\d+/)?.[0] || 0)
    return sliceResponse(offset, Math.min(bytes.length, offset + cap))
  })
  d.add('x')
  await done()
  expect(ranges).toHaveLength(Math.ceil(bytes.length / cap))
  expect(lib.s.jobs[0]).toMatchObject({ state: '已完成', bytes: bytes.length, total: bytes.length })
  expect(readFileSync(lib.published.x)).toEqual(bytes)
})

it.each(['changed', 'gap', 'size', 'weak', 'ignored'])(
  'rejects a %s continuation without publishing',
  async (variant) => {
    transferFixture((range) => {
      if (!range) return sliceResponse(0, 5, variant === 'weak' ? 'W/"part"' : '"full"')
      if (variant === 'ignored') return new Response(bytes, { headers: { 'content-type': 'audio/mpeg' } })
      if (variant === 'gap') return sliceResponse(6, bytes.length)
      if (variant === 'size') return sliceResponse(5, bytes.length, '"full"', bytes.length + 2)
      return sliceResponse(5, bytes.length, '"changed"')
    })
    d.add('x')
    await done()
    expect(lib.s.jobs[0].state).toBe('失败')
    expect(lib.published.x).toBeUndefined()
    expect(readdirSync(dir).some((p) => /\.(?:mp3|part)$/.test(p))).toBe(false)
  }
)

it.each(['resume', 'immediate', 'expired', 'changed'])(
  'recovers a broken socket with a %s checkpoint',
  async (variant) => {
    lib.s.prefs.connectionRetries = 1
    let first = true
    const ranges = transferFixture((range) => {
      if (first) {
        first = false
        return new Response(
          new ReadableStream({
            start(c) {
              c.enqueue(bytes.subarray(0, 6))
            },
            // 前六字节被消费后才调用 pull。在 start() 中报错可能导致下载器收到前就丢失这些字节。
            pull(c) {
              const reset = () => c.error(Object.assign(Error('connection reset'), { code: 'ECONNRESET' }))
              if (variant === 'immediate') reset()
              else setTimeout(reset, 55)
            }
          }),
          {
            headers: {
              etag: '"full"',
              'content-type': 'audio/mpeg',
              'content-length': String(bytes.length)
            }
          }
        )
      }
      if (range) {
        if (variant === 'expired') return new Response(null, { status: 416 })
        return sliceResponse(6, bytes.length, variant === 'changed' ? '"other"' : '"full"')
      }
      return new Response(bytes, { headers: { 'content-type': 'audio/mpeg' } })
    })
    d.add('x')
    await done()
    expect(ranges).toEqual(
      ['resume', 'immediate'].includes(variant) ? [null, 'bytes=6-'] : [null, 'bytes=6-', null]
    )
    expect(readFileSync(lib.published.x)).toEqual(bytes)
    expect(readdirSync(lib.resumeDir)).toEqual([])
  }
)

it.each([
  ['RIFF0000WAVE', 'wav'],
  ['OggS', 'ogg'],
  ['OggS' + '0'.repeat(24) + 'OpusHead', 'opus'],
  ['FORM0000AIFF', 'aiff'],
  ['0000ftyp', 'm4a']
])('saves the detected %s container despite an incorrect MIME type', async (magic, format) => {
  const data = Buffer.from(magic + '-recording')
  transferFixture(() => new Response(data, { headers: { 'content-type': 'audio/mpeg' } }))
  d.add('x')
  await done()
  expect(lib.s.jobs[0]).toMatchObject({ state: '已完成', format })
  expect(readFileSync(lib.published.x)).toEqual(data)
})

it.each([false, true])(
  'requests the original first when an alternative is loaded (automatic matching %s)',
  async (automatic) => {
    lib.s.prefs.javaResolvers = false
    lib.s.prefs.downloadSwitch = automatic
    lib.s.prefs.downloadLyrics = false
    const track = lib.data.x
    track.album = '原始专辑'
    const replacement = {
      ...track,
      id: 'KW_13',
      source: 'KW',
      album: automatic ? '换源专辑' : track.album,
      remote: { id: '13', download: 1 }
    }
    const idle = downloadIdle()
    const manager = new Downloads(
      lib,
      idle.refresh,
      () => ({ duration: 4, replacement, manual: true })
    )
    manager.add('x')
    await idle.wait(manager, () => lib.s.jobs[0]?.phase ?? lib.s.jobs[0]?.state ?? '未入队')
    expect(lib.s.jobs[0]).toMatchObject({ state: '已完成', actualSource: 'NC' })
    expect(tagWorker).toHaveBeenCalledWith(
      expect.objectContaining({ download: true, patch: { title, artist: '测试', album: '原始专辑' } }),
      expect.any(AbortSignal)
    )
  }
)
it.each(['manual', 'match', 'mismatch'])(
  're-resolves a %s choice without downloading a playback URL',
  async (mode) => {
    const track = lib.data.x
    track.duration = 0
    track.remote!.canDownload = 0
    lib.s.prefs.downloadLyrics = false
    lib.s.prefs.javaResolvers = false
    lib.s.prefs.downloadSwitch = false
    const replacement = {
      ...track,
      id: 'KW_13',
      album: '换源专辑',
      source: 'KW',
      duration: mode === 'mismatch' ? 58 : 4,
      remote: { id: '13', payPlay: '0000', payDown: '1100', download: 1 }
    }
    const rates: string[] = []
    const idle = downloadIdle()
    const manager = new Downloads(
      lib,
      idle.refresh,
      () => ({ duration: 4, replacement, manual: mode === 'manual' })
    )
    vi.stubGlobal('fetch', async (input: URL | string) => {
      const u = new URL(input)
      if (u.hostname === 'mobi.kuwo.cn') {
        rates.push(u.searchParams.get('br') || '')
        return Response.json({ data: { url: 'https://file.kuwo.cn/fresh.mp3', duration: 4 } })
      }
      if (u.hostname === 'file.kuwo.cn')
        return new Response(bytes, { headers: { 'content-type': 'audio/mpeg' } })
      return new Response(null, { status: 503 })
    })
    lib.s.prefs.downloadQuality = 999000
    manager.add('x', 'music', mode !== 'manual')
    await idle.wait(manager, () => lib.s.jobs[0]?.phase ?? lib.s.jobs[0]?.state ?? '未入队')
    if (mode === 'manual') {
      // 只选过播放源不能视为同意此次下载切换来源。
      expect(lib.s.jobs[0]).toMatchObject({ state: '失败', actualSource: 'NC' })
      expect(rates).toEqual([])
      return
    }
    if (mode === 'mismatch') {
      expect(lib.s.jobs[0]).toMatchObject({ state: '失败', reason: '未找到可下载的同版录音' })
      expect(rates).toEqual([])
      return
    }
    expect(rates).toEqual(['2000kflac'])
    expect(tagWorker).toHaveBeenCalledWith(
      expect.objectContaining({ download: true, patch: { title, artist: '测试', album: '换源专辑' } }),
      expect.any(AbortSignal)
    )
    expect(lib.s.jobs[0]).toMatchObject({ state: '已完成', actualSource: 'KW', trackId: 'x' })
    expect(readFileSync(lib.published.x)).toEqual(bytes)
    expect(track.source).toBe('NC')
    expect(track.duration).toBe(0)
  }
)

it.each(['enabled', 'disabled', 'other release', 'trial', 'denied alternate'] as const)(
  'treats a KuGou purchase-only download as unavailable for this release (%s)',
  async (variant) => {
    Object.assign(lib.s.prefs, {
      downloadSwitch: variant !== 'disabled',
      downloadQuality: 320000,
      downloadLyrics: false,
      javaResolvers: false
    })
    const hash = 'a'.repeat(32)
    Object.assign(lib.data.x, {
      title: '大个女',
      artist: '陈奕迅',
      album: 'U 87',
      duration: 236,
      source: 'KG',
      format: 'KG',
      remote: { id: '42', hash, kgMixId: '42', releaseId: '7' }
    })
    const calls: string[] = []
    const tiers: string[] = []
    const ids: string[] = []
    vi.stubGlobal('fetch', async (input: URL | string) => {
      const u = new URL(input)
      calls.push(u.hostname)
      if (u.hostname === 'gateway.kugou.com' && u.pathname === '/v5/url') {
        tiers.push(u.searchParams.get('behavior') + '/' + u.searchParams.get('quality'))
        return Response.json({
          status: 2,
          priv_status: 0,
          fail_process: ['buy'],
          ...(variant === 'trial' ? { freeTrialInfo: { end: 30 } } : {})
        })
      }
      if (u.hostname === 'search.kuwo.cn') {
        const song = { SONGNAME: '大个女', ARTIST: '陈奕迅', ALBUM: 'U-87', DURATION: '236' }
        return Response.json({
          abslist: [
            { ...song, MUSICRID: 'MUSIC_43', ALBUM: '其他专辑' },
            { ...song, MUSICRID: 'MUSIC_44', SONGNAME: '大个女 (Live)' },
            { ...song, MUSICRID: 'MUSIC_45', DURATION: '238' },
            ...(variant === 'other release' ? [] : [{ ...song, MUSICRID: 'MUSIC_46' }])
          ]
        })
      }
      if (u.hostname === 'mobi.kuwo.cn') {
        ids.push(u.searchParams.get('rid')!)
        if (variant === 'denied alternate') return new Response(null, { status: 403 })
        return Response.json({ data: { url: 'https://file.kuwo.cn/46.mp3', duration: 236 } })
      }
      if (u.hostname === 'file.kuwo.cn')
        return new Response(bytes, { headers: { 'content-type': 'audio/mpeg' } })
      return new Response(null, { status: 503 })
    })
    d.add('x')
    await done()
    expect(tiers).toEqual(['download/320'])
    expect(calls).not.toContain('m.kugou.com')
    expect(lib.data.x.source).toBe('KG')
    if (variant === 'enabled' || variant === 'trial') {
      expect(lib.s.jobs[0]).toMatchObject({ state: '已完成', actualSource: 'KW', trackId: 'x' })
      expect(readFileSync(lib.published.x)).toEqual(bytes)
    } else {
      expect(lib.s.jobs[0].state).toBe('失败')
      expect(readdirSync(dir)).toEqual([])
    }
    if (variant === 'disabled') expect(calls).toEqual(['gateway.kugou.com'])
    else expect(calls).toContain('search.kuwo.cn')
    expect(ids).toEqual(variant === 'disabled' || variant === 'other release' ? [] : ['46'])
  }
)

it.each(['available', 'blocked', 'trial', 'short', 'different', 'denied'])(
  'checks the separate standard KuGou rendition when high quality is unavailable (%s)',
  async (variant) => {
    lib.s.prefs.javaResolvers = false
    lib.s.prefs.downloadLyrics = false
    lib.s.prefs.downloadQuality = 320000
    const hash = '1'.repeat(32)
    lib.data.x = { ...lib.data.x, source: 'KG', remote: { hash, id: 1 } }
    const calls: string[] = []
    vi.stubGlobal('fetch', async (raw: string | URL) => {
      const url = new URL(raw)
      if (url.hostname === 'cdn.kugou.com') {
        calls.push('file')
        return new Response(bytes, { headers: { 'content-type': 'audio/mpeg' } })
      }
      const quality = url.searchParams.get('quality')
      calls.push(quality || 'other')
      if (quality === '320')
        return Response.json({
          status: 2,
          priv_status: 0,
          fail_process: ['pkg', 'buy'],
          ...(variant === 'denied' ? { can_download: false } : {})
        })
      return Response.json({
        status: 1,
        priv_status: variant === 'blocked' ? 0 : 1,
        hash: variant === 'different' ? '2'.repeat(32) : hash,
        timeLength: variant === 'short' ? 0.5 : 4,
        is_trial: variant === 'trial' ? 1 : 0,
        url: ['https://cdn.kugou.com/full.mp3']
      })
    })
    d.add('x')
    await done()
    const ok = variant === 'available'
    expect(calls).toEqual(variant === 'denied' ? ['320'] : ok ? ['320', '128', 'file'] : ['320', '128'])
    expect(lib.s.jobs[0].state).toBe(ok ? '已完成' : '失败')
  }
)

it.each([10, 1])(
  'verifies %i seconds of NetEase audio before publishing a ten-second recording',
  async (duration) => {
    lib.s.prefs.downloadLyrics = false
    lib.s.prefs.javaResolvers = true
    lib.data.x.duration = 10
    lib.data.x.remote!.fee = 1
    const wav = Buffer.alloc(44 + duration * 8000)
    wav.write('RIFF')
    wav.writeUInt32LE(wav.length - 8, 4)
    wav.write('WAVEfmt ', 8)
    wav.writeUInt32LE(16, 16)
    wav.writeUInt16LE(1, 20)
    wav.writeUInt16LE(1, 22)
    wav.writeUInt32LE(8000, 24)
    wav.writeUInt32LE(8000, 28)
    wav.writeUInt16LE(1, 32)
    wav.writeUInt16LE(8, 34)
    wav.write('data', 36)
    wav.writeUInt32LE(wav.length - 44, 40)
    vi.stubGlobal('fetch', async (input: URL | string) => {
      const url = new URL(input)
      if (url.pathname === '/Song_V1')
        return Response.json({
          status: 200,
          data: { id: 13, duration: 10000, canDownload: 1, url: 'https://a.music.126.net/audio.wav' }
        })
      if (url.hostname !== 'a.music.126.net') throw Error('unexpected')
      return new Response(wav, {
        headers: { 'content-type': 'audio/wav', 'content-length': String(wav.length) }
      })
    })
    d.add('x')
    await done()
    if (duration === 10) {
      expect(lib.s.jobs[0].state).toBe('已完成')
      expect(readFileSync(lib.published.x).equals(wav)).toBe(true)
    } else {
      expect(lib.s.jobs[0].state).toBe('失败')
      expect(lib.published.x).toBeUndefined()
      expect(readdirSync(dir).some((name) => /\.(wav|part)$/.test(name))).toBe(false)
    }
  }
)

it('retries an empty NetEase high tier using a fresh standard request', async () => {
  let count = 0
  lib.s.prefs.javaResolvers = false
  lib.s.prefs.downloadLyrics = false
  vi.stubGlobal('fetch', async (input: URL | string) => {
    const u = new URL(input)
    if (u.pathname.endsWith('player/url/v1'))
      return Response.json({
        data: [
          {
            id: 13,
            code: 200,
            freeTrialInfo: 'false',
            type: 'mp3',
            url: ++count === 1 ? null : 'https://cdn.music.126.net/full.mp3'
          }
        ]
      })
    if (u.hostname === 'cdn.music.126.net')
      return new Response(bytes, { headers: { 'content-type': 'audio/mpeg' } })
    throw Error('Unexpected provider')
  })
  d.add('x')
  await done()
  expect(count).toBe(2)
  expect(readFileSync(lib.published.x)).toEqual(bytes)
})

it('retries text tags on a clean copy when the cover cannot be written', async () => {
  lib.s.prefs.downloadLyrics = false
  const original = fetch
  lib.data.x.remote!.albumThumbUrl = 'https://p1.music.126.net/cover.webp'
  // 单像素静态图的 WebP VP8X 头，图片由上方解码器提供。
  const webp = Buffer.from('524946461600000057454250565038580a00000000000000000000000000', 'hex')
  vi.stubGlobal('fetch', async (url: string | URL, init: RequestInit) => {
    if (String(url).includes('cover.webp')) return new Response(webp)
    return original(url, init)
  })
  const seen: Buffer[] = []
  tagWorker.mockImplementation(async (data) => {
    const { files } = data as { files: string[] }
    seen.push(readFileSync(files[0]))
    if (seen.length === 1) {
      writeFileSync(files[0], 'rejected image')
      throw Error('save failed')
    }
    return files
  })
  d.add('x')
  await done()
  expect(seen).toEqual([bytes, bytes])
  expect(tagWorker.mock.calls[0][0]).toMatchObject({
    patch: { cover: expect.stringContaining('data:image/png') }
  })
  expect(tagWorker.mock.calls[1][0]).toMatchObject({ patch: { title, artist: '测试' } })
  expect(tagWorker.mock.calls[1][0]).not.toHaveProperty('patch.cover')
  expect(lib.s.jobs[0].tagWarning).toBeUndefined()
  expect(readFileSync(lib.published.x)).toEqual(bytes)
})

it('retries transient tag locks on a clean copy without reusing partially written bytes', async () => {
  lib.s.prefs.downloadLyrics = false
  const seen: Buffer[] = []
  tagWorker.mockImplementation(async (data) => {
    const { files } = data as { files: string[] }
    seen.push(readFileSync(files[0]))
    if (seen.length === 1) {
      writeFileSync(files[0], 'partial')
      throw Object.assign(Error('temporarily busy'), { code: 'EBUSY' })
    }
    return files
  })
  d.add('x')
  await done()
  expect(seen).toEqual([bytes, bytes])
  expect(lib.s.jobs[0].tagWarning).toBeUndefined()
  expect(readFileSync(lib.published.x)).toEqual(bytes)
  expect(readdirSync(dir).some((n) => n.includes('.part'))).toBe(false)
})
it('waits for a replaced tag worker and keeps the verified result on the first successful load', async () => {
  lib.s.prefs.downloadLyrics = false
  tagWorker
    .mockRejectedValueOnce(Object.assign(Error('entry'), { code: 'MODULE_NOT_FOUND' }))
    .mockRejectedValueOnce(Object.assign(Error('chunk'), { code: 'ERR_MODULE_NOT_FOUND' }))
    .mockImplementationOnce(async (data) => {
      const { files } = data as { files: string[] }
      expect(readFileSync(files[0])).toEqual(bytes)
      writeFileSync(files[0], 'verified')
      return files
    })
  d.add('x')
  await done()
  expect(tagWorker).toHaveBeenCalledTimes(3)
  expect(lib.s.jobs[0].tagWarning).toBeUndefined()
  expect(readFileSync(lib.published.x, 'utf8')).toBe('verified')
})
it.runIf(process.platform === 'win32')(
  'survives a brief Windows indexer lock spanning tag publication and cleanup',
  async () => {
    // 持有不含 FILE_SHARE_DELETE 的真实 Windows 文件句柄，不把额外 PowerShell 进程启动耗时计入下载期限。
    const { default: koffi } = await import('koffi')
    const kernel = koffi.load('kernel32.dll')
    const open = kernel.func(
      'intptr_t __stdcall CreateFileW(str16, uint32, uint32, void *, uint32, uint32, intptr_t)'
    )
    const close = kernel.func('int __stdcall CloseHandle(intptr_t)')
    lib.s.prefs.downloadLyrics = false
    let released: Promise<number> | undefined
    tagWorker.mockImplementation(async (data) => {
      const { files } = data as { files: string[] }
      writeFileSync(files[0], 'verified')
      if (!released) {
        // 使用 GENERIC_READ、FILE_SHARE_READ | FILE_SHARE_WRITE 和 OPEN_EXISTING。
        const handle = open(files[0], 0x80000000, 3, null, 3, 0, 0)
        if (BigInt(handle) === -1n) throw Error('Unable to lock staged audio')
        released = new Promise((resolve) => setTimeout(() => resolve(close(handle)), 380))
      }
      return files
    })
    d.add('x')
    await done()
    expect(await released).toBe(1)
    expect(tagWorker).toHaveBeenCalledTimes(1)
    expect(lib.s.jobs[0].tagWarning).toBeUndefined()
    expect(readFileSync(lib.published.x, 'utf8')).toBe('verified')
    expect(readdirSync(dir).some((n) => n.includes('.part'))).toBe(false)
  }
)
it('discards a partially tagged copy after worker failure and publishes the intact transfer', async () => {
  lib.s.prefs.downloadLyrics = false
  tagWorker.mockImplementationOnce(async (data) => {
    const { files } = data as { files: string[] }
    writeFileSync(files[0], 'incomplete tags')
    throw Error('save failed')
  })
  d.add('x')
  await done()
  expect(tagWorker).toHaveBeenCalledTimes(1)
  expect(lib.s.jobs[0]).toMatchObject({
    state: '已完成',
    tagWarning: true,
    bytes: bytes.length,
    total: bytes.length
  })
  expect(readFileSync(lib.published.x)).toEqual(bytes)
  expect(readdirSync(dir).some((n) => n.includes('.part') || n.endsWith('.bak'))).toBe(false)
})

it('stops a download waiting for a non-responsive cover server before publishing', async () => {
  const original = fetch
  let requested = false
  lib.data.x.remote!.albumThumbUrl = 'https://p1.music.126.net/cover.jpg'
  vi.stubGlobal('fetch', async (url: string | URL, init: RequestInit) => {
    if (String(url).includes('cover.jpg')) {
      requested = true
      return new Promise<Response>(() => {})
    }
    return original(url, init)
  })
  d.add('x')
  await vi.waitFor(() => expect(requested).toBe(true))
  d.stop('x')
  await done()
  expect(lib.s.jobs[0].state).toBe('中断')
  expect(tagWorker).not.toHaveBeenCalled()
  expect(readdirSync(dir).some((n) => n.includes('.part') || n.endsWith('.mp3'))).toBe(false)
})

it('never sends standalone lyrics or raw AAC to the audio tag worker', async () => {
  d.add('x', 'lyrics')
  await done()
  expect(lib.s.jobs[0].state).toBe('已完成')
  const aac = Buffer.from([255, 241, 0, 0, 0, 0, 0])
  transferFixture(() => new Response(aac, { headers: { 'content-type': 'audio/aac' } }))
  d.add('x')
  await done()
  expect(lib.s.jobs[0]).toMatchObject({ state: '已完成', format: 'aac' })
  expect(readFileSync(lib.published.x)).toEqual(aac)
  expect(tagWorker).not.toHaveBeenCalled()
})

it('releases a committed download even if the sidecar request ignores cancellation', async () => {
  const original = fetch
  let requested = false
  vi.stubGlobal('fetch', async (url: string | URL, init: RequestInit) => {
    if (String(url).includes('song/lyric')) {
      requested = true
      return new Promise<Response>(() => {})
    }
    return original(url, init)
  })
  d.add('x')
  await vi.waitFor(() => expect(requested).toBe(true))
  d.stop('x')
  await done()
  expect(lib.s.jobs[0].state).toBe('已完成')
  expect(readFileSync(lib.published.x)).toEqual(bytes)
})

it('never appends failed downloads and refuses partial responses', async () => {
  for (const value of ['short', 'range']) {
    mode = value
    d.add('x')
    await done()
    expect(lib.s.jobs[0].state).toBe('失败')
    expect(readdirSync(dir)).toEqual([])
  }
  mode = 'ok'
  d.retry('x')
  await done()
  expect(requests).toBe(3)
  expect(readFileSync(join(dir, file + '.mp3'))).toEqual(bytes)
  expect(readFileSync(join(dir, file + '.lrc'), 'utf8')).toBe('[00:01]风')
  expect(readdirSync(dir)).toHaveLength(2)
  lib.save()
  const restored = new Downloads(new Library(dir), () => {})
  expect(await restored.reveal('x')).toBe('')
  expect(shell.showItemInFolder).toHaveBeenCalledWith(join(dir, file + '.mp3'))
})
it('preserves existing music and lyrics and follows renamed audio', async () => {
  writeFileSync(join(dir, file + '.mp3'), 'original')
  writeFileSync(join(dir, file + ' (1).lrc'), 'keep')
  lib.s.prefs.duplicate = 'skip'
  d.add('x')
  await done()
  expect(lib.s.jobs[0].state).toBe('已跳过')
  lib.s.prefs.duplicate = 'ask'
  d.retry('x')
  await done()
  expect(lib.s.jobs[0].fileName).toBe(file + ' (1).mp3')
  expect(readFileSync(join(dir, file + '.mp3'), 'utf8')).toBe('original')
  expect(readFileSync(join(dir, file + ' (1).lrc'), 'utf8')).toBe('keep')
  mode = 'timed'
  d.add('x', 'lyrics')
  await done()
  expect(lib.s.jobs.map((x) => x.kind)).toEqual(['lyrics', 'music'])
  expect(readFileSync(join(dir, file + '.lrc'), 'utf8')).toContain('<0,50>')
})
it('aborts active and waiting transfers and restarts only when asked', async () => {
  mode = 'delay'
  lib.s.prefs.concurrency = 1
  d.add('x')
  d.add('x', 'lyrics')
  await vi.waitFor(() => expect(requests).toBe(1))
  lib.save()
  expect(new Library(dir).s.jobs.map((j) => j.state)).toEqual(['中断', '中断'])
  d.stop('lyric-x')
  d.stop('x')
  await done()
  expect(lib.s.jobs.map((j) => j.state)).toEqual(['中断', '中断'])
  expect(readdirSync(dir).filter((f) => f.endsWith('.part'))).toEqual([])
  mode = 'ok'
  d.retry('lyric-x')
  await done()
  expect(requests).toBe(1)
  expect(lib.s.jobs[0].state).toBe('已完成')
})
it('keeps the previous library when the destination cannot be written', async () => {
  lib.save()
  const f = join(dir, 'library.json')
  const before = readFileSync(f)
  const { mkdirSync } = await import('node:fs')
  mkdirSync(f + '.new')
  expect(() => lib.save()).toThrow()
  expect(readFileSync(f)).toEqual(before)
  lib.folder = f
  lib.s.prefs.downloadSwitch = true
  d.add('x')
  await done()
  expect(requests).toBe(0)
  expect(lib.s.jobs[0].state).toBe('失败')
  expect(existsSync(f)).toBe(true)
})
it('reports missing local files and removes the warning after repair', async () => {
  const path = join(dir, 'test.wav')
  const t = { ...lib.data.x, path }
  expect(await audit([t])).toEqual([path])
  expect(t.missing).toBe(true)
  writeFileSync(path, bytes)
  expect(await audit([t])).toEqual([])
  expect(t.missing).toBe(false)
})
it('stops when every queue entry failed and keeps single-track boundaries', () => {
  for (const mode of [100, 101, 102, 103, 104]) {
    const q = entries(['1', '1', '3', '4'])
    const order = new Order(() => 0.1),
      failures = new Failures()
    const seen: string[] = []
    let key: string | undefined = q[0].key
    while (key && seen.length < 9) {
      seen.push(key)
      key = failures.next(q, key, mode, order)
    }
    expect(seen).toHaveLength(mode <= 101 ? 1 : 4)
    expect(new Set(seen).size).toBe(seen.length)
    expect(key).toBeUndefined()
  }
})
it('restores negative coordinates and brings disconnected screens back into reach', () => {
  const a = { x: 0, y: 0, width: 1366, height: 724 },
    b = { x: -1920, y: 0, width: 1920, height: 1080 }
  const pos = { x: -1300, y: 220, width: 580, height: 88 }
  expect(fitWindow(pos, a, [a, b], 320, 88, true)).toEqual(pos)
  expect(fitWindow(pos, a, [a], 320, 88, true)).toEqual({ ...pos, x: 0 })
  expect(fitWindow({ ...pos, y: 902, height: 480 }, a, [a], 320, 88, true)).toEqual({
    ...pos,
    x: 0,
    y: 636
  })
})
it.each(['empty', 'partial', 'drop', 'length', 'stall'])(
  'restarts from byte zero on a %s failure and rejects a broken first candidate',
  async (failure) => {
    lib.s.prefs.downloadSwitch = true
    lib.s.prefs.downloadLyrics = false
    lib.s.prefs.javaResolvers = false
    lib.s.prefs.mediaTimeout = failure === 'stall' ? 0.25 : 3
    const started: string[] = []
    const complete = new Uint8Array(Buffer.from('ID3-complete-second-recording'))
    vi.stubGlobal('fetch', async (input: string | URL) => {
      const u = new URL(input)
      if (u.pathname.endsWith('player/url/v1'))
        return Response.json({
          data: [
            {
              id: 13,
              code: 200,
              type: 'mp3',
              freeTrialInfo: null,
              url: failure === 'empty' ? null : 'https://cdn.music.126.net/test.mp3'
            }
          ]
        })
      if (u.hostname === 'cdn.music.126.net') {
        const headers = { 'content-type': 'audio/mpeg', 'content-length': '99999' }
        if (failure === 'partial') return new Response(bytes, { headers, status: 206 })
        if (failure === 'length') return new Response(bytes, { headers })
        return new Response(
          new ReadableStream({
            start(c) {
              c.enqueue(bytes)
              if (failure === 'drop') setTimeout(() => c.error(Error('terminated')), 15)
            }
          }),
          { headers }
        )
      }
      if (u.hostname === 'search.kuwo.cn')
        return Response.json({
          abslist: ['12', '13'].map((id) => ({
            MUSICRID: 'MUSIC_' + id,
            SONGNAME: title,
            ARTIST: '测试',
            DURATION: '4',
            payInfo: { play: '0000', download: '0000' },
            isdownload: '1'
          }))
        })
      if (u.hostname === 'mobi.kuwo.cn')
        return Response.json({
          code: 200,
          data: {
            duration: 4,
            bitrate: 128,
            url: 'https://file.kuwo.cn/' + u.searchParams.get('rid') + '.mp3'
          }
        })
      if (u.hostname === 'file.kuwo.cn') {
        started.push(u.pathname)
        if (u.pathname === '/12.mp3')
          return new Response(bytes, {
            headers: { 'content-type': 'audio/mpeg', 'content-length': '4096' }
          })
        return new Response(complete, {
          headers: { 'content-type': 'audio/mpeg', 'content-length': String(complete.length) }
        })
      }
      return new Response(null, { status: 503 })
    })
    d.add('x')
    await done()
    expect(started).toEqual(['/12.mp3', '/13.mp3'])
    expect(lib.s.jobs[0]).toMatchObject({
      state: '已完成',
      actualSource: 'KW',
      trackId: 'x',
      bytes: complete.length,
      total: complete.length
    })
    expect(lib.data.x.source).toBe('NC')
    expect(readFileSync(join(dir, file + '.mp3'))).toEqual(Buffer.from(complete))
    expect(readdirSync(dir).some((f) => f.endsWith('.part'))).toBe(false)
  }
)
it('does not fall through to another recording on cancellation', async () => {
  lib.s.prefs.downloadSwitch = true
  lib.s.prefs.downloadLyrics = false
  mode = 'stalled'
  d.add('x')
  await vi.waitFor(() => expect(requests).toBe(1))
  d.stop('x')
  await done()
  expect(lib.s.jobs[0].state).toBe('中断')
  expect(requests).toBe(1)
  expect(readdirSync(dir)).toEqual([])
})

it('publishes an opted-in exact match without replacing the original track', async () => {
  lib.s.prefs.downloadSwitch = true
  lib.s.prefs.downloadLyrics = false
  const sent: string[] = []
  vi.stubGlobal('fetch', async (raw: string | URL) => {
    const u = new URL(raw)
    sent.push(u.hostname)
    if (u.hostname === 'songsearch.kugou.com')
      return Response.json({
        data: {
          lists: [{ ID: 44, FileHash: 'a'.repeat(32), SongName: title, SingerName: '测试', Duration: 4 }]
        }
      })
    if (
      u.hostname === 'gateway.kugou.com' &&
      u.pathname === '/v5/url' &&
      u.searchParams.get('behavior') === 'download' &&
      u.searchParams.get('hash') === 'a'.repeat(32)
    )
      return Response.json({
        status: 1,
        priv_status: 1,
        hash: 'a'.repeat(32),
        url: 'https://cdn.kugou.com/demo.mp3',
        timeLength: 4,
        bitRate: 128
      })
    if (u.hostname === 'cdn.kugou.com')
      return new Response(bytes, { headers: { 'content-type': 'audio/mpeg' } })
    return new Response(null, { status: 503 })
  })
  d.add('x')
  await done()
  expect(lib.s.jobs[0]).toMatchObject({ state: '已完成', actualSource: 'KG', trackId: 'x' })
  expect(lib.data.x.source).toBe('NC')
  expect(readFileSync(join(dir, file + '.mp3'))).toEqual(bytes)
  expect(sent).toContain('gateway.kugou.com')
  expect(sent).not.toContain('m.kugou.com')
  expect(sent).toContain('cdn.kugou.com')
})
it.each(['denied', 'html', 'preview', 'login', 'limited', 'protected', 'missing album', 'no match', 'off'])(
  'matches only an independent full download when the original returns %s',
  async (mode) => {
    Object.assign(lib.s.prefs, {
      downloadSwitch: mode !== 'off',
      javaResolvers: false,
      downloadLyrics: false,
      downloadQuality: 128000
    })
    const original = lib.data.x
    original.album = mode === 'missing album' ? '' : '原专辑'
    if (mode === 'protected') original.remote!.isDrm = true
    const hits: string[] = []
    vi.stubGlobal('fetch', async (input: string | URL) => {
      const url = new URL(input)
      if (url.pathname.endsWith('/v3/song/detail'))
        return Response.json({ code: 200, privileges: [{ id: 13, st: 0, dl: 128000 }] })
      hits.push(url.hostname)
      if (url.pathname.includes('player/url')) {
        if (mode === 'login') return Response.json({ code: 301 })
        if (mode === 'limited') return new Response(null, { status: 429 })
        return Response.json({
          data: [
            {
              id: 13,
              code: 200,
              type: 'mp3',
              url: 'https://cdn.music.126.net/demo.mp3',
              freeTrialInfo: mode === 'denied' || mode === 'html' ? null : { end: 3 }
            }
          ]
        })
      }
      if (url.hostname === 'cdn.music.126.net')
        return new Response('  <html>login</html>', {
          status: mode === 'denied' ? 403 : 200,
          headers: { 'content-type': 'audio/mpeg' }
        })
      if (url.hostname === 'search.kuwo.cn')
        return Response.json({
          abslist: [
            {
              MUSICRID: 'MUSIC_14',
              SONGNAME: title,
              ARTIST: '测试',
              DURATION: '4',
              ALBUM: mode === 'no match' ? '不同专辑' : '原专辑'
            }
          ]
        })
      if (url.hostname === 'mobi.kuwo.cn')
        return Response.json({ data: { duration: 4, url: 'https://file.kuwo.cn/full.mp3' } })
      if (url.hostname === 'file.kuwo.cn')
        return new Response(bytes, { headers: { 'content-type': 'audio/mpeg' } })
      return new Response(null, { status: 503 })
    })
    d.add('x')
    await done()
    expect(hits.filter((h) => h === 'cdn.music.126.net')).toHaveLength(
      mode === 'denied' || mode === 'html' ? 1 : 0
    )
    expect(hits.includes('search.kuwo.cn')).toBe(mode !== 'off')
    if (mode === 'off' || mode === 'no match') {
      expect(hits).not.toContain('mobi.kuwo.cn')
      expect(lib.s.jobs[0].state).toBe('失败')
      expect(readdirSync(dir)).toEqual([])
    } else {
      expect(lib.s.jobs[0]).toMatchObject({ state: '已完成', actualSource: 'KW', trackId: 'x' })
      expect(readFileSync(lib.published.x)).toEqual(bytes)
      expect(lib.data.x.source).toBe('NC')
      expect(readdirSync(dir).filter((name) => name.endsWith('.part'))).toEqual([])
    }
  }
)

it.each(['matched', 'wrong episode', 'disabled'] as const)(
  'looks for the same episode after a protected MissEvan manifest (%s)',
  async (mode) => {
    Object.assign(lib.s.prefs, {
      downloadSwitch: mode !== 'disabled',
      javaResolvers: false,
      downloadLyrics: false,
      downloadQuality: 128000
    })
    Object.assign(lib.data.x, { source: 'ME', format: 'ME', album: '' })
    const hits: string[] = []
    vi.stubGlobal('fetch', async (input: string | URL) => {
      const u = new URL(input)
      hits.push(u.hostname + u.pathname)
      if (u.pathname === '/sound/getsound')
        return Response.json({
          info: { sound: { id: 13, download: 1, soundurl: 'https://static.missevan.com/audio.m3u8' } }
        })
      if (u.pathname === '/audio.m3u8')
        return new Response('#EXTM3U\n#EXT-X-KEY:METHOD=AES-128,URI="key"\n')
      if (u.pathname === '/revision/search/main')
        return Response.json({
          data: {
            track: {
              docs: [
                {
                  id: 17,
                  title,
                  nickname: '测试',
                  albumTitle: '节目集',
                  duration: mode === 'wrong episode' ? 8 : 4
                }
              ]
            }
          }
        })
      if (u.pathname === '/revision/play/v1/audio')
        return Response.json({
          ret: 200,
          data: { trackId: 17, duration: 4, src: 'https://a.xmcdn.com/full.mp3' }
        })
      if (u.hostname === 'a.xmcdn.com')
        return new Response(bytes, { headers: { 'content-type': 'audio/mpeg' } })
      return new Response(null, { status: 403 })
    })
    d.add('x')
    await done()
    expect(hits).toContain('static.missevan.com/audio.m3u8')
    expect(hits.some((h) => h.endsWith('/key') || h.includes('kuwo.cn'))).toBe(false)
    expect(hits.includes('www.ximalaya.com/revision/search/main')).toBe(mode !== 'disabled')
    if (mode === 'matched') {
      expect(lib.s.jobs[0]).toMatchObject({ state: '已完成', actualSource: 'XM', trackId: 'x' })
      expect(readFileSync(lib.published.x)).toEqual(bytes)
    } else {
      expect(hits).not.toContain('www.ximalaya.com/revision/play/v1/audio')
      expect(lib.s.jobs[0].reason).toContain('受保护')
      expect(readdirSync(dir)).toEqual([])
    }
  }
)
it.each(['same', 'different album', 'missing album'] as const)(
  'requires release evidence before replacing an unavailable Ximalaya recording with a song (%s)',
  async (mode) => {
    Object.assign(lib.s.prefs, {
      downloadSwitch: true,
      downloadQuality: 128000,
      javaResolvers: false,
      downloadLyrics: false
    })
    Object.assign(lib.data.x, {
      source: 'XM',
      format: 'XM',
      album: mode === 'missing album' ? '' : '原专辑',
      remote: { id: 13, isTrial: 1 }
    })
    const hits: string[] = []
    vi.stubGlobal('fetch', async (input: string | URL) => {
      const u = new URL(input)
      hits.push(u.hostname)
      if (u.hostname === 'search.kuwo.cn')
        return Response.json({
          abslist: [
            {
              MUSICRID: 'MUSIC_23',
              SONGNAME: title,
              ARTIST: '测试',
              ALBUM: mode === 'different album' ? '其他' : '原专辑',
              DURATION: '4'
            }
          ]
        })
      if (u.hostname === 'mobi.kuwo.cn')
        return Response.json({ data: { duration: 4, url: 'https://file.kuwo.cn/full.mp3' } })
      if (u.hostname === 'file.kuwo.cn')
        return new Response(bytes, { headers: { 'content-type': 'audio/mpeg' } })
      return new Response(null, { status: 403 })
    })
    d.add('x')
    await done()
    expect(hits).not.toContain('www.ximalaya.com')
    expect(hits).toContain('www.missevan.com')
    expect(hits.includes('search.kuwo.cn')).toBe(mode !== 'missing album')
    if (mode === 'same') {
      expect(lib.s.jobs[0]).toMatchObject({ state: '已完成', actualSource: 'KW', trackId: 'x' })
      expect(readFileSync(lib.published.x)).toEqual(bytes)
    } else {
      expect(hits).not.toContain('mobi.kuwo.cn')
      expect(lib.s.jobs[0].state).toBe('失败')
      expect(readdirSync(dir)).toEqual([])
    }
  }
)

it('does not try another source after a local space error with automatic matching enabled', async () => {
  Object.assign(lib.s.prefs, {
    downloadSwitch: true,
    downloadQuality: 128000,
    downloadLyrics: false,
    javaResolvers: false,
    downloadReserve: 0
  })
  const calls: string[] = []
  Object.assign(lib.data.x, { source: 'KW', format: 'KW' })
  vi.stubGlobal('fetch', async (input: string | URL) => {
    const { hostname } = new URL(input)
    calls.push(hostname)
    if (hostname === 'mobi.kuwo.cn')
      return Response.json({ data: { duration: 4, url: 'https://file.kuwo.cn/full.mp3' } })
    // 可用空间检查须在解析网址后于 transfer() 内失败。
    return new Response(bytes, {
      headers: { 'content-type': 'audio/mpeg', 'content-length': String(Number.MAX_SAFE_INTEGER) }
    })
  })
  d.add('x')
  await done()
  expect(calls).toEqual(['mobi.kuwo.cn', 'file.kuwo.cn'])
  expect(lib.s.jobs[0]).toMatchObject({ state: '失败', reason: '磁盘空间不足' })
  expect(readdirSync(dir)).toEqual([])
})

it('repairs duplicate favorites on import without replacing local names or an existing image', async () => {
  const image = 'https://p1.music.126.net/album.jpg'
  lib.s.favorites = [
    { id: '7', source: 'NC', kind: 'album', name: 'Local', by: '' },
    { id: '8', source: 'NC', kind: 'album', name: 'Keep', by: '', image }
  ]
  const file = join(dir, 'collection.json')
  writeFileSync(file, JSON.stringify({ albumCollection: [
    { id: '7', source: 0, name: 'Incoming', coverImgUrl: image },
    { id: '8', source: 0, name: 'Ignored', coverImgUrl: image + '.old' }
  ] }))
  vi.mocked(dialog.showOpenDialog).mockResolvedValueOnce({ canceled: false, filePaths: [file] })
  await lib.import()
  const expected = [{ id: '7', name: 'Local', image }, { id: '8', name: 'Keep', image }]
  expect(lib.s.favorites).toMatchObject(expected)
  expect(new Library(dir).s.favorites).toMatchObject(expected)
})
it('restores missing covers from Java without reviving removed favorites', () => {
  lib.s.favorites = [
    { id: '7', source: 'NC', kind: 'album', name: '海风', by: '' },
    { id: '9', source: 'NC', kind: 'user', name: '小海', by: '' }
  ]
  lib.extra = {
    albumCollection: [
      { id: '7', source: 0, coverImgUrl: 'http://p1.music.126.net/sea.jpg?param=80y80' },
      { id: '8', source: 2, name: 'removed' }
    ],
    userCollection: [{ id: '9', source: 0, avatarUrl: 'https://example.org/user.png' }]
  }
  lib.save()
  const items = new Library(dir).s.favorites
  expect(items).toHaveLength(2)
  expect(items[0].image).toBe('https://p1.music.126.net/sea.jpg')
  expect(items[1].image).toBeUndefined()
})
it('upgrades foreign collections exactly once, retaining subsequent removals', () => {
  lib.extra = { albumCollection: [{ id: 'xyz', name: '唱片', source: 2 }] }
  lib.save()
  const filename = join(dir, 'library.json')
  const old = JSON.parse(readFileSync(filename, 'utf8'))
  delete old.multiSourceFavorites
  writeFileSync(filename, JSON.stringify(old))
  const upgraded = new Library(dir)
  expect(upgraded.s.favorites).toMatchObject([{ id: 'xyz', source: 'QQ' }])
  upgraded.s.favorites = []
  upgraded.save()
  expect(new Library(dir).s.favorites).toHaveLength(0)
})
it('lets a user link a moved or imported file once its type and length match', async () => {
  const job: import('../../src/shared/model').Job = {
    id: 'x',
    kind: 'music',
    state: '已完成',
    previousName: 'demo.mp3',
    bytes: bytes.length,
    total: bytes.length,
    title,
    format: 'mp3'
  }
  lib.s.jobs.push(job)
  const pick = (path: string) =>
    vi.mocked(dialog.showOpenDialog).mockResolvedValueOnce({ canceled: false, filePaths: [path] })
  const file = join(dir, 'demo.mp3')
  writeFileSync(file, 'wrong')
  pick(dir)
  expect(await d.relink()).toContain('0')
  expect(await d.completed('x')).toBeUndefined()
  writeFileSync(file, bytes)
  pick(dir)
  expect(await d.relink()).toContain('1')
  expect(await d.completed('x')).toBe(file)
  expect(JSON.stringify(job)).not.toContain(dir)
  pick(dir)
  expect(await d.relink()).toContain('0')
  const exe = join(dir, 'demo.exe')
  writeFileSync(exe, bytes)
  pick(exe)
  expect(await d.relink('x')).toContain('不可用')
  expect(await d.completed('x')).toBe(file)
  const moved = join(dir, 'renamed.mp3')
  writeFileSync(moved, bytes)
  pick(moved)
  await d.relink('x')
  lib.save()
  const again = new Downloads(new Library(dir), () => {})
  expect(await again.completed('x')).toBe(moved)
  writeFileSync(moved, 'bad')
  expect(await again.completed('x')).toBeUndefined()
})
it('cancels a stalled body and removes only its own temporary file', async () => {
  mode = 'stalled'
  lib.s.prefs.mediaTimeout = 0.18
  d.add('x')
  await done()
  expect(lib.s.jobs[0]).toMatchObject({ state: '失败', reason: expect.stringContaining('超时') })
  expect(readdirSync(dir)).toEqual([])
})
it('does not unlink a preexisting part when exclusive creation fails', async () => {
  const id = '12345678-1234-1234-1234-123456789012'
  vi.spyOn(crypto, 'randomUUID').mockReturnValue(id)
  try {
    const path = join(dir, id + '.part')
    writeFileSync(path, 'keep')
    for (const kind of ['lyrics', 'music'] as const) {
      d.add('x', kind)
      await done()
      expect(lib.s.jobs[0].state).toBe('失败')
      expect(readFileSync(path, 'utf8')).toBe('keep')
    }
  } finally {
    vi.restoreAllMocks()
  }
})
it('does not revive a cleared record when the dialog resolves later', async () => {
  d.add('x')
  await done()
  expect(lib.s.jobs[0]).toMatchObject({ format: 'mp3', lyricFormat: 'lrc' })
  const path = lib.published.x
  vi.mocked(dialog.showOpenDialog).mockImplementationOnce(async () => {
    d.clearFinished()
    return { canceled: false, filePaths: [path] }
  })
  await d.relink('x')
  expect(lib.published.x).toBeUndefined()
  expect(lib.s.jobs).toEqual([])
})

it.each(['default', 'manual', 'automatic', 'empty', 'invalid', 'failure', 'both missing', 'disabled'])(
  'chooses one lyric timeline independently of the downloaded audio (%s)',
  async (variant) => {
    const track = lib.data.x
    track.album = '海风'
    const replacement = { ...track, id: 'KW_44', source: 'KW', remote: { id: '44' } }
    const idle = downloadIdle()
    const manager = new Downloads(lib, idle.refresh, () => ({ duration: 4, replacement }))
    const auto = variant === 'automatic'
    const keep = variant === 'manual' || auto
    expect(lib.s.prefs.downloadSwitchAudioOnly).toBe(false)
    Object.assign(lib.s.prefs, {
      javaResolvers: false,
      downloadSwitch: auto,
      downloadSwitchAudioOnly: variant !== 'default',
      downloadQuality: auto ? 320000 : 128000,
      downloadLyrics: variant !== 'disabled',
      lyricLrcCopy: true
    })
    mode = 'multi'
    const original = fetch
    const calls: string[] = []
    const audio = Buffer.alloc(160000)
    audio.write('ID3')
    vi.stubGlobal('fetch', async (url: string | URL, init: RequestInit) => {
      const u = new URL(url)
      if (u.pathname.includes('song/lyric')) {
        calls.push('NC')
        if (variant === 'failure') throw Error('Offline')
        if (variant === 'empty' || variant === 'both missing') return Response.json({ lrc: { lyric: '' } })
        if (variant === 'invalid') return Response.json({ lrc: { lyric: '[00:01]暂无歌词' } })
        return original(url, init)
      }
      if (u.hostname === 'mlyric.kuwo.cn') {
        calls.push('KW')
        return new Response(variant === 'both missing' ? '' : '[00:02]新音源')
      }
      if (u.hostname === 'mobi.kuwo.cn')
        return Response.json({ data: { url: 'https://file.kuwo.cn/match.mp3', duration: 4 } })
      if (u.hostname === 'file.kuwo.cn')
        return new Response(audio, {
          headers: { 'content-length': String(audio.length), 'content-type': 'audio/mpeg' }
        })
      if (u.pathname.includes('player/url')) return original(url, init)
      if (u.hostname === 'cdn.music.126.net') {
        const low = audio.subarray(0, 64000)
        return new Response(low, {
          headers: { 'content-length': String(low.length), 'content-type': 'audio/mpeg' }
        })
      }
      return new Response(null, { status: 503 })
    })
    if (keep) {
      writeFileSync(join(dir, file + '.krc'), 'old recording')
      writeFileSync(join(dir, file + ' (1).roma.lrc'), 'user reading')
    }
    manager.add('x', 'music', !auto)
    await idle.wait(manager, () => lib.s.jobs[0]?.phase ?? lib.s.jobs[0]?.state ?? '未入队')
    const job = lib.s.jobs[0]
    expect(job).toMatchObject({ state: '已完成', trackId: 'x', originalSource: 'NC', actualSource: 'KW' })
    expect(readFileSync(lib.published.x).equals(audio)).toBe(true)
    expect(tagWorker.mock.calls[0][0]).toMatchObject({ patch: { title, artist: '测试', album: '海风' } })
    const stem = join(dir, file + (keep ? ' (2)' : ''))
    if (keep) {
      expect(readFileSync(join(dir, file + '.krc'), 'utf8')).toBe('old recording')
      expect(readFileSync(join(dir, file + ' (1).roma.lrc'), 'utf8')).toBe('user reading')
      expect(lib.published.x).toBe(stem + '.mp3')
      expect(calls).toEqual(['NC'])
      expect(job.lyricFormat).toBe('yrc')
      expect(readFileSync(stem + '.yrc', 'utf8')).toBe('[1000,300](1000,300,0)风')
      expect(readFileSync(stem + '.trans.lrc', 'utf8')).toBe('[00:01]Wind')
      expect(readFileSync(stem + '.roma.yrc', 'utf8')).toBe('[1000,300](1000,300,0)feng')
      expect(readFileSync(stem + '.lrc', 'utf8')).toBe('[00:01.000]风')
    } else if (variant === 'disabled' || variant === 'both missing') {
      expect(calls).toEqual(variant === 'disabled' ? [] : ['NC', 'KW'])
      expect(job.lyricFormat).toBeUndefined()
      expect(!!job.lyricWarning).toBe(variant === 'both missing')
    } else {
      expect(calls).toEqual(variant === 'default' ? ['KW'] : ['NC', 'KW'])
      expect(job.lyricFormat).toBe('lrc')
      expect(readFileSync(stem + '.lrc', 'utf8')).toBe('[00:02]新音源')
    }
  }
)

it.each(['better', 'lower', 'disabled', 'interrupted', 'denied'] as const)(
  'rechecks the playing exact version for download quality only when opted in (%s)',
  async (variant) => {
    const track = lib.data.x
    track.album = 'Album'
    const replacement = { ...track, source: 'KW', id: 'KW_44', remote: { id: '44', download: 1 } }
    const idle = downloadIdle()
    const manager = new Downloads(
      lib,
      idle.refresh,
      () => ({ duration: 4, replacement })
    )
    Object.assign(lib.s.prefs, {
      javaResolvers: false,
      downloadLyrics: false,
      downloadQuality: 999000,
      downloadSwitch: variant !== 'disabled'
    })
    const original = Buffer.alloc(96000)
    original.write('ID3')
    const alternate = Buffer.alloc(variant === 'lower' ? 64000 : 160000)
    alternate.write('ID3')
    const calls: string[] = []
    const candidateTimes: number[] = []
    let searches = 0
    vi.stubGlobal('fetch', async (url: string | URL) => {
      const u = new URL(url)
      if (u.pathname.includes('player/url'))
        return Response.json({
          data: [{ code: 200, type: 'mp3', url: 'https://cdn.music.126.net/original.mp3' }]
        })
      if (u.hostname === 'mobi.kuwo.cn') {
        if (variant === 'denied') return new Response(null, { status: 403 })
        return Response.json({ data: { url: 'https://file.kuwo.cn/alternate.mp3', duration: 4 } })
      }
      const other = u.hostname === 'file.kuwo.cn'
      if (!other && u.hostname !== 'cdn.music.126.net') {
        searches++
        return new Response(null, { status: 503 })
      }
      const data = other ? alternate : original
      calls.push(u.pathname)
      if (other) candidateTimes.push(performance.now())
      const body = other && variant === 'interrupted' ? data.subarray(0, 8192) : data
      return new Response(body, {
        headers: { 'content-type': 'audio/mpeg', 'content-length': String(data.length) }
      })
    })
    manager.add('x')
    await idle.wait(manager, () => {
      const job = lib.s.jobs[0]
      return job ? [job.phase ?? job.state, job.actualSource, job.attempts, job.bytes, calls.length].join('/') : '未入队'
    })
    expect(calls[0]).toBe('/original.mp3')
    if (variant === 'disabled' || variant === 'denied') expect(calls).toEqual(['/original.mp3'])
    else expect(calls[1]).toBe('/alternate.mp3')
    if (variant === 'disabled') expect(searches).toBe(0)
    else expect(searches).toBeGreaterThan(0)
    if (variant === 'interrupted') {
      expect(calls).toEqual(['/original.mp3', '/alternate.mp3', '/alternate.mp3', '/alternate.mp3', '/original.mp3'])
      expect(candidateTimes[1] - candidateTimes[0]).toBeGreaterThanOrEqual(150)
      expect(candidateTimes[2] - candidateTimes[1]).toBeGreaterThanOrEqual(300)
    }
    const improved = variant === 'better'
    expect(lib.s.jobs[0]).toMatchObject({
      state: '已完成',
      actualSource: improved ? 'KW' : 'NC',
      actualQuality: improved ? 'MP3 · ≈320 kbps' : 'MP3 · ≈192 kbps'
    })
    expect(readFileSync(lib.published.x).equals(improved ? alternate : original)).toBe(true)
    expect(readdirSync(dir).some((file) => file.endsWith('.part'))).toBe(false)
  }
)

it.each(['enabled', 'disabled', 'unavailable', 'other release', 'no matches'] as const)(
  'matches each unplayed item in a serial download queue (%s)',
  async (variant) => {
    const original = Buffer.alloc(64000)
    const upgraded = Buffer.alloc(160000)
    for (const data of [original, upgraded]) data.write('ID3')
    const track = lib.data.x
    track.album = 'Album'
    lib.add([{ ...track, id: 'y', title: '山川', remote: { id: 14 } }])
    Object.assign(lib.s.prefs, {
      concurrency: 1,
      javaResolvers: false,
      downloadLyrics: false,
      downloadQuality: 320000,
      playQuality: 128000,
      downloadSwitch: variant !== 'disabled'
    })
    const selected: string[] = []
    let lookups = 0
    vi.stubGlobal('fetch', async (url: string | URL) => {
      const u = new URL(url)
      if (u.pathname.includes('player/url'))
        return Response.json({
          data: [
            variant === 'unavailable'
              ? { code: -110 }
              : { code: 200, type: 'mp3', url: 'https://cdn.music.126.net/original.mp3' }
          ]
        })
      if (u.hostname === 'search.kuwo.cn') {
        lookups++
        return Response.json({
          abslist:
            variant === 'no matches'
              ? []
              : [title, '山川'].map((name, i) => ({
                  MUSICRID: 'MUSIC_' + (42 + i),
                  SONGNAME: name,
                  ARTIST: '测试',
                  ALBUM: variant === 'other release' ? 'Other' : 'Album',
                  DURATION: '4',
                  payInfo: { play: '0000', download: '0000' },
                  isdownload: '1'
                }))
        })
      }
      if (u.hostname === 'mobi.kuwo.cn') {
        const id = u.searchParams.get('rid')
        selected.push(id + '/' + u.searchParams.get('br'))
        return Response.json({ data: { url: 'https://file.kuwo.cn/' + id + '.mp3', duration: 4 } })
      }
      if (u.hostname !== 'file.kuwo.cn' && u.hostname !== 'cdn.music.126.net')
        return new Response(null, { status: 503 })
      const data = u.hostname === 'file.kuwo.cn' ? upgraded : original
      return new Response(data, {
        headers: { 'content-type': 'audio/mpeg', 'content-length': String(data.length) }
      })
    })
    // 没有播放回调，播放器从未选中过这两首曲目。
    d.add('x')
    d.add('y')
    expect(lib.s.jobs.find((job) => job.id === 'y')?.state).toBe('等待中')
    await done()
    const improved = variant === 'enabled' || variant === 'unavailable'
    expect(selected).toEqual(improved ? ['42/320kmp3', '43/320kmp3'] : [])
    if (variant === 'disabled') expect(lookups).toBe(0)
    for (const id of ['x', 'y']) {
      const job = lib.s.jobs.find((item) => item.id === id)
      expect(job).toMatchObject({
        state: '已完成',
        actualSource: improved ? 'KW' : 'NC',
        actualQuality: improved ? 'MP3 · ≈320 kbps' : 'MP3 · ≈128 kbps'
      })
      expect(job?.higherPlaybackQuality).toBeUndefined()
      expect(lib.data[id].source).toBe('NC')
      expect(readFileSync(lib.published[id]).equals(improved ? upgraded : original)).toBe(true)
    }
  }
)
