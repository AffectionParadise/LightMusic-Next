import { afterEach, expect, it, vi } from 'vitest'
import { choosePlayback, chooseRendition } from '../../src/core/playbackChoice'
import * as netease from '../../src/services/integrations/neteaseApi'
import { NotAvailable, resolveMedia } from '../../src/services/media/mediaSources'
import { remoteTrack } from '../../src/services/media/remote'
import { qualityLabel, stream } from '../../src/services/online'
import { deliveredLevel } from '../../src/shared/quality'
import { openMedia } from '../../src/services/media/responseStream'
import { selectAudioStream } from '../../src/services/media/audioFallback'
import { musicQuery } from '../../src/services/integrations/lx'
import { musicdlLinks } from '../../src/services/integrations/musicdl'
import { flacPrefix } from '../helpers/media-header'

const song = (source = 'NC') => remoteTrack(source, '52', 'Test', 'Singer', 'Album', 4)[0]
const signal = () => AbortSignal.timeout(5000)
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

// 只使用合成文件头。接口声明的档位、实际容器和码率可分别控制。
function netEase(replies: Record<string, string>) {
  const seen: string[] = []
  vi.spyOn(netease, 'ncEapi').mockImplementation(async (_, params) => {
    const level = String(params.level)
    seen.push(level)
    const value = replies[level]
    const type = value === '128' || value === '320' ? 'mp3' : 'flac'
    return {
      code: 200,
      data: [
        {
          id: 52,
          code: 200,
          type,
          level: value,
          url: value ? 'https://cdn.music.126.net/' + value + '.' + type : null,
          ...(value === 'trial' ? { freeTrialInfo: { end: 1 } } : {})
        }
      ]
    }
  })
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string, init?: RequestInit) => {
      const value = new URL(input).pathname.slice(1).split('.')[0]
      const lossy = value === '128' || value === '320'
      const bytes = lossy
        ? new Uint8Array(Number(value) * 500)
        : value === 'hires'
          ? flacPrefix(4, 96000, 24)
          : flacPrefix(4)
      if (lossy) bytes.set(Buffer.from('ID3'))
      if (new Headers(init?.headers).get('range') === 'bytes=16-')
        return new Response(bytes.slice(16), {
          status: 206,
          headers: {
            'content-type': 'audio/flac',
            'content-range': 'bytes 16-63/64',
            'content-length': '48',
            etag: '"file"'
          }
        })
      return new Response(bytes, {
        headers: {
          'content-type': lossy ? 'audio/mpeg' : 'audio/flac',
          'content-length': String(bytes.length)
        }
      })
    })
  )
  return seen
}

for (const purpose of ['play', 'download'] as const) {
  it.each([
    ['master', { jymaster: '128', sky: '128', hires: 'hires' }, 'hires', ['jymaster', 'sky', 'hires']],
    ['atmosphere', { sky: '128', jymaster: 'jymaster' }, 'master', ['sky', 'jymaster']],
    ['hires', { jymaster: '128', sky: 'sky' }, 'atmosphere', ['hires', 'jymaster', 'sky']],
    ['master', { lossless: 'lossless' }, 999000, ['jymaster', 'sky', 'hires', 'lossless']],
    [
      'master',
      { jymaster: '128', exhigh: '320' },
      320000,
      ['jymaster', 'sky', 'hires', 'lossless', 'exhigh']
    ],
    ['hires', { hires: 'hires', jymaster: 'jymaster' }, 'hires', ['hires']],
    ['atmosphere', { sky: 'sky', jymaster: 'jymaster' }, 'atmosphere', ['sky']],
    [999000, { lossless: '128', exhigh: '320' }, 320000, ['lossless', 'exhigh']],
    [128000, { standard: '128', jymaster: 'jymaster' }, 128000, ['standard']]
  ] as const)(
    purpose + ' selects the best verified fallback for %s (%j)',
    async (preferred, offers, best, order) => {
      const seen = netEase(offers)
      const t = song()
      const response = await stream(t, null, signal(), preferred, purpose, true)
      expect(deliveredLevel(qualityLabel(t, response))).toBe(best)
      expect(seen).toEqual(order)
      expect(response.bodyUsed).toBe(false)
      await response.body?.cancel()
    }
  )
  it(purpose + ' stops at an explicit preview and never opens a different tier', async () => {
    const seen = netEase({ jymaster: 'trial', hires: 'hires' })
    await expect(stream(song(), null, signal(), 'master', purpose)).rejects.toThrow(NotAvailable)
    expect(seen).toEqual(['jymaster'])
    expect(fetch).not.toHaveBeenCalled()
  })
}

