import { afterEach, expect, it, vi } from 'vitest'
import { createHash } from 'node:crypto'
import { remoteTrack } from '../../src/services/media/remote'
import { musicdlLinks, musicdlMedia } from '../../src/services/integrations/musicdl'
import { NotAvailable } from '../../src/services/media/mediaSources'
import { alternativeBatches, decodeSongs, stream } from '../../src/services/online'
import { qqSong } from '../../src/services/catalogue/catalogue'

const signal = new AbortController().signal
const song = (source: string, id = '42') => remoteTrack(source, id, 'Title', 'Singer', '', 180)[0]
const nc = 'https://m801.music.126.net/file.mp3'
const qq = 'https://isure6.stream.qqmusic.qq.com/C400demo.m4a'
const kw = 'https://car-bj.kuwo.cn/music.mp3'
const audio = () => new Response('ID3-verified-fixture', { headers: { 'content-type': 'audio/mpeg' } })
const fail = () => new Response(null, { status: 503 })
afterEach(() => vi.unstubAllGlobals())

it('keeps download retries separate from normal playback and exhausts fast failures for matched tracks', async () => {
  const t = song('NC')
  t.remote!.downloadRates = [128000, 320000]
  const hosts: string[] = []
  vi.stubGlobal('fetch', async (input: string) => {
    const host = new URL(input).hostname
    hosts.push(host)
    if (host === 'api.byfuns.top') return new Response(nc)
    return new Response(null, { status: 404 })
  })
  expect((await musicdlLinks(t, 999000, 'download', signal, true).next()).done).toBe(true)
  expect(hosts).toHaveLength(3)
  expect((await musicdlLinks(t, 320000, 'play', signal, true, true).next()).value).toBe(nc)
  expect(hosts[3]).toBe('musicapi.haitangw.net')
  expect(hosts).toHaveLength(9)
  // A bare playback URL does not identify a downloadable file.
  expect((await musicdlLinks(t, 320000, 'download', signal, true).next()).done).toBe(true)
  expect(hosts[9]).toBe('api.qijieya.cn')
})
it('checks the returned KG hash instead of relying on a saved public hash', async () => {
  const hash = 'F'.repeat(32)
  const t = song('KG')
  Object.assign(t.remote!, { hash, privilege: 0, publicHash: '0'.repeat(32) })
  const fetcher = vi.fn(async (input: string) => {
    expect(new URL(input).searchParams.get('behavior')).toBe('download')
    return Response.json({
      status: 1,
      hash: fetcher.mock.calls.length === 1 ? '0'.repeat(32) : hash,
      url: 'https://cdn.kugou.com/t.mp3'
    })
  })
  vi.stubGlobal('fetch', fetcher)
  expect((await musicdlLinks(t, 128000, 'download', signal, false).next()).done).toBe(true)
  expect(fetcher).toHaveBeenCalledTimes(1)
  expect((await musicdlLinks(t, 128000, 'download', signal, false).next()).value).toBe(
    'https://cdn.kugou.com/t.mp3'
  )
})
it('requires a matching measured duration for automatic 5sing candidates with no album or duration', async () => {
  const original = song('NC')
  const probes: string[] = []
  vi.stubGlobal('fetch', async (input: string | URL, init: RequestInit) => {
    const u = new URL(input)
    if (u.hostname === 'search.5sing.kugou.com')
      return Response.json({
        list: [1, 2, 3].map((songId) => ({ songId, singer: 'Singer', songName: 'Title', typeEname: 'yc' }))
      })
    if (u.hostname === 'service.5sing.kugou.com')
      return Response.json({
        success: true,
        code: 1000,
        data: { lqurl: 'https://cdn.kugou.com/' + u.searchParams.get('songid') + '.mp3' }
      })
    if (u.hostname === 'cdn.kugou.com') {
      probes.push(new Headers(init.headers).get('range') || '')
      const prefix = Buffer.alloc(16384)
      for (let i = 0; i + 4 <= prefix.length; i += 417) prefix.writeUInt32BE(0xfffb9064, i)
      const size = u.pathname === '/1.mp3' ? 2880000 : u.pathname === '/2.mp3' ? 1984000 : '*'
      return new Response(prefix, {
        status: 206,
        headers: {
          'Content-Type': 'audio/mpeg',
          'Content-Range': 'bytes 0-16383/' + size,
          'Content-Length': '16384'
        }
      })
    }
    throw Error('offline')
  })
  for (const mode of ['automatic', 'download'] as const) {
    const matches = await alternativeBatches(original, signal, mode).next()
    expect(matches.value).toMatchObject([{ source: 'FS', remote: { id: 'yc_1' } }])
  }
  expect(probes).toEqual(Array(6).fill('bytes=0-16383'))
})

