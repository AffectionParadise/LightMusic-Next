import { afterEach, expect, it, vi } from 'vitest'
import { openStream } from '../../src/main/playback/openStream'
import { remoteTrack } from '../../src/services/media/remote'
import { qualityLabel, stream } from '../../src/services/online'
import * as netease from '../../src/services/integrations/neteaseApi'
import * as resolvers from '../../src/services/integrations/javaResolvers'

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

// 两条线路均可播，只有一条实际交付 HQ。过期后不能把另一文件的相同字节位置接到解码器。
it.each([
  { externalHigh: false, retry: false },
  { externalHigh: true, retry: false },
  { externalHigh: false, retry: true },
  { externalHigh: true, retry: true }
])('续播沿用胜出线路，第三方 HQ 为 $externalHigh，临时失败重试为 $retry', async ({ externalHigh, retry }) => {
  const t = remoteTrack('NC', '52', '样本', '歌手', '专辑', 4)[0]
  const url = (high: boolean) => 'https://cdn.music.126.net/' + (high ? '320' : '128') + '.mp3'
  const alternative = vi.spyOn(resolvers, 'javaLinks').mockImplementation(async function* () {
    yield url(externalHigh)
  })
  vi.spyOn(netease, 'ncEapi').mockResolvedValue({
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
