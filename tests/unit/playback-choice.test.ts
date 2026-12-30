import { afterEach, expect, it, vi } from 'vitest'
import { belowPreference, choosePlayback, chooseRendition } from '../../src/core/playbackChoice'
import { sameRecording } from '../../src/core/match'
import { alternativeBatches, alternatives, decodeSongs } from '../../src/services/online'
import * as mg from '../../src/services/catalogue/miguInfo'
import * as providers from '../../src/services/providers'
import * as search from '../../src/services/search/searchApi'
import { remoteTrack } from '../../src/services/media/remote'
import { audioLevels, preferredAudio } from '../../src/shared/quality'
import { songChannels } from '../../src/shared/sources'
import { isPlaybackExcerpt } from '../../src/shared/access'
import type { Local } from '../../src/shared/model'

const song = (source: string, flags = {}, id = '21') => {
  const track = remoteTrack(source, id, '风', '林晓', '四季', 180)[0]
  Object.assign(track.remote!, flags)
  return track
}
const signal = () => AbortSignal.timeout(5000)
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

const labels = [
  'MP3 · ≈128 kbps',
  'AAC · ≈192 kbps',
  'MP3 · ≈320 kbps',
  'FLAC · ≈829 kbps',
  'FLAC · Hi-Res · ≈2067 kbps',
  'M4A · Atmosphere',
  'FLAC · Master'
]
it.each(audioLevels)(
  'prefers delivered %s within one match score even when catalogue marks disagree',
  async (level) => {
    const a = song('KG', { qualityType: 0 }),
      b = song('KW', { qualityType: 4 })
    const target = audioLevels.indexOf(level)
    const result = await choosePlayback(
      [a, b],
      level,
      signal(),
      async (t) => labels[t === a ? (target + 1) % labels.length : target]
    )
    expect(result).toBe(b)
  }
)
it('schedules capable catalogues first and keeps the closest working downgrade', async () => {
  const std = song('QI', { qualityType: 4 }),
    unknown = song('ME'),
    sq = song('QQ', { qualityType: 1 }),
    hr = song('NC', { qualityType: 0 })
  const order: string[] = []
  const level = preferredAudio({ playQuality: 128000, preferLossless: true })
  const best = await choosePlayback([std, unknown, hr, sq], level, signal(), async (t) => {
    order.push(t.source!)
    if (t === hr) throw Error('unavailable')
    if (t === sq) return 'MP3'
    return t === std ? labels[0] : labels[2]
  })
  expect(order).toEqual(['NC', 'QQ', 'ME', 'QI'])
  expect(best).toBe(unknown)
  expect(await choosePlayback([sq], level, signal(), async () => '')).toBe(sq)
})
it('cancels outstanding probes after a confirmed preferred tier and limits concurrency', async () => {
  const items = [song('KG'), song('KW'), song('MG')]
  const probes: AbortSignal[] = []
  const result = await choosePlayback(items, 999000, signal(), async (item, abort) => {
    probes.push(abort)
    if (item === items[1]) return 'FLAC'
    return new Promise<string>((_, reject) => abort.addEventListener('abort', () => reject(abort.reason)))
  })
  expect(result).toBe(items[1])
  expect(probes).toHaveLength(2)
  expect(probes[0].aborted).toBe(true)
})
it('keeps a playable stream if a peer stalls', async () => {
  vi.useFakeTimers()
  const available = song('MG')
  const choice = choosePlayback([available, song('QQ')], 999000, signal(), async (t, abort) => {
    if (t === available) return labels[2]
    return new Promise<string>((_, reject) => abort.addEventListener('abort', () => reject(abort.reason)))
  })
  await vi.advanceTimersByTimeAsync(2600)
  expect(await choice).toBe(available)
})

it('retains a good NetEase or Kugou hit next to a malformed one, including compact duet credits', () => {
  const [nc] = decodeSongs('NC', {
    result: {
      songs: [
        null,
        { id: 1, name: '风', ar: [{ name: '甲' }, { name: '乙' }], dt: 180000, al: { name: '四季' } }
      ]
    }
  })
  const [kg] = decodeSongs('KG', {
    data: {
      lists: [
        {},
        {
          ID: 23,
          SongName: '风',
          SingerName: '甲/乙',
          SingerId: [4, 6],
          Duration: 180,
          AlbumName: '四季',
          FileHash: 'a'.repeat(32)
        }
      ]
    }
  })
  expect(sameRecording(nc, kg)).toBe(true)
  expect(() => decodeSongs('KG', { data: { lists: [{}] } })).toThrow()
})

