import { flacPrefix } from '../helpers/media-header'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { publicInfo } from '../../src/main/library/library'
import { playbackRestricted } from '../../src/shared/access'
import { remoteTrack } from '../../src/services/media/remote'
import { canAttemptPlayback } from '../../src/shared/sources'
import { checkCatalogue } from '../../src/services/media/mediaPolicy'
import { javaLinks } from '../../src/services/integrations/javaResolvers'
import { resolveMedia, NotAvailable } from '../../src/services/media/mediaSources'
import { mediaIssue, preferLosslessStream, qualityLabel, stream } from '../../src/services/online'
import { musicQuery } from '../../src/services/integrations/lx'

vi.mock('electron', () => ({ dialog: {} }))
const signal = new AbortController().signal
const song = (source: 'QQ' | 'KW') => {
  const track = remoteTrack(
    source,
    source === 'QQ' ? 'abc321' : '123',
    'Example',
    'Artist',
    'Album',
    175
  )[0]
  Object.assign(
    track.remote!,
    source === 'QQ' ? { payPlay: 1, payDown: 1, mediaMid: 'asset' } : { payPlay: '1111', payDown: '1111' }
  )
  return track
}
const audio = () => new Response('ID3-test-fixture', { headers: { 'content-type': 'audio/mpeg' } })
const qqUrl = 'https://dl.stream.qqmusic.qq.com/M500asset.mp3'
const kwUrl = 'https://cdn.kuwo.cn/music/test.mp3'
const qqReply = (entry: Record<string, unknown>) =>
  Response.json({
    code: 0,
    req: { code: 0, data: { sip: ['https://dl.stream.qqmusic.qq.com/'], midurlinfo: [entry] } }
  })
afterEach(() => vi.unstubAllGlobals())

