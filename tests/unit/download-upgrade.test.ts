import { afterEach, expect, it, vi } from 'vitest'
import { rememberDelivery } from '../../src/services/media/mediaInspection'
import { defaults, type Local } from '../../src/shared/model'
import { songChannels } from '../../src/shared/sources'
import { audioLevels } from '../../src/shared/quality'
import {
  improveDownload,
  missedPlayback,
  type DownloadUpgrade
} from '../../src/main/downloads/downloadUpgrade'
import { alternativeBatches } from '../../src/services/online'
import { expectedDuration } from '../../src/services/media/responseStream'
import { stream } from '../../src/services/media/onlineStream'

vi.mock('../../src/services/online', async (original) => ({
  ...(await original<typeof import('../../src/services/online')>()),
  alternativeBatches: vi.fn()
}))
vi.mock('../../src/services/media/responseStream', async original => ({
  ...(await original<typeof import('../../src/services/media/responseStream')>()),
  expectedDuration: vi.fn()
}))
vi.mock('../../src/services/media/onlineStream', async original => ({
  ...(await original<typeof import('../../src/services/media/onlineStream')>()),
  stream: vi.fn()
}))

const track = (source: string) =>
  ({
    source,
    id: source + '-1',
    title: 'Test',
    artist: 'Artist',
    album: 'Album',
    duration: 4,
    format: source,
    remote: { id: '1' }
  }) as Local
const prefs = { ...defaults, downloadQuality: 999000 as const }
const audio = (flac = false, bytes = 64000) =>
  new Response(new Uint8Array(bytes), {
    headers: { 'content-type': flac ? 'audio/flac' : 'audio/mpeg', 'content-length': String(bytes) }
  })
afterEach(() => vi.resetAllMocks())

it.each(audioLevels.flatMap(play => audioLevels.map(download => [play, download] as const)))(
  '播放偏好 %s 与下载偏好 %s 分开申请，只按实际下载结果选档', async (playQuality, downloadQuality) => {
    const playing = playQuality === 128000 ? undefined : track('NC')
    const reference = track('KG')
    const plan: DownloadUpgrade = {
      reference, playing, playbackQuality: playing ? 'MP3 · ≈320 kbps' : 'MP3 · ≈128 kbps',
      peers: [track('NC')]
    }
    const original = audio()
    const high = audio(false, 160000)
    vi.mocked(stream).mockResolvedValueOnce(high)
    const selected = await improveDownload(original, plan, { ...prefs, playQuality, downloadQuality },
      new AbortController().signal, () => {})
    const upgrade = downloadQuality !== 128000
    expect(selected).toBe(upgrade ? high : original)
    expect(vi.mocked(stream).mock.calls.map(([, range, , tier, purpose, reuse]) =>
      [range, tier, purpose, reuse])).toEqual(upgrade ? [[null, downloadQuality, 'download', false]] : [])
    expect(plan.usedLevel).toBe(upgrade ? downloadQuality : undefined)
    await selected.body?.cancel()
  }
)

it('checks permitted exact matches if the playing alternative only offers a playback stream', async () => {
  const plan: DownloadUpgrade = {
    reference: track('QS'),
    playing: track('KW')
  }
  const first = audio()
  const better = audio(false, 160000)
  const lossless = audio(true)
  vi.mocked(alternativeBatches).mockImplementation(async function* () {
    yield [
      track('KW'),
      track('QS'),
      { ...track('FA'), duration: 7 },
      { ...track('GG'), album: 'Other' },
      { ...track('FS'), title: 'Test (Live)' },
      track('KG'),
      track('QQ'),
      track('MG'),
      { ...track('NC'), duration: 4.113 }
    ]
  })
  vi.mocked(stream)
    .mockRejectedValueOnce(Error('HTTP 403'))
    .mockResolvedValueOnce(better)
    .mockRejectedValueOnce(Error('HTTP 403'))
    .mockResolvedValueOnce(audio())
    .mockResolvedValueOnce(lossless)
  const selected = await improveDownload(first, plan, prefs, new AbortController().signal, () => {})
  expect(selected).toBe(lossless)
  expect(plan.used?.source).toBe('NC')
  expect(stream).toHaveBeenCalledTimes(5)
  expect(
    vi
      .mocked(stream)
      .mock.calls.map(([track, range, , tier, purpose]) => [track.source, range, tier, purpose])
  ).toEqual(['KW', 'KG', 'QQ', 'MG', 'NC'].map((source) => [source, null, 999000, 'download']))
  expect(first.bodyUsed).toBe(true)
  expect(better.bodyUsed).toBe(true)
  expect(lossless.bodyUsed).toBe(false)
})