function mockHits(hits: Local[]) {
  vi.stubGlobal('fetch', async () => {
    throw Error('offline')
  })
  vi.spyOn(search, 'ncSearch').mockResolvedValue({ songs: [] })
  const query = providers.querySource
  vi.spyOn(providers, 'querySource').mockImplementation(async (key, ...args) =>
    key === 'NC' || key === 'KG' ? query(key, ...args) : hits.filter((t) => t.source === key)
  )
}
it.each([...songChannels, 'FA', 'XM', 'ME', 'LZ', 'BI'])(
  'matches a blocked %s original independently of its trial, login and protection flags',
  async (source) => {
    const original = song(source, { isTrial: 1, needLogin: 1, isDrm: 1 })
    const target = { ...song(source === 'KW' ? 'QQ' : 'KW'), noDownload: true }
    mockHits([song('QI', { isPreview: 1 }), song('QS', { isEncrypted: 1 }), target])
    expect(await alternatives(original, signal())).toEqual([target])
    expect(vi.mocked(providers.querySource).mock.calls.map(([key]) => key)).not.toContain(source)
  }
)
it.each([['ME', 'XM'], ['XM', 'ME']])('matches %s episodes to %s even without release metadata', async (source, peer) => {
  const original = { ...song(source), album: '' }
  const target = { ...song(peer), album: '' }
  mockHits([target, song('KW')])
  expect(await alternatives(original, signal())).toEqual([target])
  expect(vi.mocked(providers.querySource).mock.calls.map(([key]) => key)).toEqual([peer])
})
it('requires the same release and duration when matching a programme to a song', async () => {
  mockHits([{ ...song('KW'), album: '别的节目' }, { ...song('QQ'), duration: 182 }, song('QS')])
  expect(await alternatives(song('ME'), signal())).toEqual([song('QS')])
})
it('retries by title alone without relaxing the recording checks', async () => {
  const original = { ...song('KG'), title: '晴天' }
  const target = { ...song('KW'), title: original.title }
  vi.spyOn(providers, 'querySource').mockImplementation(async (key, text) =>
    key === 'KW' && text === original.title ? [{ ...target, artist: '其他人' }, target] : []
  )
  expect(await alternatives(original, signal())).toEqual([target])
  expect(vi.mocked(providers.querySource).mock.calls.filter(([k]) => k === 'KW').map(([, q]) => q))
    .toEqual(['晴天 林晓', '晴天'])
})
it('leaves live radio and video out of recording searches', async () => {
  mockHits([song('KW')])
  expect(await alternatives(song('XM', {}, 'fm_123'), signal())).toEqual([])
  expect(await alternatives({ ...song('BI'), video: true }, signal())).toEqual([])
  expect(providers.querySource).not.toHaveBeenCalled()
})
it('detects decoded excerpts while allowing duration estimates and unknown lengths', () => {
  expect(isPlaybackExcerpt(236, 60)).toBe(true)
  expect(isPlaybackExcerpt(12, 2)).toBe(true)
  expect(isPlaybackExcerpt(236, 231)).toBe(false)
  expect(isPlaybackExcerpt(0, 20)).toBe(false)
  expect(isPlaybackExcerpt(236, NaN)).toBe(false)
  expect(isPlaybackExcerpt(236, Infinity)).toBe(false)
})
it('includes the same recording for playback and download despite catalogue flags', async () => {
  const original = song('XM', { isPaid: true })
  const alternative = song('QS', { onlyVipPlay: true })
  const live = { ...song('QI', { isVip: true }), title: '风 (live)' }
  mockHits([alternative, live])
  expect((await alternativeBatches(original, signal()).next()).value).toEqual([alternative])
  expect((await alternativeBatches(original, signal(), 'download').next()).value).toEqual([alternative])
})
it('separates match scores before comparing audio and preserves the flat manual list', async () => {
  const low = song('KW', { payPlay: '1111', qualityType: 4 }),
    other = song('MG', { qualityType: 0 }),
    peer = song('QS')
  other.album = '精选'
  mockHits([other, peer, low])
  const orig = song('QQ')
  const batches = alternativeBatches(orig, signal())
  expect((await batches.next()).value).toEqual([low, peer])
  expect((await batches.next()).value).toEqual([other])
  expect(await alternatives(orig, signal(), true)).toEqual([low, peer, other])
  expect((await alternativeBatches(orig, signal(), 'download').next()).value).toEqual([low, peer, other])
})