// 真实接口在外层成功时可能只给全景声返回 404。保留其他档位的授权校验。
const missingSky = { id: 52, code: 404, url: null, fee: 0, br: 0, size: 0 }

it.each(['play', 'download'] as const)(
  'continues on an empty NetEase sky rendition for %s',
  async (purpose) => {
    const seen = netEase({ jymaster: '128', exhigh: '320' })
    vi.mocked(netease.ncEapi).mockResolvedValueOnce({ code: 200, data: [missingSky] })
    const t = song()
    const r = await stream(t, null, signal(), 'atmosphere', purpose)
    expect(deliveredLevel(qualityLabel(t, r))).toBe(320000)
    expect(seen).toEqual(['jymaster', 'hires', 'lossless', 'exhigh'])
    await r.body?.cancel()
  }
)

it.each([
  { id: 53 },
  { fee: 1 },
  { needLogin: true },
  { freeTrialInfo: { end: 1 } },
  { code: -110 },
  { is_pay: 1 },
  { size: 90000 },
  { url: 'https://cdn.music.126.net/blocked.mp3' }
])('never treats a refusal or different recording as a missing sky file (%j)', async (patch) => {
  const seen = netEase({ jymaster: '320' })
  vi.mocked(netease.ncEapi).mockResolvedValueOnce({ code: 200, data: [{ ...missingSky, ...patch }] })
  await expect(stream(song(), null, signal(), 'atmosphere', 'play')).rejects.toThrow(NotAvailable)
  expect(seen).toEqual([])
  expect(fetch).not.toHaveBeenCalled()
})

it.each([
  ['MG', null, 'bytes 0-63999/64000', true],
  ['MG', 'bytes=0-', 'bytes 0-63999/64000', true],
  ['MG', 'bytes=64-', 'bytes 0-63999/64000', false],
  ['MG', null, 'bytes 0-63999/64001', false],
  ['MG', null, 'bytes 1-64000/64001', false],
  ['MG', null, 'bytes 0-63998/63999', false],
  ['NC', null, 'bytes 0-63999/64000', false]
] as const)(
  'checks a redundant range on a full %s response (%s, %s)',
  async (source, range, span, valid) => {
    const bytes = new Uint8Array(64000)
    bytes.set(Buffer.from('ID3'))
    vi.stubGlobal(
      'fetch',
      async () =>
        new Response(bytes, {
          headers: { 'content-type': 'audio/mpeg', 'content-range': span, 'content-length': '64000' }
        })
    )
    const url = source === 'MG' ? 'https://cdn.migu.cn/audio.mp3' : 'https://cdn.music.126.net/audio.mp3'
    const t = song(source)
    const media = openMedia(t, range, signal(), { url, format: 'mp3' })
    if (!valid) {
      await expect(media).rejects.toThrow('incomplete')
      return
    }
    const response = await media
    expect(response.status).toBe(200)
    expect(response.headers.get('content-range')).toBeNull()
    expect(deliveredLevel(qualityLabel(t, response))).toBe(128000)
    expect((await response.bytes()).length).toBe(64000)
  }
)

it('keeps the highest fallback across equal matches, even above Hi-Res', async () => {
  const atmosphere = song('KG'),
    master = song('NC')
  expect(
    await choosePlayback([atmosphere, master], 'hires', signal(), async (t) =>
      t === master ? 'FLAC · Master' : 'M4A · Atmosphere'
    )
  ).toBe(master)
})