it.each(['denied', 'no match', 'unavailable'] as const)(
  'keeps an authorized original when alternatives are %s',
  async (variant) => {
    const plan: DownloadUpgrade = { reference: track('QS'), playing: track('KW') }
    const first = audio()
    vi.mocked(stream).mockRejectedValue(Error('HTTP 403'))
    vi.mocked(alternativeBatches).mockImplementation(async function* () {
      if (variant === 'unavailable') throw Error('offline')
      yield variant === 'no match' ? [] : [track('NC')]
    })
    expect(await improveDownload(first, plan, prefs, new AbortController().signal, () => {})).toBe(first)
    expect(plan.used).toBeUndefined()
    expect(first.bodyUsed).toBe(false)
  }
)

it('does not turn a cancellation into a successful transfer', async () => {
  const control = new AbortController()
  const plan = { reference: track('NC') }
  vi.mocked(alternativeBatches).mockImplementation(async function* () {
    control.abort()
    yield [track('KW')]
  })
  await expect(improveDownload(audio(), plan, prefs, control.signal, () => {})).rejects.toHaveProperty(
    'name',
    'AbortError'
  )
  expect(stream).not.toHaveBeenCalled()
})

it('uses the requested download level with no playback or cached choice', async () => {
  const plan: DownloadUpgrade = { reference: track('NC') }
  vi.mocked(alternativeBatches).mockImplementation(async function* () {
    yield [track('KG'), track('KW')]
  })
  const lossless = audio(true)
  vi.mocked(stream).mockResolvedValueOnce(audio(false, 160000)).mockResolvedValueOnce(lossless)
  expect(await improveDownload(audio(), plan, prefs, new AbortController().signal, () => {})).toBe(lossless)
  expect(plan.used?.source).toBe('KW')
  expect(stream).toHaveBeenCalledTimes(2)
})

it('skips lookup for sufficient quality, unknown format or incomplete recording evidence', async () => {
  for (const [first, ref] of [
    [audio(true), track('NC')],
    [new Response('unknown'), track('NC')],
    [audio(), { ...track('NC'), album: '' }],
    [audio(), { ...track('NC'), duration: 0 }]
  ] as const) {
    expect(
      await improveDownload(first, { reference: ref }, prefs, new AbortController().signal, () => {})
    ).toBe(first)
  }
  expect(alternativeBatches).not.toHaveBeenCalled()
})

it('compares tiers, respecting intentional lower quality and unknown bitrates', () => {
  expect(missedPlayback('MP3 · ≈128 kbps', 999000, 'MP3 · ≈320 kbps')).toBe(true)
  expect(missedPlayback('MP3 · ≈128 kbps', 128000, 'FLAC')).toBe(false)
  expect(missedPlayback('MP3', 999000, 'FLAC')).toBe(false)
  expect(missedPlayback('FLAC · ≈803 kbps', 999000, 'FLAC · ≈804 kbps')).toBe(false)
  expect(missedPlayback('FLAC · ≈803 kbps', 999000, 'FLAC · Hi-Res')).toBe(false)
})

it('checks the rest of a download batch after the first downloadable match is lossy', async () => {
  const plan: DownloadUpgrade = {
    reference: track('QQ'),
    candidate: track('KG'),
    peers: [track('KG'), track('KW'), track('NC')],
    tried: new Set(['KW-1', 'KG-1'])
  }
  const original = audio()
  const lossless = audio(true)
  vi.mocked(stream).mockResolvedValueOnce(lossless)
  const result = await improveDownload(original, plan, prefs, new AbortController().signal, () => {})
  expect(result).toBe(lossless)
  expect(plan.used?.source).toBe('NC')
  expect(alternativeBatches).not.toHaveBeenCalled()
  expect(stream).toHaveBeenCalledTimes(1)
  expect(vi.mocked(stream).mock.calls[0][0].source).toBe('NC')
})