it('upgrades only a measured downgrade to a verified preferred stream', async () => {
  expect(belowPreference(undefined, 999000)).toBe(false)
  expect(belowPreference('MP3', 999000)).toBe(false)
  expect(belowPreference(labels[2], 999000)).toBe(true)
  expect(belowPreference(labels[3], 999000)).toBe(false)
  expect(belowPreference(labels[4], 999000)).toBe(false)
  expect(belowPreference(labels[3], 'hires')).toBe(true)
  const a = song('KW', { qualityType: 0 }),
    b = song('MG')
  expect(
    await choosePlayback([a, b], 999000, signal(), async (t) => (t === a ? labels[2] : 'MP3'), true)
  ).toBeUndefined()
  expect(
    await choosePlayback([a, b], 999000, signal(), async (t) => (t === a ? labels[2] : labels[4]), true)
  ).toBe(b)
})
it('excludes different albums, edits, credits and missing metadata before an upgrade probe', async () => {
  const matches = song('KW', { payPlay: '1111' })
  matches.duration++
  mockHits([
    matches,
    { ...song('MG'), album: '别的专辑' },
    { ...song('QI'), album: '' },
    { ...song('QS'), duration: 182 },
    { ...song('ME'), duration: 0 },
    { ...song('HF'), artist: '林晓、歌手' },
    { ...song('GG'), title: '风 (Live)' }
  ])
  const groups = alternativeBatches(song('QQ'), signal(), 'upgrade')
  expect((await groups.next()).value).toEqual([matches])
  expect((await groups.next()).done).toBe(true)
})

it.each([180, 182, 0])(
  'resolves a missing Migu duration before requiring an exact match (%i)',
  async (duration) => {
    const candidate = { ...song('MG'), duration: 0 }
    mockHits([candidate])
    const info = vi.spyOn(mg, 'miguInfo').mockResolvedValue({
      copyrightId: candidate.remote!.id,
      songName: candidate.title,
      length: duration
    })
    const batch = await alternativeBatches(song('QQ'), signal(), 'upgrade').next()
    expect(info).toHaveBeenCalledOnce()
    expect(batch.value).toEqual(duration === 180 ? [candidate] : undefined)
  }
)

it('does not use another Migu recording to repair the candidate duration', async () => {
  const candidate = { ...song('MG'), duration: 0 }
  mockHits([candidate])
  vi.spyOn(mg, 'miguInfo').mockResolvedValue({
    copyrightId: 'different',
    songName: candidate.title,
    length: 180
  })
  const batch = await alternativeBatches(song('QQ'), signal(), 'upgrade').next()
  expect(batch.value).toBeUndefined()
  expect(candidate.duration).toBe(0)
})

it.each([...songChannels, 'FA', 'XM', 'ME', 'LZ', 'BI'])(
  'only upgrades %s to an exact, verified lossless peer',
  async (source) => {
    const target = song(source === 'KW' ? 'MG' : 'KW')
    const wrong = { ...song('QI'), album: '演唱会' }
    mockHits([wrong, target])
    const batch = await alternativeBatches(song(source), signal(), 'upgrade').next()
    expect(batch.value).toEqual([target])
    expect(
      await chooseRendition(batch.value!, 999000, signal(), async () => labels[0], true)
    ).toBeUndefined()
    expect(await chooseRendition(batch.value!, 999000, signal(), async () => labels[3], true)).toEqual({
      track: target,
      request: 999000
    })
  }
)
it('keeps exact matches across all switch providers, including ambiguous QQ and Kuwo flags', async () => {
  const extra = [...songChannels, 'ME'].filter((k) => k !== 'KG' && k !== 'NC')
  mockHits(
    extra.map((key) => song(key, key === 'QQ' ? { payPlay: 1 } : key === 'KW' ? { payPlay: '1111' } : {}))
  )
  vi.mocked(search.ncSearch).mockResolvedValue({
    songs: [{ id: 1, name: '风', dt: 180000, artists: [{ name: '林晓' }], album: { name: '四季' }, fee: 1 }]
  })
  vi.stubGlobal('fetch', async (input: string) => {
    if (new URL(input).hostname === 'songsearch.kugou.com')
      return Response.json({
        data: {
          lists: [
            {
              ID: 21,
              SongName: '风',
              SingerName: '林晓',
              AlbumName: '四季',
              Duration: 180,
              FileHash: 'a'.repeat(32),
              Privilege: 10
            }
          ]
        }
      })
    throw Error('offline')
  })
  const matches = await alternativeBatches(song('XM'), signal()).next()
  expect(matches.value?.map((t) => t.source)).toEqual([...songChannels, 'ME'])
})
it('keeps catalogue matches but excludes actual trials and previews', async () => {
  mockHits([
    song('QS', { onlyVipPlay: true }),
    song('QI', { isVip: 1 }),
    song('ME', { payType: 2 }),
    song('QQ', { payPlay: 1, isTrial: true }),
    song('KW', { payPlay: '1111', isPreview: true })
  ])
  expect((await alternatives(song('KG'), signal())).map((t) => t.source).sort()).toEqual(['ME', 'QI', 'QS'])
})