it.each(['empty', 'initial', 'denied', 'other', 'trial'])(
  'revalidates an empty 5sing resume but never retries a refusal or another recording (%s)',
  async (mode) => {
    let count = 0
    const requests: string[] = []
    vi.stubGlobal('fetch', async (input: string, init: RequestInit) => {
      const u = new URL(input)
      requests.push(u.hostname)
      if (u.hostname === 'service.5sing.kugou.com') {
        count++
        return Response.json({
          success: true,
          code: 1000,
          data: {
            songid: mode === 'other' ? 43 : 42,
            songtype: 'bz',
            canDownload: mode === 'denied' ? 0 : 1,
            isTrial: mode === 'trial' ? 1 : 0,
            lqurl: count > 1 ? 'https://cdn.kugou.com/track.mp3' : ''
          }
        })
      }
      const headers = new Headers(init.headers)
      if (mode === 'initial') {
        expect(headers.has('range')).toBe(false)
        return audio()
      }
      expect(headers.get('range')).toBe('bytes=6-')
      expect(headers.get('if-range')).toBe('"file"')
      return new Response('dio', {
        status: 206,
        headers: { 'content-range': 'bytes 6-8/9', 'content-type': 'audio/mpeg', etag: '"file"' }
      })
    })
    const response = stream(
      song('FS', 'bz_42'),
      mode === 'initial' ? null : 'bytes=6-',
      signal,
      128000,
      'download',
      false,
      false,
      mode === 'initial' ? undefined : '"file"'
    )
    if (mode === 'empty' || mode === 'initial') {
      expect((await response).status).toBe(mode === 'empty' ? 206 : 200)
      expect(requests).toEqual(['service.5sing.kugou.com', 'service.5sing.kugou.com', 'cdn.kugou.com'])
    } else {
      await expect(response).rejects.toThrow(NotAvailable)
      expect(requests).toEqual(['service.5sing.kugou.com'])
    }
  }
)