it('continues a lossy fallback upgrade beyond the first batch without re-probing rejected copies', async () => {
  const plan: DownloadUpgrade = {
    reference: track('QQ'),
    candidate: track('KG'),
    peers: [track('KG'), track('KW')],
    continueSearch: true
  }
  const first = audio()
  const lossless = audio(true)
  vi.mocked(alternativeBatches).mockImplementation(async function* () {
    yield [track('KG'), track('KW'), { ...track('MG'), album: 'Remaster' }]
    yield [track('NC')]
  })
  vi.mocked(stream).mockRejectedValueOnce(Error('HTTP 403')).mockResolvedValueOnce(lossless)
  const selected = await improveDownload(first, plan, prefs, new AbortController().signal, () => {})
  expect(selected).toBe(lossless)
  expect(first.bodyUsed).toBe(true)
  expect(plan.used?.source).toBe('NC')
  expect(vi.mocked(stream).mock.calls.map(([t]) => t.source)).toEqual(['KW', 'NC'])
})

it('keeps checking exact recordings when the first search only returns a different release', async () => {
  const plan: DownloadUpgrade = { reference: track('QS') }
  const better = audio(true)
  vi.mocked(alternativeBatches).mockImplementation(async function* () {
    yield [{ ...track('KW'), album: 'Live' }]
    yield [track('NC')]
  })
  vi.mocked(stream).mockResolvedValueOnce(better)
  expect(await improveDownload(audio(), plan, prefs, new AbortController().signal, () => {})).toBe(better)
  expect(plan.used?.source).toBe('NC')
})

it('uses a verified duration for unplayed catalogue entries without writing back to the track', async () => {
  const ref = { ...track('QQ'), duration: 0 }
  const plan: DownloadUpgrade = { reference: ref }
  vi.mocked(expectedDuration).mockReturnValueOnce(4)
  vi.mocked(alternativeBatches).mockImplementation(async function* () {
    yield [track('KG')]
  })
  const lossless = audio(true)
  vi.mocked(stream).mockResolvedValueOnce(lossless)
  const selected = await improveDownload(audio(), plan, prefs, new AbortController().signal, () => {})
  expect(selected).toBe(lossless)
  expect(ref.duration).toBe(0)
  expect(plan.used?.source).toBe('KG')
})

it('selects the best available enhanced download from independent authorized copies', async () => {
  const plan: DownloadUpgrade = { reference: track('QS'), peers: [track('KG'), track('QQ'), track('NC')] }
  const first = audio()
  const atmosphere = rememberDelivery(audio(true), {}, 'Atmosphere')
  const master = rememberDelivery(audio(true), {}, 'Master')
  const lower = audio(true)
  vi.mocked(stream)
    .mockResolvedValueOnce(atmosphere)
    .mockResolvedValueOnce(master)
    .mockResolvedValueOnce(lower)
  const selected = await improveDownload(
    first,
    plan,
    { ...prefs, downloadQuality: 'hires' },
    new AbortController().signal,
    () => {}
  )
  expect(selected).toBe(master)
  expect(plan.used?.source).toBe('QQ')
  expect([first, atmosphere, lower].every((r) => r.bodyUsed)).toBe(true)
  expect(master.bodyUsed).toBe(false)
})

it('only trades an MP3 without a reported length for a verified lossless file', async () => {
  const first = new Response('ID3', { headers: { 'content-type': 'audio/mpeg' } })
  const plan: DownloadUpgrade = { reference: track('QQ') }
  vi.mocked(alternativeBatches).mockImplementation(async function* () {
    yield [track('KG'), track('NC')]
  })
  const lossless = audio(true)
  vi.mocked(stream).mockResolvedValueOnce(audio(false, 160000)).mockResolvedValueOnce(lossless)
  const result = await improveDownload(first, plan, prefs, new AbortController().signal, () => {})
  expect(result).toBe(lossless)
  expect(plan.used?.source).toBe('NC')
})