it('checks missing forum lengths, rejects unrelated durations and skips duplicate embeds', async () => {
  const checked: string[] = []
  vi.spyOn(search, 'ncSearch').mockResolvedValue({ songs: [] })
  vi.stubGlobal('fetch', async (input: string) => {
    const u = new URL(input)
    if (u.hostname === 'www.hifiti.net') {
      if (u.pathname === '/search')
        return new Response([1, 2, 3].map((i) => '<a href="/music/' + i + '">林晓《风》</a>').join(''))
      if (u.pathname === '/music/3')
        return new Response('<div class="abc-splayer-player" data-type="kuwo" data-href="21"></div>')
      if (u.pathname.startsWith('/music/'))
        return new Response('<audio src="/track' + u.pathname.slice(-1) + '.mp3"></audio>')
      checked.push(u.pathname)
      const prefix = Buffer.alloc(16384)
      for (let i = 0; i + 4 <= prefix.length; i += 417) prefix.writeUInt32BE(0xfffb9064, i)
      const size = u.pathname === '/track1.mp3' ? 2880000 : 1600000
      return new Response(prefix, {
        status: 206,
        headers: { 'content-type': 'audio/mpeg', 'content-range': 'bytes 0-16383/' + size }
      })
    }
    throw Error('offline')
  })
  const matches = await alternatives(song('KW'), signal())
  expect(checked.sort()).toEqual(['/track1.mp3', '/track2.mp3'])
  expect(matches).toMatchObject([{ source: 'HF', duration: 180, remote: { id: '1' } }])
})

