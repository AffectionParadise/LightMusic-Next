import { afterEach, expect, it, vi } from 'vitest'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mediaItem, remoteTrack } from '../../src/services/media/remote'
import { resolveMedia, checkAccess, NotAvailable } from '../../src/services/media/mediaSources'
import { javaLinks } from '../../src/services/integrations/javaResolvers'
import { link } from '../../src/services/sources/nc/playback'
import { qiParts } from '../../src/services/media/qiVideo'
import { movieDuration } from '../../src/main/downloads/qiMovie'

vi.mock('electron', () => ({ app: {} }))
const signal = new AbortController().signal
const track = (source: string, video = false) => remoteTrack(source, '42', 'Test', 'A', '', 180, video)[0]
function reply(...data: unknown[]) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json(data.shift()))
  )
}
afterEach(() => {
  vi.unstubAllGlobals()
})

it('selects the requested media entry, rejecting ambiguous or mismatched replies', () => {
  expect(mediaItem([{ id: 43 }, { id: 42 }], '42')).toEqual({ id: 42 })
  expect(mediaItem({ id: 43 }, '42')).toBeUndefined()
  expect(mediaItem([{}, {}], '42')).toBeUndefined()
})
it.each([false, 0, '0', 'false'])(
  'respects download denial %s including conflicting flags',
  (canDownload) => {
    expect(() => checkAccess({ canDownload, allowDownload: 1 }, 'download')).toThrow(NotAvailable)
    expect(() => checkAccess({ canDownload }, 'play')).not.toThrow()
  }
)
it('NetEase accepts a typed singleton reply and rejects cross-track, trial and malformed links', async () => {
  const url = 'https://a.music.126.net/x.mp3'
  const data = { id: '42', code: '200', url, type: 'MP3' }
  const get = () =>
    link({
      song: track('NC'),
      id: '42',
      signal,
      purpose: 'play',
      quality: 128000,
      requested: 128000,
      enhanced: false,
      backups: []
    })
  reply(
    { data },
    { data: { ...data, id: 43 } },
    { data: { ...data, isTrial: 'true' } },
    { data: { ...data, url: [url] } }
  )
  await expect(get()).resolves.toMatchObject({ url, format: 'mp3' })
  for (let i = 0; i < 3; i++) await expect(get()).rejects.toThrow(NotAvailable)
})
it('QQ understands singleton vkey info and a single CDN string', async () => {
  const song = track('QQ')
  song.remote!.mediaMid = 'audio'
  reply({
    req: {
      code: '0',
      data: { sip: 'https://a.qqmusic.qq.com/', midurlinfo: { songmid: '42', purl: 'audio.mp3' } }
    }
  })
  await expect(resolveMedia(song, signal, 128000, 'play')).resolves.toBe(
    'https://a.qqmusic.qq.com/audio.mp3'
  )
})
it('Kuwo handles lists and chooses the exact RID', async () => {
  const url = 'https://cdn.kuwo.cn/song.mp3'
  reply({
    data: [
      { rid: 41, url: 'https://cdn.kuwo.cn/wrong.mp3' },
      { rid: '42', url, duration: 180 }
    ]
  })
  await expect(resolveMedia(track('KW'), signal, 128000, 'play')).resolves.toBe(url)
})
it('KuGou catalogue privilege can only be rechecked with the correct hash and full length', async () => {
  const hash = 'd'.repeat(32),
    url = 'https://cdn.kugou.com/full.mp3',
    song = track('KG')
  Object.assign(song.remote!, { hash, privilege: 10 })
  const urlFor = async (extra: object) => {
    reply({ status: 1, priv_status: 1, hash, url: [url], timeLength: 180, ...extra })
    return resolveMedia(song, signal, 128000, 'play').catch((e) => {
      expect(e).toBeInstanceOf(NotAvailable)
      return undefined
    })
  }
  expect(await urlFor({})).toBe(url)
  expect(await urlFor({ timeLength: 180000 })).toBe(url)
  expect(await urlFor({ hash: 'a'.repeat(32) })).toBeUndefined()
  expect(await urlFor({ timeLength: 30 })).toBeUndefined()
  expect(await urlFor({ isTrial: 'true' })).toBeUndefined()
  expect((await javaLinks(song, 128000, 'download', signal).next()).done).toBe(true)
})
it('Migu rechecks full-length free listening without assigning download rights', async () => {
  const song = track('MG'),
    url = 'https://a.migu.cn/x.mp3'
  const request = (duration: number, copyrightId: string) => {
    reply(
      { resource: { contentId: 12, vipType: 1, copyrightId: '42', auditionsType: '00' } },
      { code: '000000', data: { url, freeListenType: '0', song: { duration, copyrightId } } }
    )
    return resolveMedia(song, signal, 128000, 'play')
  }
  await expect(request(180, '42')).resolves.toBe(url)
  await expect(request(25, '42')).rejects.toThrow(NotAvailable)
  await expect(request(180, '43')).rejects.toThrow(NotAvailable)
})
it('Qianqian public full audio works without a legacy canDownload field', async () => {
  const path = 'https://cdn.91q.com/x.mp3'
  const request = (extra: object) => {
    reply({ data: { TSID: '42', isVip: 0, isPaid: 0, duration: 180, path, ...extra } })
    return resolveMedia(track('QI'), signal, 128000, 'download')
  }
  await expect(request({})).resolves.toBe(path)
  await expect(request({ isVip: undefined, isPaid: undefined })).resolves.toBe(path)
  for (const extra of [
    { canDownload: '0' },
    { isPaid: true, canDownload: 1 },
    { duration: 30 },
    { trail_audio_info: { path } }
  ])
    await expect(request(extra)).rejects.toThrow(NotAvailable)
})
it('Haokan checks public status and rendition permissions with singleton clarityUrl', async () => {
  const url = 'https://vdept3.bdstatic.com/test.mp4'
  const request = (extra: object) => {
    const curVideoMeta = {
      is_pay_column: '0',
      video_status: 0,
      duration: 180,
      clarityUrl: { key: 'sc', url },
      ...extra
    }
    reply({ data: { apiData: { curVideoMeta } } })
    return resolveMedia(track('HK', true), signal, 720, 'download')
  }
  await expect(request({})).resolves.toBe(url)
  for (const extra of [
    { canDownload: false },
    { is_pay_column: 1 },
    { vid: 43 },
    { duration: 30 },
    { clarityUrl: { key: 'sc', url, canDownload: 0 } }
  ])
    await expect(request(extra)).rejects.toThrow(NotAvailable)
})
it('Bilibili audio requires matching ID and positive size for download', async () => {
  const cdns = 'https://a.bilivideo.com/audio'
  const request = (sid: string, size: number) => {
    reply({ data: { sid, size, cdns } })
    return resolveMedia(track('BI'), signal, 128000, 'download')
  }
  await expect(request('42', 1024)).resolves.toBe(cdns)
  await expect(request('43', 1024)).rejects.toThrow(NotAvailable)
  await expect(request('42', 0)).rejects.toThrow(NotAvailable)
})
it('only assembles bounded, complete, clear Qianqian VOD playlists', async () => {
  const request = (length: number, prefix = '') => {
    const raw = [
      '#EXTM3U',
      prefix,
      '#EXTINF:' + length + ',',
      'https://video01.dmhmusic.com/a.ts',
      '#EXT-X-ENDLIST'
    ].join('\n')
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(new Response(raw))
        .mockResolvedValueOnce(
          new Response(new Uint8Array(187), { headers: { 'Content-Type': 'video/mp2t' } })
        )
    )
    return qiParts(track('QI', true), new URL('https://api-m3u8.dmhmusic.com/sample.m3u8'), signal)
  }
  await expect(request(30)).rejects.toThrow(NotAvailable)
  await expect(request(180, '#EXT-X-KEY:METHOD=AES-128')).rejects.toThrow(NotAvailable)
  const { duration, parts } = await request(180)
  expect(duration).toBe(180)
  await expect(parts[0](signal)).rejects.toThrow('incomplete')
})
it('requires two complete tracks when validating a locally joined DASH movie', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'LightMusic-dash-test-'))
  const box = (kind: string, ...children: Buffer[]) => {
    const bytes = Buffer.concat([Buffer.alloc(8), ...children])
    bytes.writeUInt32BE(bytes.length)
    bytes.write(kind, 4)
    return bytes
  }
  const timing = (kind: string, seconds: number) => {
    const bytes = Buffer.alloc(20)
    bytes.writeUInt32BE(1000, 12)
    bytes.writeUInt32BE(seconds * 1000, 16)
    return box(kind, bytes)
  }
  const track = (type: string, seconds: number) =>
    box('trak', box('mdia', timing('mdhd', seconds), box('hdlr', Buffer.alloc(8), Buffer.from(type))))
  const movie = (...tracks: Buffer[]) => box('moov', timing('mvhd', 180), ...tracks)
  const video = track('vide', 180)
  const file = join(dir, 'merged.mp4')
  try {
    for (const data of [movie(video), movie(video, track('soun', 100)), movie(track('soun', 180))]) {
      await writeFile(file, data)
      await expect(movieDuration(file, 180)).rejects.toThrow('incomplete')
    }
    await writeFile(file, movie(video, track('soun', 179.98)))
    await expect(movieDuration(file, 180)).resolves.toBe(180)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
it.each([0, 1])('reads MP4 mvhd version %i and fails closed for truncated boxes', async (version) => {
  const dir = await mkdtemp(join(tmpdir(), 'LightMusic-mp4-'))
  try {
    const file = join(dir, 'movie.mp4'),
      buf = Buffer.alloc(64)
    buf.writeUInt32BE(8)
    buf.write('mdat', 4)
    buf.writeUInt32BE(56, 8)
    buf.write('moov', 12)
    buf.writeUInt32BE(48, 16)
    buf.write('mvhd', 20)
    buf[24] = version
    const pos = version ? 44 : 36
    buf.writeUInt32BE(1000, pos)
    if (version) buf.writeBigUInt64BE(180500n, pos + 4)
    else buf.writeUInt32BE(180500, pos + 4)
    await writeFile(file, buf)
    await expect(movieDuration(file)).resolves.toBe(180.5)
    await writeFile(file, buf.subarray(0, 50))
    await expect(movieDuration(file)).rejects.toThrow('incomplete')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