it('checks the author setting before 5sing mobile downloads', async () => {
  const t = song('FS', 'yc_42')
  t.remote!.downloadPage = true
  for (const granted of [false, true]) {
    const urls: string[] = []
    vi.stubGlobal('fetch', async (input: string) => {
      urls.push(new URL(input).hostname)
      if (urls.length === 1)
        return new Response('<li><em>下载设置：</em>' + (granted ? '免费下载' : '禁止下载') + '</li>')
      return Response.json({
        code: 1000,
        success: true,
        data: { songid: 42, songtype: 'yc', lqurl: 'https://cdn.kugou.com/demo.mp3' }
      })
    })
    const response = await musicdlLinks(t, 128000, 'download', signal, false).next()
    expect(response.done).toBe(!granted)
    expect(urls).toEqual(granted ? ['5sing.kugou.com', 'mobileapi.5sing.kugou.com'] : ['5sing.kugou.com'])
  }
})
it('gives 5sing a fresh lookup deadline after checking the author page on each attempt', async () => {
  const t = song('FS', 'bz_42')
  const budgets: AbortSignal[] = []
  vi.stubGlobal('fetch', async (input: string, init: RequestInit) => {
    if (new URL(input).hostname === '5sing.kugou.com') {
      budgets.push(init.signal!)
      return new Response('<li><em>下载设置：</em>免费下载</li>')
    }
    return Response.json({
      code: 1000,
      success: true,
      data: { songid: 42, songtype: 'bz', lqurl: 'https://cdn.kugou.com/demo.mp3' }
    })
  })
  const timeout = vi.spyOn(AbortSignal, 'timeout')
  try {
    for (let n = 0; n < 2; n++)
      expect((await musicdlLinks(t, 128000, 'download', signal, false).next()).done).toBe(false)
    expect(budgets).toHaveLength(2)
    expect(budgets[0]).not.toBe(budgets[1])
    expect(timeout.mock.calls.flat()).toEqual([5000, 3200, 2200, 5000, 3200, 2200])
  } finally {
    timeout.mockRestore()
  }
})
it('requests a usable standard version if Kuwo sends the short error track', async () => {
  const t = song('KW')
  t.remote!.download = 1
  const tiers: string[] = []
  vi.stubGlobal('fetch', async (input: string | URL) => {
    const u = new URL(input)
    if (u.hostname === 'mobi.kuwo.cn' || u.hostname === 'musicapi.haitangw.net')
      return new Response(null, { status: 404 })
    if (u.hostname === 'music.nxinxz.com') {
      const tier = u.searchParams.get('level')!
      tiers.push(tier)
      return Response.json({
        code: 200,
        data: { canDownload: true, url: 'https://car-bj.kuwo.cn/' + tier + '.mp3' }
      })
    }
    if (u.pathname === '/exhigh.mp3')
      return new Response('ID3-invalid', {
        headers: { 'Content-Length': '76766', 'Content-Type': 'audio/mpeg' }
      })
    return audio()
  })
  expect(await (await stream(t, null, signal, 320000, 'download', false, true)).text()).toContain(
    'verified'
  )
  expect(tiers).toEqual(['exhigh', 'standard'])
})
it('drops both positive and negative download decisions from NC and QQ listings', () => {
  const privilege = {
    id: 42,
    fee: 0,
    st: 0,
    dl: 320000,
    chargeInfoList: [
      { rate: 128000, chargeType: 0 },
      { rate: 320000, chargeType: 1 },
      { rate: 999000, chargeType: 0 }
    ]
  }
  const ncSong = { id: 42, fee: 0, name: 'Title', privilege }
  expect(decodeSongs('NC', { result: { songs: [ncSong] } })[0].remote).not.toHaveProperty('downloadRates')
  expect(
    decodeSongs('NC', { result: { songs: [{ ...ncSong, fee: 1 }] } })[0].remote?.downloadRates
  ).toBeUndefined()
  const raw = {
    mid: 'aa',
    title: 'Title',
    pay: { pay_down: 0, pay_play: 0, price_track: 0 },
    status: 0,
    action: { msgdown: 0 }
  }
  expect(qqSong(raw)[0].remote).not.toHaveProperty('publicDownloadMid')
  for (const extra of [{ pay: { ...raw.pay, pay_down: 1 } }, { status: 31 }, { action: { msgdown: 1 } }])
    expect(qqSong({ ...raw, ...extra })[0].remote?.publicDownloadMid).toBeUndefined()
})

