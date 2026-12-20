import { afterEach, it, expect, vi } from 'vitest'
import { biliStream } from '../../src/main/playback/biliStream'
import { dashPart, dashRange, openDash, selectDash } from '../../src/services/media/biliDash'
import { remoteTrack } from '../../src/services/media/remote'
import { dash } from '../../src/services/sources/bi/playback'
import { biliLevel, dashTier } from '../../src/shared/bili'

const signal = new AbortController().signal
const song = remoteTrack('BI', 'BVdemo', 'demo', 'artist', '', 5, true)[0]
const track = (qn: number, video = true) => ({
  id: qn,
  codecs: video ? 'avc1.640028' : 'mp4a.40.2',
  mime_type: video ? 'video/mp4' : 'audio/mp4',
  width: video ? 1920 : 0,
  height: video ? 1080 : 0,
  bandwidth: qn * 1000,
  segment_base: { initialization: '0-31', index_range: '32-75' },
  base_url: 'https://cdn.bilivideo.com/' + qn + '.m4s?private=token'
})
const audio = track(30280, false)
const data = { quality: 80, dash: { video: [track(32), track(80), track(16)], audio: [audio] } }
const header = (video = true) => {
  const b = Buffer.alloc(76)
  b.write('ftypmoov' + (video ? 'avc1' : 'mp4a'), 4)
  b.writeUInt32BE(44, 32)
  b.write('sidx', 36)
  b.writeUInt32BE(1000, 48)
  b.writeUInt16BE(1, 62)
  b.writeUInt32BE(24, 64)
  b.writeUInt32BE(5000, 68)
  return b
}
function okRange(b: Buffer, start = 0, total = 100) {
  return new Response(new Uint8Array(b), {
    status: 206,
    headers: { 'content-range': 'bytes ' + start + '-' + (start + b.length - 1) + '/' + total }
  })
}
afterEach(() => vi.unstubAllGlobals())

it('selects authorized pairs by representation rather than the top-level quality, up to 4K', () => {
  const d = {
    ...data,
    dash: {
      audio: [audio],
      video: [track(120), track(116), track(80), track(32), { ...track(120), codecs: 'hev1' }]
    }
  }
  expect(selectDash(d, 5, 2160, 'play')?.video[0].qn).toBe(120)
  expect(selectDash(d, 5, 1080, 'download')?.video[0].qn).toBe(116)
  expect(biliLevel(dashTier([80, 116, 120], 1080)!)).toBe('1080p60')
  expect(selectDash(data, 5, 480, 'play')?.delivery).toMatchObject({
    requested: 32,
    returned: 32,
    available: [80, 32, 16]
  })
  expect(selectDash(data, 5, 720, 'play')).toBeUndefined()
  expect(selectDash({ ...data, quality: 32 }, 5, 720, 'play')?.video[0].qn).toBe(32)
})
it('does not join previews, protected tracks, disallowed downloads or a missing audio stream', () => {
  for (const bad of [
    { is_preview: 1 },
    { is_drm: 1 },
    { pssh: 'x' },
    { canDownload: false },
    { base_url: 'https://example.org/file.mp4' },
    { codecs: 'opus' },
    { segment_base: {} }
  ]) {
    expect(
      selectDash({ dash: { video: [track(80)], audio: [{ ...audio, ...bad }] } }, 5, 1080, 'download')
    ).toBeUndefined()
  }
  expect(selectDash({ dash: { video: [track(80)] } }, 5, 1080, 'play')).toBeUndefined()
  expect(() => selectDash({ ...data, is_preview: 1 }, 5, 1080, 'play')).toThrow()
  expect(() => selectDash({ ...data, canDownload: 0 }, 5, 1080, 'download')).toThrow()
})
it('requires an explicit download grant before any DASH lookup', async () => {
  const fetch = vi.fn(async () => Response.json({ code: 0, data: { cid: 12, bvid: 'BVdemo', rights: {} } }))
  vi.stubGlobal('fetch', fetch)
  await expect(dash(song, 480, 'download', signal)).rejects.toThrow()
  expect(fetch).toHaveBeenCalledOnce()
})
it('rejects wrong ranges, changed totals, invalid indexes and media without a complete fragment', async () => {
  const v = selectDash(data, 5, 480, 'play')!.video[0]
  const fetch = vi.fn(async () => okRange(header()))
  vi.stubGlobal('fetch', fetch)
  const index = await openDash(v, 5, signal)
  expect(index.list.parts[1].range).toEqual({ start: 76, end: 99, total: 100 })
  fetch.mockResolvedValueOnce(okRange(header(), 1))
  await expect(openDash(v, 5, signal)).rejects.toThrow('range')
  const protectedHeader = header()
  protectedHeader.write('pssh', 20)
  fetch.mockResolvedValueOnce(okRange(protectedHeader))
  await expect(openDash(v, 5, signal)).rejects.toThrow()
  await expect(openDash(v, 25, signal)).rejects.toThrow()
  fetch.mockResolvedValueOnce(okRange(Buffer.alloc(24), 76, 101))
  await expect(dashPart(index, 1, signal)).rejects.toThrow('range')
  fetch.mockResolvedValueOnce(okRange(Buffer.alloc(24), 76))
  await expect(dashPart(index, 1, signal)).rejects.toThrow()
  const canceled = AbortSignal.abort()
  await expect(dashRange(v, 0, 75, canceled)).rejects.toMatchObject({ name: 'AbortError' })
})
it('keeps signed addresses out of every local playlist and binds parts to the session', async () => {
  vi.stubGlobal('fetch', async (raw: string, options: RequestInit) => {
    const u = new URL(raw)
    if (u.pathname.endsWith('/view')) return Response.json({ code: 0, data: { cid: 12, bvid: 'BVdemo' } })
    if (u.pathname.endsWith('/nav'))
      return Response.json({
        data: {
          wbi_img: {
            img_url: 'https://i0.hdslb.com/' + 'a'.repeat(32) + '.png',
            sub_url: 'https://i0.hdslb.com/' + 'b'.repeat(32) + '.png'
          }
        }
      })
    if (u.pathname.endsWith('/playurl'))
      return Response.json({ code: 0, data: { ...data, timelength: 5000 } })
    const range = new Headers(options.headers).get('range')
    if (range === 'bytes=0-75') return okRange(header(!u.pathname.includes('30280')))
    expect(range).toBe('bytes=76-99')
    return okRange(Buffer.from('0000moof0000mdat00000000'), 76)
  })
  const report = vi.fn()
  const request = (token: string, session = '5') => biliStream(song, token, session, 480, signal, report)
  const master = await (await request('index.m3u8')).text()
  expect(master).toContain('TYPE=AUDIO')
  expect(master).not.toMatch(/private|bilivideo/)
  const token = master.match(/[\da-f-]{36}-v32\.m3u8/)![0]
  const list = await (await request(token)).text()
  expect(list).not.toMatch(/private|bilivideo/)
  const fragment = list.match(/[\da-f-]{36}-v32-1\.m4s/)![0]
  expect((await request(fragment, '6')).status).toBe(404)
  expect((await request(fragment.replace('-1.', '-2.'))).status).toBe(404)
  expect(report).not.toHaveBeenCalled()
  expect((await request(fragment)).headers.get('content-type')).toBe('video/mp4')
  expect(report).toHaveBeenCalledWith(expect.objectContaining({ transport: 'DASH', returned: 32 }))
})