it('pins the request that delivered the best fallback after a silent downgrade', async () => {
  const t = song()
  const choice = await chooseRendition(
    [t],
    'master',
    signal(),
    async (_, __, level) => (level === 999000 ? 'FLAC' : 'MP3 · ≈128 kbps'),
    false
  )
  expect(choice).toEqual({ track: t, request: 999000 })
})

it('checks Migu SQ and HQ before PQ on a missing enhanced tier', async () => {
  const rates: string[] = []
  vi.stubGlobal('fetch', async (input: string) => {
    const url = new URL(input)
    if (url.pathname.includes('resourceinfo'))
      return Response.json({ resource: [{ copyrightId: '52', contentId: '123' }] })
    const rate = url.searchParams.get('toneFlag')!
    rates.push(rate)
    return Response.json({
      code: '000000',
      data:
        rate === 'ZQ' || rate === 'SQ'
          ? {}
          : {
              song: { copyrightId: '52', duration: 4 },
              url: 'https://cdn.migu.cn/' + rate + '.mp3'
            }
    })
  })
  expect(await resolveMedia(song('MG'), signal(), 'master', 'download')).toContain('/HQ.mp3')
  expect(rates).toEqual(['ZQ', 'SQ', 'HQ'])
})

it('checks QQ enhanced versions before ordinary lossless or a default address', async () => {
  const files: string[] = []
  const t = song('QQ')
  Object.assign(t.remote!, { mediaMid: 'sample' })
  vi.stubGlobal('fetch', async (_: string, init: RequestInit) => {
    const file = JSON.parse(String(init.body)).req.param.filename?.[0]
    files.push(file)
    return Response.json({
      code: 0,
      req: {
        code: 0,
        data: {
          sip: ['https://dl.stream.qqmusic.qq.com/'],
          midurlinfo: [{ songmid: '52', purl: file === 'RS01sample.flac' ? file : '' }]
        }
      }
    })
  })
  expect(await resolveMedia(t, signal(), 'master', 'play')).toContain('RS01sample.flac')
  expect(files).toEqual(['AI00sample.flac', 'Q000sample.flac', 'RS01sample.flac'])
})

it.each(['play', 'download'] as const)(
  'reopens the winning request for %s ranges after the URL expires',
  async (purpose) => {
    const t = song()
    const transfer = {}
    const seen = netEase({ jymaster: '128', sky: '128', hires: 'hires' })
    const open = (range: string | null) =>
      stream(
        t,
        range,
        signal(),
        'master',
        purpose,
        true,
        false,
        purpose === 'download' && range ? '"file"' : undefined,
        transfer
      )
    const first = await open(null)
    await first.body?.cancel()
    expect(seen).toEqual(['jymaster', 'sky', 'hires'])
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 70000)
    const part = await open('bytes=16-')
    expect(part.status).toBe(206)
    expect(seen).toEqual(['jymaster', 'sky', 'hires', 'hires'])
    expect((await part.bytes()).length).toBe(48)
  }
)

it('keeps a working lower tier when every other address is missing', async () => {
  const t = song()
  const seen = netEase({ jymaster: '128' })
  const result = await stream(t, null, signal(), 'master', 'play')
  expect(seen).toEqual(['jymaster', 'sky', 'hires', 'lossless', 'exhigh'])
  expect(deliveredLevel(qualityLabel(t, result))).toBe(128000)
  expect((await result.bytes()).length).toBe(64000)
})

it('never lets a menu probe overwrite the preference cache or reuse its chosen fallback', async () => {
  const t = song()
  const seen = netEase({ jymaster: '128', sky: 'sky' })
  for (const [mode, expected] of [
    [true, 'atmosphere'],
    ['probe', 128000],
    [true, 'atmosphere']
  ] as const) {
    const result = await stream(t, null, signal(), 'master', 'play', mode)
    expect(deliveredLevel(qualityLabel(t, result))).toBe(expected)
    await result.body?.cancel()
  }
  expect(seen).toEqual(['jymaster', 'sky', 'jymaster'])
})

