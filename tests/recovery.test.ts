import { it, expect, vi, beforeEach, afterEach } from 'vitest'
import { join } from 'node:path'
import { mkdtempSync, realpathSync, writeFileSync, readFileSync, readdirSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { Order, entries } from '../src/core/queue'
import { Failures } from '../src/core/failures'
import { fitWindow } from '../src/core/layout'
import { Library } from '../src/main/library'
import { Downloads } from '../src/main/downloads'
import { audit } from '../src/main/audit'
import { recycle } from '../src/main/recycle'
import { shell, dialog, type BrowserWindow } from 'electron'
vi.mock('electron', () => ({
  dialog: {
    showOpenDialog: vi.fn(),
    showMessageBox: vi.fn(async () => ({ response: 1, checkboxChecked: false }))
  },
  shell: { showItemInFolder: vi.fn(), trashItem: vi.fn() }
}))
let dir: string, lib: Library, d: Downloads
let mode: string, requests: number
const title = '海岸',
  file = '测试 - 海岸'
const bytes = Buffer.from('ID3-Audio-Example')
const done = async () => vi.waitFor(() => expect(d.running.size).toBe(0), { timeout: 4000, interval: 20 })
beforeEach(() => {
  // Match the filesystem casing used by realpath when relinking a Windows folder.
  dir = realpathSync.native(mkdtempSync(join(tmpdir(), '轻音 下载回归 ')))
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
afterEach(() => {
  vi.unstubAllGlobals()
})
it('saves timed LML before ordinary lyrics for sidecar and standalone downloads', async () => {
  mode = 'yrc'
  d.add('x')
  await done()
  d.add('x', 'lyrics')
  await done()
  for (const name of [file + '.lml', file + ' (1).lml'])
    expect(readFileSync(join(dir, name), 'utf8')).toBe('[00:01.000]<0,300>风')
  expect(existsSync(join(dir, file + '.lrc'))).toBe(false)
})
it('can save just the line timestamps for both sidecar and standalone lyric downloads', async () => {
  mode = 'yrc'
  lib.s.prefs.verbatimTimeline = false
  d.add('x')
  await done()
  d.add('x', 'lyrics')
  await done()
  for (const name of [file + '.lrc', file + ' (1).lrc'])
    expect(readFileSync(join(dir, name), 'utf8')).toBe('[00:01.000]风')
  expect(existsSync(join(dir, file + '.lml'))).toBe(false)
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
    String(url).includes('mv/detail')
      ? Response.json({ data: { brs: { 480: 'https://a.vod.126.net/480' } } })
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
  const win = {} as BrowserWindow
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
  vi.mocked(dialog.showMessageBox).mockResolvedValueOnce({ response: 0, checkboxChecked: false })
  await recycle(win, lib, ids)
  expect(shell.trashItem).not.toHaveBeenCalled()
  vi.mocked(dialog.showMessageBox).mockImplementationOnce(async () => {
    writeFileSync(files[2], 'changed')
    return { response: 1, checkboxChecked: false }
  })
  await recycle(win, lib, ids)
  expect(shell.trashItem).toHaveBeenCalledTimes(1)
  expect(shell.trashItem).toHaveBeenCalledWith(files[1])
  expect(lib.s.lists[0].ids).toEqual(['0', '2'])
  expect(files.every((f) => existsSync(f))).toBe(true)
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
  expect(readFileSync(join(dir, file + '.lml'), 'utf8')).toContain('<0,50>')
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
  d.add('x')
  await done()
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
          lists: [{ ID: 44, FileHash: '0'.repeat(32), SongName: title, SingerName: '测试', Duration: 4 }]
        }
      })
    if (u.hostname === 'm.kugou.com')
      return Response.json({
        status: 1,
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
  expect(sent).toContain('cdn.kugou.com')
})
it.each(['denied', 'html'])(
  'never publishes a %s download or switches away from an explicit denial',
  async (mode) => {
    lib.s.prefs.downloadSwitch = true
    const req = vi.fn(async (input: string | URL) =>
      String(input).includes('player/url')
        ? Response.json({
            data: [
              { code: 200, type: 'mp3', url: 'https://cdn.music.126.net/demo.mp3', freeTrialInfo: null }
            ]
          })
        : new Response('  <html>login</html>', {
            status: mode === 'denied' ? 403 : 200,
            headers: { 'Content-Type': 'audio/mpeg' }
          })
    )
    vi.stubGlobal('fetch', req)
    d.add('x')
    await done()
    expect(req).toHaveBeenCalledTimes(2)
    expect(readdirSync(dir)).toEqual([])
    expect(lib.s.jobs[0].state).toBe('失败')
  }
)
it('does not retry a preview through other sources even when automatic matching is on', async () => {
  lib.s.prefs.downloadSwitch = true
  const request = vi.fn(async () =>
    Response.json({
      data: [
        { code: 200, url: 'https://cdn.music.126.net/preview.mp3', freeTrialInfo: { end: 3 }, type: 'mp3' }
      ]
    })
  )
  vi.stubGlobal('fetch', request)
  d.add('x')
  await done()
  expect(lib.s.jobs[0].state).toBe('失败')
  expect(request).toHaveBeenCalledTimes(1)
  expect(readdirSync(dir)).toEqual([])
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
  const job: import('../src/shared/model').Job = {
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
