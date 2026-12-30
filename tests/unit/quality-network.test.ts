import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { chooseRendition } from '../../src/core/playbackChoice'
import { remoteTrack } from '../../src/services/media/remote'
import { selectAudioStream } from '../../src/services/media/audioFallback'
import { markSourceCandidate, preferLosslessStream, stream } from '../../src/services/media/onlineStream'
import { qualityLabel } from '../../src/services/media/mediaInspection'
import * as netease from '../../src/services/integrations/neteaseApi'
import { songChannels } from '../../src/shared/sources'
import { musicdlLinks } from '../../src/services/integrations/musicdl'

const track = (source: string) => remoteTrack(source, '52', '同一首录音', '歌手', '专辑', 4)[0]
const low = 'MP3 · ≈128 kbps'
const medium = 'MP3 · ≈192 kbps'
const high = 'MP3 · ≈320 kbps'
const audio = (rate: number) => {
  const data = Buffer.alloc(rate * 500)
  data.write('ID3')
  return new Response(data, { headers: { 'content-type': 'audio/mpeg', 'content-length': String(data.length) } })
}
const rangeTail = () => new Response(Buffer.alloc(160000 - 4096), {
  status: 206, headers: {
    'content-type': 'audio/mpeg', 'content-length': '155904', 'content-range': 'bytes 4096-159999/160000'
  }
})
async function seekAfterExpiry(t: ReturnType<typeof track>, reads: string[], path: string) {
  await vi.advanceTimersByTimeAsync(61000)
  const offset = reads.length
  const r = await stream(t, 'bytes=4096-', AbortSignal.timeout(8000), 999000, 'play', true)
  expect(reads.slice(offset)).toEqual([path])
  expect(qualityLabel(t, r)).toBe(high)
  await r.body?.cancel()
}
const wait = (ms: number, signal: AbortSignal) => new Promise<void>((resolve, reject) => {
  const timer = setTimeout(resolve, ms)
  signal.addEventListener('abort', () => {
    clearTimeout(timer)
    reject(signal.reason)
  }, { once: true })
})