it('skips an implausibly short file and continues to the next Kuwo resolver', async () => {
  const calls: string[] = []
  vi.stubGlobal('fetch', async (input: string | URL) => {
    const u = new URL(input)
    calls.push(u.host)
    if (u.host === 'mobi.kuwo.cn') return fail()
    if (u.host === 'musicapi.haitangw.net') return Response.json({ data: { url: kw } })
    if (u.host === 'car-bj.kuwo.cn')
      return new Response('ID3-short', {
        headers: { 'content-type': 'audio/mpeg', 'content-length': '76766' }
      })
    if (u.host === 'music.nxinxz.com')
      return Response.json({ data: { url: 'https://car-lw.kuwo.cn/audio.mp3' } })
    return audio()
  })
  const reply = await stream(song('KW'), null, signal, 128000, 'play', true, true)
  expect(await reply.text()).toContain('verified')
  expect(calls.slice(-2)).toEqual(['music.nxinxz.com', 'car-lw.kuwo.cn'])
})
it('keeps provider rate limits and explicit refusals terminal', async () => {
  for (const status of [401, 402, 403, 429, 451]) {
    const fetcher = vi.fn(async () => new Response(null, { status }))
    vi.stubGlobal('fetch', fetcher)
    await expect(stream(song('KW'), null, signal, 128000, 'play', true, true)).rejects.toThrow()
    expect(fetcher).toHaveBeenCalledTimes(1)
  }
})
it('requires a verifiable QQ MID and rejects ambiguous links even with a valid CDN and download flag', async () => {
  const t = song('QQ', 'A234')
  const url = 'https://y.qq.com/n/ryqq/songDetail/A234'
  const media = { music_url: qq, canDownload: 1 }
  const resolve = async (reply: object, purpose: 'play' | 'download') => {
    vi.stubGlobal('fetch', async () => Response.json({ code: 200, ...reply }))
    return (await musicdlLinks(t, 128000, purpose, signal, true).next()).value
  }
  for (const purpose of ['play', 'download'] as const) {
    for (const bad of [
      media,
      { ...media, link: 'https://y.qq.com/' },
      { ...media, link: url.replace('y.qq.com', 'unrelated.invalid') },
      { ...media, link: url + '/other' },
      { ...media, mid: 'A234', songMid: 'other' },
      { link: url, data: { ...media, songmid: 'other' } },
      { mid: 'A234', data: { ...media, link: url + '5' } }
    ]) expect(await resolve(bad, purpose)).toBeUndefined()
    expect(await resolve({ ...media, mid: 'A234' }, purpose)).toBe(qq)
    expect(await resolve({ link: url, data: media }, purpose)).toBe(qq)
  }
})

it('rejects wrong QQ detail links, trial redirects and an oversized response', async () => {
  const t = song('QQ', 'A234')
  for (const reply of [
    Response.json({ code: 200, link: 'https://y.qq.com/n/ryqq/songDetail/other', music_url: qq }),
    Response.json({
      code: 200,
      mid: 'A234',
      music_url: 'https://isure.stream.qqmusic.qq.com/L400test.m4a'
    }),
    Response.json({ code: 200, mid: 'A234', music_url: qq, text: 'x'.repeat(262144) })
  ]) {
    vi.stubGlobal('fetch', async () => reply)
    expect((await musicdlLinks(t, 128000, 'play', signal, true).next()).done).toBe(true)
  }
})
it.each([
  [128000, '128'],
  [320000, '320'],
  [999000, '3000']
] as const)('maps Qianqian quality %s to rate %s', async (quality, rate) => {
  let requested = ''
  vi.stubGlobal('fetch', async (input: string | URL) => {
    const u = new URL(input)
    if (u.hostname === 'music.91q.com') {
      requested = u.searchParams.get('rate') || ''
      return Response.json({
        errno: 22000,
        data: { TSID: '42', isVip: 0, path: 'https://audio04.dmhmusic.com/test.mp3' }
      })
    }
    return audio()
  })
  await stream(song('QI'), null, signal, quality)
  expect(requested).toBe(rate)
})