function audio(size: number) {
  return new Response(new Uint8Array(size), {
    headers: {
      'content-type': 'audio/mpeg',
      'content-length': String(size)
    }
  })
}

it('keeps a 128 kbps fallback over 64 kbps even when both share the same badge', async () => {
  const t = song('KW')
  const low = audio(32000)
  const high = audio(64000)
  const best = await selectAudioStream(t, 'master', signal(), async (level) => {
    if (level === 'hires') return { response: low }
    if (level === 128000) return { response: high }
    return { response: audio(32000) }
  })
  expect(best.response).toBe(high)
  expect(low.bodyUsed).toBe(true)
  await high.body?.cancel()
  const choice = await chooseRendition(
    [t],
    'master',
    signal(),
    async (_, __, level) => (level === 128000 ? 'MP3 · ≈128 kbps' : 'MP3 · ≈64 kbps'),
    false
  )
  expect(choice).toEqual({ track: t, request: 128000 })
})

it('compares an enhanced fallback by rate only within the same lossy format', async () => {
  const first = song('NC'),
    second = song('QS')
  const pick = (a: string, b: string) =>
    choosePlayback([first, second], 'master', signal(), async (t) => (t === first ? a : b))
  expect(await pick('M4A · ≈193 kbps', 'M4A · ≈258 kbps')).toBe(second)
  expect(await pick('M4A · ≈193 kbps', 'MP3 · ≈258 kbps')).toBe(first)
  expect(await pick('FLAC · ≈600 kbps', 'FLAC · ≈940 kbps')).toBe(first)
})

it('times out only the pending probe, leaving the best file readable', async () => {
  vi.useFakeTimers()
  const low = audio(64000)
  const high = audio(160000)
  let winner: AbortSignal | undefined
  const pending = selectAudioStream(
    song(),
    'master',
    new AbortController().signal,
    async (level, attempt) => {
      if (level === 'master') return { response: low }
      if (level === 'atmosphere') {
        winner = attempt
        return { response: high }
      }
      return new Promise<{ response: Response }>((_, reject) => {
        attempt.addEventListener('abort', () => reject(attempt.reason), { once: true })
      })
    }
  )
  await vi.advanceTimersByTimeAsync(3500)
  expect((await pending).response).toBe(high)
  expect(winner?.aborted).toBe(false)
  expect(low.bodyUsed).toBe(true)
  expect((await high.bytes()).length).toBe(160000)
})

it('disposes of both bodies if the user cancels during quality selection', async () => {
  const controller = new AbortController()
  const first = audio(64000),
    next = audio(160000)
  await expect(
    selectAudioStream(song(), 'master', controller.signal, async (level) => {
      if (level === 'master') return { response: first }
      controller.abort()
      return { response: next }
    })
  ).rejects.toHaveProperty('name', 'AbortError')
  expect(first.bodyUsed && next.bodyUsed).toBe(true)
})

it('can improve LQ without reaching master, but cannot interrupt a better playing version', async () => {
  const track = song()
  const upgrade = (current: string) =>
    chooseRendition(
      [track],
      'master',
      signal(),
      async (_, __, level) => (level === 999000 ? 'FLAC' : 'MP3 · ≈128 kbps'),
      true,
      current
    )
  expect(await upgrade('MP3 · ≈128 kbps')).toEqual({ track, request: 999000 })
  expect(await upgrade('FLAC · Hi-Res')).toBeUndefined()
  expect(await upgrade('FLAC')).toBeUndefined()
  expect(await upgrade('MP3')).toBeUndefined()
})

