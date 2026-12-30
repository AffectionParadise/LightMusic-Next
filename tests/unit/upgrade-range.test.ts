import { afterEach, expect, it, vi } from 'vitest'
import { openStream } from '../../src/main/playback/openStream'
import { remoteTrack } from '../../src/services/media/remote'
import { qualityLabel, stream } from '../../src/services/online'
import * as netease from '../../src/services/integrations/neteaseApi'
import * as resolvers from '../../src/services/integrations/javaResolvers'
import * as fallback from '../../src/services/integrations/musicdl'
import { EmptyMediaLink, NotAvailable } from '../../src/services/media/mediaPolicy'
import { downloadResolvers, resolverFile, resolverStream } from '../../src/services/media/resolverStream'

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

// 两条线路均可播，只有一条实际交付 HQ。过期后不能把另一文件的相同字节位置接到解码器。
it.each([
  { externalHigh: false, retry: false },
  { externalHigh: true, retry: false },
  { externalHigh: false, retry: true },
  { externalHigh: true, retry: true },
  { externalHigh: true, retry: true, peers: 'java' },
  { externalHigh: true, retry: false, peers: 'java' },
  { externalHigh: true, retry: true, peers: 'musicdl' },
  { externalHigh: true, retry: false, peers: 'musicdl' }
])('续播沿用胜出线路，第三方 HQ 为 $externalHigh，临时失败重试为 $retry，多条线路 $peers', async ({ externalHigh, retry, peers }) => {
  const t = remoteTrack('NC', '52', '样本', '歌手', '专辑', 4)[0]
  const url = (high: boolean) => 'https://cdn.music.126.net/' + (high ? '320' : '128') + '.mp3'
  async function* links() {
    if (peers) yield url(false)
    yield url(externalHigh)
  }
  const alternative = peers === 'musicdl'
    ? vi.spyOn(fallback, 'musicdlLinks').mockImplementation(links)
    : vi.spyOn(resolvers, 'javaLinks').mockImplementation(links)
  if (peers === 'musicdl') {
    vi.spyOn(resolvers, 'javaLinks').mockImplementation(async function* () { return })
    vi.spyOn(netease, 'ncEapi').mockRejectedValue(new EmptyMediaLink())
  } else vi.spyOn(netease, 'ncEapi').mockResolvedValue({
    code: 200, data: [{ id: 52, code: 200, type: 'mp3', url: url(!externalHigh) }]
  })
  const ranges: number[] = []
  let failed = false
  vi.stubGlobal('fetch', async (input: string | URL, init: RequestInit) => {
    const rate = String(input).includes('320.mp3') ? 320 : 128
    const bytes = new Uint8Array(rate * 500)
    bytes.set(Buffer.from('ID3'))
    const start = Number(new Headers(init.headers).get('range')?.match(/^bytes=(\d+)/)?.[1] ?? 0)
    if (retry && !failed && start === 4800) {
      failed = true
      return new Response(null, { status: 503 })
    }
    if (start) ranges.push(rate)
    return new Response(bytes.slice(start), {
      status: 206,
      headers: {
        'content-type': 'audio/mpeg', 'content-length': String(bytes.length - start),
        'content-range': 'bytes ' + start + '-' + (bytes.length - 1) + '/' + bytes.length
      }
    })
  })
  const read = (offset: number) => stream(t, 'bytes=' + offset + '-', AbortSignal.timeout(3000), 999000, 'play', true, true)
  const first = await read(0)
  expect(qualityLabel(t, first)).toContain('320 kbps')
  await first.body?.cancel()
  await (await read(2400)).body?.cancel()
  if (!retry) vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 70000)
  await (await openStream(AbortSignal.timeout(3000), true, () => read(4800))).body?.cancel()
  expect(failed).toBe(retry)
  expect(ranges).toEqual([320, 320])
  expect(alternative).toHaveBeenCalledTimes(externalHigh ? 2 : 1)
})

const track = remoteTrack('NC', '41', '样本', '歌手', '专辑', 4)[0]
const describeLink = (url: string) => ({ url, format: 'mp3' })
async function* addresses() {
  yield 'https://cdn.music.126.net/a.mp3'
  yield 'https://cdn.music.126.net/a.mp3'
  yield 'https://cdn.music.126.net/b.mp3'
}
const sample = () => new Response('样本', {
  headers: { 'content-length': '64000', 'content-type': 'audio/mpeg' }
})

