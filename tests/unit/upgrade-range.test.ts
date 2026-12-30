import { afterEach, expect, it, vi } from 'vitest'
import { openStream } from '../../src/main/playback/openStream'
import { remoteTrack } from '../../src/services/media/remote'
import { qualityLabel, stream } from '../../src/services/online'
import * as netease from '../../src/services/integrations/neteaseApi'
import * as resolvers from '../../src/services/integrations/javaResolvers'
import * as fallback from '../../src/services/integrations/musicdl'
import { EmptyMediaLink, NotAvailable } from '../../src/services/media/mediaPolicy'
import { resolverStream } from '../../src/services/media/resolverStream'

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
  const previous = { link: describeLink('https://cdn.music.126.net/a.mp3?old=1'), bytes: 160000 }
  await expect(resolverStream(track, 999000, new AbortController().signal, false, previous,
    addresses, describeLink, open)).rejects.toThrow('incomplete')
  expect(open).toHaveBeenCalledOnce()
  expect(changed.bodyUsed).toBe(true)
})