beforeEach(() => {
  vi.useFakeTimers()
  vi.spyOn(AbortSignal, 'timeout').mockImplementation(ms => {
    const stop = new AbortController()
    setTimeout(() => stop.abort(new DOMException('超时', 'TimeoutError')), ms)
    return stop.signal
  })
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

it.each(['play', 'download'] as const)('%s 备用线路返回 HQ 用时 3.1 秒仍能选中', async purpose => {
  const url = 'https://car-bj.kuwo.cn/song.mp3'
  vi.stubGlobal('fetch', async (_: string, options: RequestInit) => {
    await wait(3100, options.signal!)
    return Response.json({ code: 200, data: { id: 52, duration: 4, canDownload: 1, url } })
  })
  const choices = musicdlLinks(track('KW'), 320000, purpose, AbortSignal.timeout(8000), true, true)
  const selected = choices.next()
  await vi.advanceTimersByTimeAsync(7000)
  expect((await selected).value).toBe(url)
  await choices.return()
})

it.each(['play', 'download'] as const)('5sing %s 的 SQ 地址实为低档时选取同次授权的 HQ', async purpose => {
  const t = remoteTrack('FS', 'yc_52', '同一首录音', '歌手', '专辑', 4)[0]
  const reads: string[] = []
  vi.stubGlobal('fetch', async (input: string | URL, options: RequestInit) => {
    const u = new URL(input)
    if (u.hostname === 'service.5sing.kugou.com')
      return Response.json({ code: 0, success: true, data: {
        songtype: 'yc', songid: '52', canDownload: 1,
        squrl: 'https://cdn.kugou.com/sq.mp3', hqurl: 'https://cdn.kugou.com/hq.mp3',
        lqurl: 'https://cdn.kugou.com/lq.mp3'
      } })
    reads.push(u.pathname)
    if (new Headers(options.headers).get('range') === 'bytes=4096-') return rangeTail()
    if (u.pathname === '/hq.mp3') await wait(3500, options.signal!)
    return audio(u.pathname === '/hq.mp3' ? 320 : 128)
  })
  const result = stream(t, null, AbortSignal.timeout(10000), 999000, purpose, purpose === 'play')
  await vi.advanceTimersByTimeAsync(7000)
  const response = await result
  expect(qualityLabel(t, response)).toBe(high)
  expect(reads).toEqual(['/sq.mp3', '/hq.mp3'])
  await response.body?.cancel()
  if (purpose === 'play') await seekAfterExpiry(t, reads, '/hq.mp3')
})

for (const purpose of ['play', 'download'] as const) {
  it.each(['KG', 'KW', 'QQ', 'HF', 'GG'])(`%s ${purpose} 首档实际降至 LQ 后继续检查慢速 HQ`, async source => {
    const t = track(source)
    const hash = 'a'.repeat(32)
    if (source === 'KG') t.remote!.hash = hash
    if (source === 'QQ') Object.assign(t.remote!, { id: 'songMid', mediaMid: 'fileMid' })
    const reads: string[] = []
    vi.stubGlobal('fetch', async (input: string | URL, init: RequestInit) => {
      const u = new URL(input)
      if (u.hostname === 'www.hifiti.net')
        return new Response('<div class="abc-splayer-player" data-type="kuwo" data-href="52"></div>')
      if (u.hostname === 'www.gggmusic.com') {
        if (u.pathname.endsWith('parse_music.php'))
          return Response.json({ code: 0, data: [
            { title: t.title, author: t.artist, url: 'https://cdn.kuwo.cn/post.mp3' }
          ] })
        return new Response('<script>var musicTags=[{id:52,type:"kuwo"}];</script>')
      }
      if (u.hostname === 'gateway.kugou.com' && u.pathname === '/v5/url') {
        const file = u.searchParams.get('quality') === '320' ? 'high' : 'low'
        return Response.json({ status: 1, priv_status: 1, hash, time_length: 4,
          url: ['https://cdn.kugou.com/' + file + '.mp3'] })
      }
      if (u.hostname === 'mobi.kuwo.cn') {
        const file = u.searchParams.get('br') === '320kmp3' ? 'high' : 'low'
        return Response.json({ code: 200, data: {
          rid: '52', duration: 4, canDownload: 1, url: 'https://cdn.kuwo.cn/' + file + '.mp3'
        } })
      }
      if (u.hostname === 'u.y.qq.com') {
        const file = JSON.parse(String(init.body)).req.param.filename[0].startsWith('M800') ? 'high' : 'low'
        return Response.json({ code: 0, req: { code: 0, data: {
          sip: ['https://a.qqmusic.qq.com/'], midurlinfo: [{ songmid: 'songMid', purl: file + '.mp3', canDownload: 1 }]
        } } })
      }
      reads.push(u.pathname)
      if (new Headers(init.headers).get('range') === 'bytes=4096-') return rangeTail()
      if (u.pathname === '/high.mp3') await wait(3550, init.signal!)
      return audio(u.pathname === '/high.mp3' ? 320 : 128)
    })
    const result = stream(t, null, AbortSignal.timeout(10000), 999000, purpose, purpose === 'play')
    await vi.advanceTimersByTimeAsync(8500)
    const response = await result
    expect(qualityLabel(t, response)).toBe(high)
    expect(reads.filter(path => path === '/high.mp3')).toHaveLength(1)
    await response.body?.cancel()
    if (purpose === 'play') await seekAfterExpiry(t, reads, '/high.mp3')
  })
}

it.each(songChannels)('%s 的快速 MQ 不能截断迟到的同版 HQ', async source => {
  const slow = track(source)
  const fast = track(source === 'NC' ? 'KG' : 'NC')
  const result = chooseRendition([fast, slow], 999000, AbortSignal.timeout(11000), async (item, attempt, level) => {
    if (item === fast) return medium
    if (level !== 999000) return low
    await wait(3700, attempt)
    return high
  }, true, low)
  await vi.advanceTimersByTimeAsync(7000)
  expect(await result).toEqual({ track: slow, request: 999000 })
})

it('首轮只有 MQ 时为下一轮独立 HQ 请求留出时间', async () => {
  const t = track('QS')
  const result = chooseRendition([t], 999000, AbortSignal.timeout(11000), async (_, attempt, level) => {
    if (level === 320000) {
      await wait(3400, attempt)
      return high
    }
    return medium
  }, true, low)
  await vi.advanceTimersByTimeAsync(6000)
  expect(await result).toEqual({ track: t, request: 320000 })
})

it('同源降档后等待可达的 HQ，比较超时不得连带停止胜出的响应', async () => {
  const t = track('MG')
  let winner: AbortSignal | undefined
  const result = selectAudioStream(t, 999000, AbortSignal.timeout(15000), async (level, attempt) => {
    if (level !== 320000) return { response: audio(128) }
    await wait(3900, attempt)
    winner = attempt
    return { response: audio(320) }
  })
  await vi.advanceTimersByTimeAsync(8000)
  const { response } = await result
  expect(qualityLabel(t, response)).toBe(high)
  expect(winner?.aborted).toBe(false)
  expect((await response.bytes()).length).toBe(160000)
})

it.each(['play', 'download'] as const)('%s 先收到第三方 LQ 时仍核对慢速原站', async purpose => {
  const first = audio(128)
  const result = preferLosslessStream({ response: first }, 999000, AbortSignal.timeout(15000), async signal => {
    await wait(3800, signal)
    return { response: audio(320) }
  }, track('NC'), purpose === 'download')
  await vi.advanceTimersByTimeAsync(6000)
  const { response } = await result
  expect(qualityLabel(track('NC'), response)).toBe(high)
  expect(first.bodyUsed).toBe(true)
  await response.body?.cancel()
})

for (const purpose of ['play', 'download'] as const) it.each([0, 3700])(
  `${purpose} 原站延迟 %i 毫秒且首条解析为 LQ 时仍等待第二条慢速 HQ`, async nativeDelay => {
  const t = track('NC')
  markSourceCandidate(t)
  const url = (rate: number) => 'https://cdn.music.126.net/' + rate + '.mp3'
  vi.spyOn(netease, 'ncEapi').mockResolvedValue({
    code: 200, data: [{ id: 52, code: 200, type: 'mp3', url: 'https://cdn.music.126.net/native.mp3' }]
  })
  vi.stubGlobal('fetch', async (input: string | URL, init: RequestInit) => {
    const u = new URL(input)
    if (u.pathname === '/Song_V1') {
      const slow = u.hostname === 'ncm.kangqiovo.com'
      if (slow) await wait(2400, init.signal!)
      return Response.json({ status: 200, data: {
        id: 52, duration: 4, canDownload: 1, url: url(slow ? 320 : 128)
      } })
    }
    if (u.hostname !== 'cdn.music.126.net') return Response.json({})
    if (nativeDelay && u.pathname === '/native.mp3') await wait(nativeDelay, init.signal!)
    return audio(u.pathname.includes('320') ? 320 : 128)
  })
  const result = stream(t, null, AbortSignal.timeout(5400), 999000, purpose, purpose === 'play', true)
  void result.catch(() => {})
  await vi.advanceTimersByTimeAsync(8500)
  const response = await result
  expect(qualityLabel(t, response)).toBe(high)
  await response.body?.cancel()
})