it('播放来源只在单独请求 HQ 时交付 HQ，下载应重新核验该档下载许可', async () => {
  const playing = track('NC')
  const plan: DownloadUpgrade = {
    reference: track('KG'), playing, playbackQuality: 'MP3 · ≈320 kbps', peers: []
  }
  const hq = audio(false, 160000)
  vi.mocked(stream).mockImplementation(async (_, __, ___, level) => level === 320000 ? hq : audio())
  const selected = await improveDownload(audio(), plan, prefs, new AbortController().signal, () => {})
  expect(selected).toBe(hq)
  expect(plan.used).toBe(playing)
  expect(vi.mocked(stream).mock.calls.map(([, , , tier, purpose]) => [tier, purpose]))
    .toEqual([[999000, 'download'], [320000, 'download']])
})

it.each(songChannels)('%s 的同版 HQ 仅在下载单独获准时胜出，拒绝后停止该来源', async source => {
  const playing = track(source)
  const reference = track(source === 'NC' ? 'KG' : 'NC')
  const plan: DownloadUpgrade = {
    reference, playing, playbackQuality: 'MP3 · ≈320 kbps',
    peers: [{ ...playing, id: playing.id + '-other', remote: { id: '2' } }]
  }
  const original = audio()
  vi.mocked(stream).mockRejectedValueOnce(Error('HTTP 403'))
  expect(await improveDownload(original, plan, prefs, new AbortController().signal, () => {})).toBe(original)
  expect(stream).toHaveBeenCalledTimes(1)
  expect(plan.used).toBeUndefined()
  const high = audio(false, 160000)
  vi.mocked(stream).mockResolvedValueOnce(high).mockResolvedValueOnce(audio())
  expect(await improveDownload(original, plan, prefs, new AbortController().signal, () => {})).toBe(high)
  expect(plan.used).toBe(playing)
  expect(vi.mocked(stream).mock.calls.every(call => call[4] === 'download')).toBe(true)
  await high.body?.cancel()
})

it('同平台有多条精确录音时只去掉已核验的编号', async () => {
  const playing = track('NC')
  const peer = { ...playing, id: 'NC-2', remote: { id: '2' } }
  const plan: DownloadUpgrade = { reference: track('KG'), playing, peers: [playing, peer] }
  const hq = audio(false, 160000)
  vi.mocked(stream).mockImplementation(async t => t.id === peer.id ? hq : audio())
  expect(await improveDownload(audio(), plan, prefs, new AbortController().signal, () => {})).toBe(hq)
  expect(plan.used).toBe(peer)
  expect(stream).toHaveBeenCalledTimes(2)
})

it('同版下载不会让前几个慢源用完所有候选的时间', async () => {
  vi.useFakeTimers()
  try {
    const peer = track('NC')
    const plan: DownloadUpgrade = {
      reference: track('KG'), peers: [track('KW'), track('MG'), track('QQ'), peer]
    }
    const hq = audio(false, 160000)
    let active = 0, peak = 0
    let winner: AbortSignal | undefined
    vi.mocked(stream).mockImplementation(async (t, _, attempt) => {
      if (t === peer) {
        winner = attempt
        return hq
      }
      active++
      peak = Math.max(peak, active)
      try {
        return await new Promise<Response>((_, reject) => {
          attempt.addEventListener('abort', () => reject(attempt.reason), { once: true })
        })
      } finally {
        active--
      }
    })
    const result = improveDownload(audio(), plan, prefs, new AbortController().signal, () => {})
    await vi.advanceTimersByTimeAsync(16000)
    expect(await result).toBe(hq)
    expect(peak).toBe(2)
    expect(active).toBe(0)
    expect(winner?.aborted).toBe(false)
    expect((await hq.bytes()).length).toBe(160000)
  } finally {
    vi.useRealTimers()
  }
})