describe('Separating song metadata from live media checks', () => {
  it.each([
    ['QI', { isVip: '1' }, false],
    ['QI', { isVip: 1 }, true],
    ['YY', { isVip: 1 }, true],
    ['XM', { isPaid: 'true' }, false],
    ['ME', { needPay: true }, false],
    ['ME', { payType: 2 }, false],
    ['QS', { onlyVipPlay: true }, false]
  ] as const)('ignores stale %s song flags and keeps independent video rules', (source, flags, video) => {
    const t = remoteTrack(source, '123', 'Song', 'Artist', 'Disc', 120)[0]
    Object.assign(t.remote!, flags)
    t.video = video
    const shown = publicInfo(t)
    expect(shown).toMatchObject({ restricted: video, noDownload: video })
    expect(canAttemptPlayback(shown)).toBe(true)
    expect(() => checkCatalogue(t, 'play')).not.toThrow()
    if (video) expect(() => checkCatalogue(t, 'download')).toThrow(NotAvailable)
    else expect(() => checkCatalogue(t, 'download')).not.toThrow()
    for (const blocked of [
      { isDrm: true },
      { isTrial: 1 },
      { freeTrialInfo: {} },
      { previewOnly: 'true' }
    ]) {
      expect(() => checkCatalogue({ ...t, remote: { ...t.remote, ...blocked } }, 'play')).toThrow(
        NotAvailable
      )
    }
    expect(t.remote).toMatchObject(flags)
  })
  it('only opens the XM CDN after current full access is confirmed', async () => {
    const t = remoteTrack('XM', '823', 'Song', 'Artist', 'Disc', 120)[0]
    t.remote!.isPaid = true
    const src = 'https://a.xmcdn.com/test.mp3'
    let info: Record<string, unknown> = {}
    const fetcher = vi.fn(async (input: unknown) =>
      String(input) === src ? audio() : Response.json({ ret: 200, data: { src, trackId: 823, ...info } })
    )
    vi.stubGlobal('fetch', fetcher)
    for (info of [
      { canDownload: 0, isTrial: true },
      { isPaid: true },
      { isPaid: false, trial: 1 },
      { isPaid: false, duration: 15 },
      { isPaid: false, trackId: 1 },
      { isPaid: 'true', payType: 0 }
    ]) {
      await expect(stream(t, null, signal, 128000, 'play', false, true)).rejects.toBeInstanceOf(
        NotAvailable
      )
    }
    expect(fetcher).toHaveBeenCalledTimes(6)
    info = { isPaid: false, duration: 120 }
    expect((await stream(t, null, signal, 128000, 'play', false, true)).ok).toBe(true)
    expect(fetcher).toHaveBeenCalledTimes(8)
    info = { duration: 120, canDownload: false }
    await expect(stream(t, null, signal, 128000, 'download')).rejects.toBeInstanceOf(NotAvailable)
    expect(fetcher).toHaveBeenCalledTimes(9)
  })
})
describe('Checking QQ and Kuwo catalogue playback hints', () => {
  it.each(['QQ', 'KW'] as const)(
    'requests %s for both uses regardless of the saved masks',
    async (source) => {
      const t = song(source)
      expect(playbackRestricted(t)).toBe(false)
      expect(publicInfo(t)).toMatchObject({ restricted: false, noDownload: false })
      const fetcher = vi.fn(async () =>
        source === 'QQ'
          ? qqReply({ songmid: 'abc321', purl: 'M500asset.mp3', canDownload: 0 })
          : Response.json({ code: 200, data: { rid: '123', url: kwUrl, canDownload: 0 } })
      )
      vi.stubGlobal('fetch', fetcher)
      expect(musicQuery(t, 128000, { tx: ['128k'], kw: ['128k'] })?.info.type).toBe('128k')
      await expect(stream(t, null, signal, 128000, 'download')).rejects.toMatchObject({
        detail: 'audio-download'
      })
      expect(fetcher).toHaveBeenCalledTimes(1)
      fetcher.mockClear()
      for (const hard of [{ isTrial: 1 }, { isDrm: 1 }, { isPreview: true }, { freeTrialInfo: {} }]) {
        const blocked = { ...t, remote: { ...t.remote, ...hard } }
        expect(publicInfo(blocked).restricted).toBe(true)
        expect((await javaLinks(blocked, 128000, 'play', signal).next()).done).toBe(true)
      }
      for (const flags of [{ restricted: true }, { video: true }, { path: 'song.mp3' }]) {
        expect((await javaLinks({ ...t, ...flags }, 128000, 'play', signal).next()).done).toBe(true)
      }
      expect(fetcher).not.toHaveBeenCalled()
    }
  )

  it.each([
    [128000, '128kmp3'],
    [320000, '320kmp3'],
    [999000, '2000kflac'],
    ['hires', '4000kflac']
  ] as const)('asks Kuwo for %s and reports the actual downgraded stream', async (quality, rate) => {
    const requests: string[] = []
    vi.stubGlobal('fetch', async (input: string | URL) => {
      const u = new URL(input)
      requests.push(u.hostname)
      if (u.hostname === 'mobi.kuwo.cn') {
        expect(u.searchParams.get('br')).toBe(rate)
        expect(u.searchParams.get('rid')).toBe('123')
        return Response.json({ code: 200, data: { url: kwUrl, bitrate: 128, duration: 175 } })
      }
      return audio()
    })
    const result = await stream(song('KW'), null, signal, quality, 'play', false, true)
    expect(qualityLabel(song('KW'), result)).toBe('MP3')
    expect(await result.text()).toContain('ID3')
    expect(requests).toEqual(['mobi.kuwo.cn', 'cdn.kuwo.cn'])
  })
  it('checks Kuwo lossless despite the catalogue mask and detects FLAC under a wrong MIME', async () => {
    const track = song('KW')
    track.remote!.payPlay = '1100'
    vi.stubGlobal('fetch', async (input: string | URL) => {
      const u = new URL(input)
      if (u.hostname === 'mobi.kuwo.cn') {
        expect(u.searchParams.get('br')).toBe('2000kflac')
        return Response.json({
          code: 200,
          data: { url: 'https://cdn.kuwo.cn/music/test.flac', duration: 175, bitrate: 2000 }
        })
      }
      return new Response(flacPrefix(), { headers: { 'content-type': 'audio/mpeg' } })
    })
    const response = await stream(track, null, signal, 999000, 'play')
    expect(qualityLabel(track, response)).toBe('FLAC')
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(flacPrefix())
  })
  it('rejects Kuwo denials, previews, short clips, mismatches and placeholder audio', async () => {
    for (const flags of [
      { isTrial: 1 },
      { isPreview: 1 },
      { is_pay: 1 },
      { duration: 30 },
      { rid: '999' },
      { url: 'https://cdn.kuwo.cn/n2/73/84/3759149332.mp3' }
    ]) {
      vi.stubGlobal('fetch', async () =>
        Response.json({ code: 200, data: { duration: 175, url: kwUrl, ...flags } })
      )
      await expect(resolveMedia(song('KW'), signal, 320000, 'play')).rejects.toBeInstanceOf(NotAvailable)
    }
  })
  it('accepts a matching full QQ recording from the enabled Java resolver', async () => {
    const calls: string[] = []
    vi.stubGlobal('fetch', async (input: string | URL) => {
      const url = new URL(input)
      calls.push(url.hostname)
      if (url.hostname === 'api.vkeys.cn') {
        expect(url.searchParams.get('mid')).toBe('abc321')
        expect(url.searchParams.get('quality')).toBe('10')
        return Response.json({
          code: 0,
          data: { mid: 'abc321', quality: 10, url: qqUrl.replace('M500asset.mp3', 'F000asset.flac') }
        })
      }
      return new Response(flacPrefix(), { headers: { 'content-type': 'audio/flac' } })
    })
    const response = await stream(song('QQ'), null, signal, 999000, 'play', true, true)
    expect(await response.text()).toContain('fLaC')
    expect(calls).toEqual(['api.vkeys.cn', 'dl.stream.qqmusic.qq.com'])
  })
  it('prefers the native QQ FLAC over a lower resolution from the optional resolver', async () => {
    vi.stubGlobal('fetch', async (input: string | URL, init: RequestInit) => {
      const url = new URL(input)
      if (url.hostname === 'api.vkeys.cn')
        return Response.json({ code: 0, data: { mid: 'abc321', quality: 4, url: qqUrl } })
      if (url.hostname === 'u.y.qq.com') {
        expect(JSON.parse(String(init.body)).req.param.filename).toEqual(['F000asset.flac'])
        return qqReply({ songmid: 'abc321', purl: 'F000asset.flac' })
      }
      return url.pathname.endsWith('.flac')
        ? new Response(flacPrefix(), { headers: { 'content-type': 'audio/flac' } })
        : audio()
    })
    const response = await stream(song('QQ'), null, signal, 999000, 'play', true, true)
    expect(await response.text()).toContain('fLaC')
  })
  it('tries QQ high quality before the default after an empty lossless reply', async () => {
    const requests: string[] = []
    vi.stubGlobal('fetch', async (_: string | URL, init: RequestInit) => {
      const file = JSON.parse(String(init.body)).req.param.filename?.[0]
      requests.push(file)
      return qqReply({ songmid: 'abc321', purl: file === 'M800asset.mp3' ? file : '' })
    })
    expect(await resolveMedia(song('QQ'), signal, 999000, 'play')).toContain('M800asset.mp3')
    expect(requests).toEqual(['F000asset.flac', 'M800asset.mp3'])
  })
  it('tries lower Kuwo tiers on a missing address, but stops on a preview', async () => {
    const track = song('KW')
    track.remote!.payPlay = '1100'
    const rates: string[] = []
    vi.stubGlobal('fetch', async (input: string | URL) => {
      const br = new URL(input).searchParams.get('br')!
      rates.push(br)
      return Response.json({
        code: 200,
        data: br === '2000kflac' ? {} : { url: kwUrl, isPreview: 1, duration: 175 }
      })
    })
    await expect(resolveMedia(track, signal, 999000, 'play')).rejects.toBeInstanceOf(NotAvailable)
    expect(rates).toEqual(['2000kflac', '320kmp3'])
  })
  it('retains the first playable source when the alternative fails or is also lossy', async () => {
    const initial = { response: audio() }
    const fallback = { response: audio() }
    const other = vi.fn(async () => fallback)
    expect(await preferLosslessStream(initial, 320000, signal, other)).toBe(initial)
    expect(other).not.toHaveBeenCalled()
    expect(await preferLosslessStream(initial, 999000, signal, other)).toBe(initial)
    expect(fallback.response.bodyUsed).toBe(true)
    expect(
      await preferLosslessStream(initial, 999000, signal, async () => {
        throw new Error('offline')
      })
    ).toBe(initial)
    expect(await initial.response.text()).toContain('ID3')
  })
  it.each([true, false])(
    'uses QQ native playback on resolver failure or opt-out (enabled %s)',
    async (enabled) => {
      const calls: string[] = []
      vi.stubGlobal('fetch', async (input: string | URL, init: RequestInit) => {
        const url = new URL(input)
        calls.push(url.hostname)
        if (url.hostname === 'api.vkeys.cn') return Response.json({ code: 110001 })
        if (url.hostname === 'u.y.qq.com') {
          const query = JSON.parse(String(init.body))
          expect(query.req.param.filename).toEqual(['M800asset.mp3'])
          return qqReply({ songmid: 'abc321', purl: 'M500asset.mp3' })
        }
        return audio()
      })
      const response = await stream(song('QQ'), null, signal, 320000, 'play', true, enabled)
      expect(await response.text()).toContain('ID3')
      expect(calls).toEqual([
        ...(enabled ? ['api.vkeys.cn'] : []),
        'u.y.qq.com',
        'dl.stream.qqmusic.qq.com'
      ])
    }
  )
  it('reports a Vkeys service code only when the native QQ fallback cannot provide full audio', async () => {
    vi.stubGlobal('fetch', async (input: string | URL) =>
      new URL(input).hostname === 'api.vkeys.cn'
        ? Response.json({ code: 110001, msg: 'private service detail' })
        : qqReply({ purl: '' })
    )
    const failed = await stream(song('QQ'), null, signal, 128000, 'play', true, true).catch(
      (e: unknown) => e
    )
    expect(failed).toBeInstanceOf(NotAvailable)
    expect(mediaIssue(failed, false)).toContain('Vkeys')
    expect(mediaIssue(failed, false)).toContain('110001')
    expect(mediaIssue(failed, true)).not.toContain('private')
    const native = await stream(song('QQ'), null, signal, 128000, 'play', true, false).catch(
      (e: unknown) => e
    )
    expect(mediaIssue(native, false)).not.toContain('Vkeys')
  })
  it('does not accept QQ trial, invalid or unrelated renditions', async () => {
    for (const flags of [
      { errtype: 1 },
      { songmid: 'other' },
      { is_trial: 1 },
      { duration: 30 },
      { purl: 'L400clip.m4a' },
      { purl: '' }
    ]) {
      vi.stubGlobal('fetch', async () => qqReply({ purl: 'M500asset.mp3', ...flags }))
      await expect(resolveMedia(song('QQ'), signal, 128000, 'play')).rejects.toBeInstanceOf(NotAvailable)
    }
    for (const flags of [
      { mid: 'wrong' },
      { isPreview: true },
      { quality: 0 },
      { url: 'https://untrusted.example.org/a.mp3' }
    ]) {
      vi.stubGlobal('fetch', async () =>
        Response.json({ code: 0, data: { mid: 'abc321', url: qqUrl, ...flags } })
      )
      expect((await javaLinks(song('QQ'), 128000, 'play', signal).next()).done).toBe(true)
    }
  })
})