it('compares exact copies despite rounded durations before accepting a lower tier', async () => {
  const rounded = song('KW'),
    low = song('QS')
  rounded.duration += 0.7
  mockHits([low, rounded])
  const group = await alternativeBatches(song('QQ'), signal()).next()
  expect(group.value).toEqual([low, rounded])
  const match = await chooseRendition(
    group.value!,
    999000,
    signal(),
    async (item) => (item === low ? labels[0] : labels[3]),
    false
  )
  expect(match).toEqual({ track: rounded, request: 999000 })
})
it.each([false, true])(
  'pins the exact request delivering lossless after a downgrade (upgrade %s)',
  async (upgrade) => {
    const track = song('KW')
    const seen: unknown[] = []
    const result = await chooseRendition(
      [track],
      999000,
      signal(),
      async (_, __, request) => {
        seen.push(request)
        return request === 'hires' ? labels[3] : labels[0]
      },
      upgrade
    )
    expect(result).toEqual({ track, request: 'hires' })
    expect(seen).toEqual(upgrade ? [999000, 'hires'] : [999000, 320000, 'hires'])
  }
)
it('keeps a verified HQ fallback when SQ is unavailable during upgrade', async () => {
  const track = song('NC')
  const result = await chooseRendition(
    [track],
    999000,
    signal(),
    async (_, __, request) => {
      if (request === 999000) return labels[2]
      throw Error('missing tier')
    },
    true,
    labels[0]
  )
  expect(result).toEqual({ track, request: 999000 })
})
it.each(songChannels)('%s 的 SQ 降为 LQ 时，直接检查 HQ 并保留成功的请求档位', async source => {
  const track = song(source)
  const seen: unknown[] = []
  const result = await chooseRendition([track], 999000, signal(), async (_, __, level) => {
    seen.push(level)
    if (level === 999000) return labels[0]
    if (level === 320000) return labels[2]
    throw Error('缺档')
  }, true, labels[0])
  expect(seen.slice(0, 2)).toEqual([999000, 320000])
  expect(result).toEqual({ track, request: 320000 })
})
it('升级优先接管实测 SQ，同档和未知码率不能触发换源', async () => {
  const hq = song('NC'), sq = song('KW')
  const choice = (peer: string, current: string) =>
    chooseRendition([hq, sq], 999000, signal(), async item => item === hq ? labels[2] : peer, true, current)
  expect(await choice(labels[3], labels[0])).toEqual({ track: sq, request: 999000 })
  expect(await choice('MP3', labels[2])).toBeUndefined()
  expect(await choice(labels[3], 'MP3')).toBeUndefined()
})
it('已有 HQ 时无需等待慢源耗尽预热时间', async () => {
  vi.useFakeTimers()
  const ready = song('QI'), slow = song('QQ')
  const selected = chooseRendition([ready, slow], 999000, signal(), async (track, abort) => {
    if (track === ready) return labels[2]
    return new Promise<string>((_, reject) => abort.addEventListener('abort', () => reject(abort.reason)))
  }, true, labels[0])
  await vi.advanceTimersByTimeAsync(2600)
  expect(await selected).toEqual({ track: ready, request: 999000 })
})
it('never picks a downgrade over a confirmed higher tier', async () => {
  const a = song('QQ'),
    b = song('KW')
  expect(
    await choosePlayback([a, b], 999000, signal(), async (t) => (t === a ? labels[2] : labels[6]))
  ).toBe(b)
})

it('同档返回过快时仍等待探测时限内的更好版本', async () => {
  vi.useFakeTimers()
  const early = song('KG'), better = song('NC')
  const result = chooseRendition([early, better], 999000, signal(), async (track, attempt, level) => {
    if (track === early || level !== 999000) return labels[0]
    return new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => resolve(labels[2]), 2800)
      attempt.addEventListener('abort', () => {
        clearTimeout(timer)
        reject(attempt.reason)
      })
    })
  }, true, labels[0])
  await vi.advanceTimersByTimeAsync(2900)
  expect(await result).toEqual({ track: better, request: 999000 })
})

it.each([false, true])('HQ 降到 LQ 时仍检查汽水明确支持的 MQ，升级开关为 %s', async upgrade => {
  const track = song('QS')
  const probe = vi.fn(async (_: Local, __: AbortSignal, level: unknown) => level === 192000 ? labels[1] : labels[0])
  expect(await chooseRendition([track], 320000, signal(), probe, upgrade, upgrade ? labels[0] : undefined))
    .toEqual({ track, request: 192000 })
  expect(probe.mock.calls.map(call => call[2])).toEqual([320000, 192000])
})

it('音质升级在组合检索无精确结果时按歌名补查，不混入同名版本', async () => {
  const original = { ...song('KG'), title: '测试录音' }
  const copy = { ...song('NC'), title: original.title }
  vi.spyOn(providers, 'querySource').mockImplementation(async (source, text) =>
    source !== 'NC' ? [] : text === original.title
      ? [{ ...copy, album: '重录版', id: 'other' }, copy]
      : [{ ...copy, artist: '其他人' }]
  )
  const groups = alternativeBatches(original, signal(), 'upgrade')
  expect((await groups.next()).value).toEqual([copy])
  expect((await groups.next()).done).toBe(true)
  expect(vi.mocked(providers.querySource).mock.calls.filter(([source]) => source === 'NC').map(([, q]) => q))
    .toEqual(['测试录音 林晓', original.title])
})

it('预加载时增强档故障不能抢先淘汰仍可交付 HQ 的录音', async () => {
  const track = song('KW')
  const chosen = await chooseRendition([track], 999000, signal(), async (_, __, level) => {
    if (level === 999000) return labels[0]
    if (level === 320000) return labels[2]
    throw Error('增强档超时')
  }, false)
  expect(chosen).toEqual({ track, request: 320000 })
})