it.each([[160000, 1300], [64000, 4900]])('已就绪 %i 字节时只取消超时的比较请求', async (size, limit) => {
  vi.useFakeTimers()
  const attempts: AbortSignal[] = []
  const pick = resolverStream(track, 999000, new AbortController().signal, true, undefined,
    addresses, describeLink, async (link, signal) => {
      attempts.push(signal)
      if (link.url.endsWith('/a.mp3')) {
        const ready = sample()
        ready.headers.set('content-length', String(size))
        return ready
      }
      return new Promise<Response>((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)))
    })
  await vi.advanceTimersByTimeAsync(limit)
  const best = await pick
  expect(attempts.map(signal => signal.aborted)).toEqual([false, true])
  expect(await best?.response.text()).toBe('样本')
})

it('比较中收到明确拒绝时释放已打开的流', async () => {
  const first = sample()
  const probe = resolverStream(track, 999000, new AbortController().signal, true, undefined,
    addresses, describeLink, async link => {
      if (link.url.endsWith('/a.mp3')) return first
      throw new NotAvailable('preview')
    })
  await expect(probe).rejects.toMatchObject({ detail: 'preview' })
  expect(first.bodyUsed).toBe(true)
})

it('同路径续签却换成不同大小的文件时拒绝拼接', async () => {
  const changed = sample()
  const open = vi.fn(async () => changed)
  const previous = resolverFile(describeLink('https://cdn.music.126.net/a.mp3?old=1'), 160000)
  await expect(resolverStream(track, 999000, new AbortController().signal, false, previous,
    addresses, describeLink, open)).rejects.toThrow('incomplete')
  expect(open).toHaveBeenCalledOnce()
  expect(changed.bodyUsed).toBe(true)
})

it.each(['java', 'musicdl'])('下载恢复重新申请 %s 高档线路，不向先返回的低档传递断点', async mode => {
  const item = remoteTrack('NC', '345', '同一录音', '歌手', '专辑', 4)[0]
  const control = new AbortController()
  let generation = 0
  const links = async function* () {
    generation++
    yield 'https://cdn.music.126.net/low.mp3'
    yield 'https://cdn.music.126.net/high.mp3?signature=' + generation
  }
  vi.spyOn(netease, 'ncEapi').mockRejectedValue(new EmptyMediaLink())
  vi.spyOn(resolvers, 'javaLinks').mockImplementation(mode === 'java' ? links : async function* () { return })
  if (mode === 'musicdl') vi.spyOn(fallback, 'musicdlLinks').mockImplementation(links)
  const resumed: string[] = []
  vi.stubGlobal('fetch', async (input: URL | string, init: RequestInit) => {
    const url = String(input)
    const range = new Headers(init.headers).get('range')
    const high = url.includes('high')
    const bytes = new Uint8Array(high ? 160000 : 64000)
    bytes.set(Buffer.from('ID3'))
    if (range) resumed.push(url)
    return new Response(bytes.slice(range ? 4096 : 0), {
      status: range ? 206 : 200,
      headers: { 'content-type': 'audio/mpeg', etag: high ? '"high"' : '"low"',
        'content-length': String(bytes.length - (range ? 4096 : 0)),
        ...(range ? { 'content-range': 'bytes 4096-' + (bytes.length - 1) + '/' + bytes.length } : {}) }
    })
  })
  const first = await stream(item, null, control.signal, 999000, 'download', false, true, undefined, {})
  expect(qualityLabel(item, first)).toContain('320 kbps')
  const hint = downloadResolvers.get(first)!
  expect(hint).toMatchObject({ musicdl: mode === 'musicdl', bytes: 160000 })
  expect(JSON.stringify(hint)).not.toMatch(/high|signature|http/)
  await first.body?.cancel()
  const tail = await stream({ ...item }, 'bytes=4096-', control.signal, 999000, 'download', false,
    true, '"high"', {}, undefined, structuredClone(hint))
  expect(resumed).toEqual(['https://cdn.music.126.net/high.mp3?signature=2'])
  expect(tail.status).toBe(206)
  expect(downloadResolvers.get(tail)).toEqual(hint)
  await tail.body?.cancel()
})