it('matches Kugou tiers to a supplied hash instead of sending the base file as high resolution', async () => {
  const track = song('KG')
  const hash = 'aa'.repeat(16),
    hqHash = 'bb'.repeat(16),
    sqHash = 'cc'.repeat(16),
    hrHash = 'dd'.repeat(16)
  Object.assign(track.remote!, { hash, hqHash, sqHash })
  const query = () => musicQuery(track, 'atmosphere', { kg: ['128k', 'flac24bit', 'flac', '320k'] })?.info
  expect(query()).toMatchObject({ type: 'flac', musicInfo: { hash: sqHash } })
  const seen: string[] = []
  vi.stubGlobal('fetch', async (input: string) => {
    const id = new URL(input).searchParams.get('hash')!
    seen.push(id)
    return Response.json({
      status: 1,
      priv_status: 1,
      hash: id,
      time_length: 4,
      url: 'https://cdn.kugou.com/test.flac'
    })
  })
  for (const preferred of ['master', 'atmosphere', 'hires'] as const) {
    const request = musicdlLinks(track, preferred, 'download', signal(), false)
    expect((await request.next()).value).toContain('test.flac')
    if (preferred === 'master') Object.assign(track.remote!, { hrHash })
    else Object.assign(track.remote!, { hrHash: undefined, sqHash: undefined })
  }
  expect(seen).toEqual([sqHash, hrHash, hqHash])
  expect(query()).toMatchObject({ type: '320k', musicInfo: { hash: hqHash } })
})

it('checks the remaining same-recording tiers after an explicitly empty reply, not a denial', async () => {
  const t = song()
  const calls: unknown[] = []
  const choose = (denied: boolean) =>
    chooseRendition(
      [t],
      'master',
      signal(),
      async (_, __, level) => {
        calls.push(level)
        if (denied) throw new NotAvailable('preview')
        return level === 'hires' ? 'HiRES' : undefined
      },
      false
    )
  expect(await choose(false)).toEqual({ track: t, request: 'hires' })
  expect(calls).toEqual(['master', 'atmosphere', 'hires'])
  calls.length = 0
  expect(await choose(true)).toBeUndefined()
  expect(calls).toEqual(['master'])
})

it('starts on the best supported tier when the provider lacks Atmosphere', async () => {
  const t = song('KW')
  const probe = vi.fn(async () => 'Hi-Res')
  expect(await chooseRendition([t], 'atmosphere', signal(), probe, false)).toEqual({
    track: t,
    request: 'hires'
  })
  expect(probe).toHaveBeenCalledOnce()
})

it('does not reuse a downgraded Kuwo playback address as the final download', async () => {
  const t = song('KW')
  const rates: string[] = []
  let download = false
  vi.stubGlobal('fetch', async (input: string) => {
    const url = new URL(input)
    if (url.hostname === 'mobi.kuwo.cn') {
      rates.push(url.searchParams.get('br')!)
      return Response.json({
        code: 200,
        data: {
          rid: '52',
          duration: 4,
          url: 'https://cdn.kuwo.cn/' + (download ? 'high.flac' : 'low.mp3')
        }
      })
    }
    if (url.pathname.endsWith('.flac'))
      return new Response(flacPrefix(4, 96000, 24), { headers: { 'content-type': 'audio/flac' } })
    const bytes = new Uint8Array(64000)
    bytes.set(Buffer.from('ID3'))
    return new Response(bytes, { headers: { 'content-type': 'audio/mpeg', 'content-length': '64000' } })
  })
  const first = await stream(t, null, signal(), 'master', 'play', true)
  expect(deliveredLevel(qualityLabel(t, first))).toBe(128000)
  await first.body?.cancel()
  expect(rates).toEqual(['4000kflac', '2000kflac', '320kmp3'])
  download = true
  const file = await stream(t, null, signal(), 'master', 'download')
  expect(deliveredLevel(qualityLabel(t, file))).toBe('hires')
  expect(rates.slice(3)).toEqual(['4000kflac'])
  await file.body?.cancel()
})

it.each(['超清母带', '至臻母带', 'jymaster', '全景声', '至臻全景声', 'HiRES', 'SQ', 'HQ', 'LQ'])(
  'recognizes an explicit quality label %s',
  (name) => {
    expect(deliveredLevel(name)).toBe(
      /母带|master/.test(name)
        ? 'master'
        : name.includes('全景声')
          ? 'atmosphere'
          : name === 'HiRES'
            ? 'hires'
            : name === 'SQ'
              ? 999000
              : name === 'HQ'
                ? 320000
                : 128000
    )
  }
)