it('recovers native playback, caches a successful probe for the seek and respects opt-out', async () => {
  const t = song('KW')
  const hosts: string[] = []
  vi.stubGlobal('fetch', async (input: string | URL, init: RequestInit) => {
    const u = new URL(input)
    hosts.push(u.hostname)
    if (u.hostname === 'mobi.kuwo.cn') return fail()
    if (u.hostname === 'musicapi.haitangw.net') {
      expect(u.searchParams.get('id')).toBe('42')
      expect(u.searchParams.get('level')).toBe('exhigh')
      expect(init.credentials).toBe('omit')
      expect(init.redirect).toBe('manual')
      expect(init.headers).toBeUndefined()
      return Response.json({ code: 200, data: { url: kw } })
    }
    return audio()
  })
  for (const range of ['bytes=0-1023', 'bytes=120-'])
    expect((await stream(t, range, signal, 320000, 'play', true, true)).ok).toBe(true)
  await expect(stream(t, null, signal, 320000, 'play', true, false)).rejects.toThrow('HTTP 503')
  expect(hosts).toEqual([
    'mobi.kuwo.cn',
    'musicapi.haitangw.net',
    'car-bj.kuwo.cn',
    'car-bj.kuwo.cn',
    'mobi.kuwo.cn'
  ])
})
it('tries NetEase form and redirect APIs with the requested tier and rotates after three failures', async () => {
  const t = song('NC')
  const calls: string[] = []
  let body = ''
  vi.stubGlobal('fetch', async (input: string, init: RequestInit) => {
    const url = new URL(input)
    calls.push(url.hostname)
    if (init.body) body = String(init.body)
    if (calls.length === 1) return Response.json({ code: 200, data: { url: nc, rid: '77' } })
    if (calls.length === 2) return Response.json({ status: 200, data: { url: nc, freeTrialInfo: {} } })
    return new Response(null, {
      status: 302,
      headers: { location: calls.length === 4 ? nc : 'https://localhost/secret' }
    })
  })
  const resolver = () => musicdlLinks(t, 'hires', 'play', signal, true).next()
  expect((await resolver()).done).toBe(true)
  expect(body).toBe('url=42&level=hires&type=json')
  expect(calls).toEqual(['musicapi.haitangw.net', 'metings.qjqq.cn', 'api.bileizhen.top'])
  expect((await resolver()).value).toBe(nc)
  expect(calls.at(-1)).toBe('api.qijieya.cn')
})
it('allows a matching QQ MID with an empty native purl, never an explicit denial', async () => {
  for (const item of [
    { purl: '' },
    { purl: '', errtype: 1 },
    { purl: '', is_trial: 1 },
    { purl: '', songmid: 'wrong' }
  ]) {
    const t = song('QQ', 'Ab12')
    t.remote!.mediaMid = 'Media'
    const urls: string[] = []
    vi.stubGlobal('fetch', async (input: string | URL) => {
      const url = new URL(input)
      urls.push(url.hostname)
      if (url.hostname === 'api.vkeys.cn') return Response.json({ code: 110001 })
      if (url.hostname === 'u.y.qq.com')
        return Response.json({ code: 0, req: { code: 0, data: { midurlinfo: [item] } } })
      if (url.hostname === 'api.xunhuisi.store')
        return Response.json({ code: 200, link: 'https://y.qq.com/n/ryqq/songDetail/Ab12', music_url: qq })
      return audio()
    })
    const request = stream(t, null, signal, 128000, 'play', true, true)
    if (Object.keys(item).length === 1) {
      expect((await request).ok).toBe(true)
      expect(urls.at(-1)).toBe('isure6.stream.qqmusic.qq.com')
    } else {
      await expect(request).rejects.toBeInstanceOf(NotAvailable)
      expect(urls).not.toContain('api.xunhuisi.store')
    }
  }
})
it('parses KuGou v2 mirrors and verifies hash, duration and rendition metadata', async () => {
  const hash = 'AB'.repeat(16)
  const t = song('KG')
  t.remote!.hash = hash
  let api = ''
  const url = 'https://fspc.kugou.com/song.mp3'
  vi.stubGlobal('fetch', async (input: string) => {
    api = input
    return Response.json({
      status: 1,
      timeLength: 179,
      hash: hash.toLowerCase(),
      url: ['https://invalid.test/file', url],
      backupUrl: url,
      mp3Url: 'http://cdn.kugou.com/song.mp3'
    })
  })
  const gen = musicdlLinks(t, 128000, 'play', signal, false)
  expect((await gen.next()).value).toBe(url)
  expect((await gen.next()).value).toBe('https://cdn.kugou.com/song.mp3')
  expect((await gen.next()).done).toBe(true)
  expect(new URL(api).searchParams.get('hash')).toBe(hash)
  expect(new URL(api).searchParams.get('key')).toBe(
    createHash('md5')
      .update(hash + 'kgcloudv2')
      .digest('hex')
  )
})
it('uses 5sing mobile song ID and type and selects backup before dropping quality', async () => {
  const t = song('FS', 'yc_666')
  const url = 'https://cdn.kugou.com/file.mp3'
  const fetcher = vi.fn(async () =>
    Response.json({
      success: true,
      code: 1000,
      data: { songid: '666', songtype: 'yc', hqurl_backup: url, lqurl: 'https://cdn.kugou.com/lq.mp3' }
    })
  )
  vi.stubGlobal('fetch', fetcher)
  expect((await musicdlLinks(t, 192000, 'play', signal, false).next()).value).toBe(url)
  expect(fetcher).toHaveBeenCalledWith(
    'http://mobileapi.5sing.kugou.com/song/getSongUrl?songid=666&songtype=yc',
    expect.objectContaining({ redirect: 'manual', credentials: 'omit' })
  )
})
it('does not disclose untrusted IDs, restricted tracks, local paths or unapproved downloads', async () => {
  const fetcher = vi.fn()
  vi.stubGlobal('fetch', fetcher)
  for (const flags of [
    { suggestion: true },
    { isTrial: 1 },
    { isEncrypted: 1 },
    { freeTrialInfo: {} },
    { is_preview: true },
    { id: '1&sid=2' }
  ]) {
    const t = song('NC')
    Object.assign(t.remote!, flags)
    expect((await musicdlLinks(t, 128000, 'play', signal, true).next()).done).toBe(true)
  }
  for (const t of [
    { ...song('QQ'), video: true },
    { ...song('KW'), path: 'local.mp3' },
    song('KG', '123'),
    song('FS', 'other_555'),
    song('ME')
  ])
    expect((await musicdlLinks(t, 128000, 'play', signal, true).next()).done).toBe(true)
  expect(fetcher).not.toHaveBeenCalled()
  const t = song('NC')
  Object.assign(t.remote!, { payPlay: 1, fee: 1, privilege: 8 })
  vi.stubGlobal('fetch', async () => Response.json({ data: { id: 42, url: nc } }))
  expect((await musicdlLinks(t, 128000, 'play', signal, true).next()).value).toBe(nc)
  for (const meta of [{}, { canDownload: 1, download: 0 }, { isDownload: true, payDown: 1 }]) {
    expect(
      (
        await musicdlLinks(
          { ...t, remote: { ...t.remote, ...meta } },
          128000,
          'download',
          signal,
          true
        ).next()
      ).done
    ).toBe(true)
  }
  vi.stubGlobal('fetch', async () => Response.json({ data: { id: 42, canDownload: true, url: nc } }))
  t.remote!.canDownload = false
  expect((await musicdlLinks(t, 128000, 'download', signal, true).next()).value).toBe(nc)
})
it('rejects unsupported hosts, placeholder and trial media, including redirect targets', () => {
  for (const url of [
    'https://u:p@cdn.kuwo.cn/x',
    'http://cdn.kuwo.cn/x',
    'https://cdn.kuwo.cn:444/x',
    'https://cdn.kuwo.cn.bad.example/x',
    'https://cdn.kuwo.cn/n2/73/84/3759149332.mp3',
    'https://cdn.kuwo.cn/trial/test.mp3',
    'https://cdn.kuwo.cn/test.m3u8'
  ])
    expect(musicdlMedia('KW', new URL(url))).toBe(false)
})
it('ignores short clips, error envelopes, mismatches, DRM and trial URLs', async () => {
  for (const flags of [
    { duration: '0:30' },
    { id: 43 },
    { fee: 1 },
    { isDrm: true },
    { is_preview: true },
    { trialInfo: {} },
    { url: 'https://m801.music.126.net/preview.mp3' }
  ]) {
    vi.stubGlobal('fetch', async () => Response.json({ data: { url: nc, ...flags } }))
    expect((await musicdlLinks(song('NC'), 128000, 'play', signal, true).next()).done).toBe(true)
  }
})
it('stops immediately after a cancelled URL request', async () => {
  const task = new AbortController()
  const fetcher = vi.fn(async () => {
    task.abort()
    return Response.json({ data: { url: nc } })
  })
  vi.stubGlobal('fetch', fetcher)
  await expect(musicdlLinks(song('NC'), 128000, 'play', task.signal, true).next()).rejects.toMatchObject({
    name: 'AbortError'
  })
  expect(fetcher).toHaveBeenCalledTimes(1)
})
