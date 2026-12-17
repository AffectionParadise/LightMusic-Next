import { afterEach, expect, it, vi } from 'vitest'
import { meAudio, meHls, releaseAudioLists } from '../../src/services/media/meAudio'
import { dashHeader, dashList } from '../../src/services/media/meDash'
import { NotAvailable } from '../../src/services/media/mediaPolicy'
import type { Local } from '../../src/shared/model'

const signal = new AbortController().signal
const track: Local = {
  id: 'me-25',
  title: '节目',
  source: 'ME',
  remote: { id: '25' },
  duration: 8,
  artist: '主播',
  album: '',
  format: 'ME'
}
function fixture(version = 0, skip = 0) {
  const init = Buffer.from('0000ftypmoovmp4a')
  const offset = version === 0 ? 32 : 40
  const index = Buffer.alloc(offset + 24)
  index.writeUInt32BE(index.length)
  index.write('sidx', 4)
  index[8] = version
  index.writeUInt32BE(1000, 16)
  index.writeUInt32BE(skip, offset - 8)
  index.writeUInt16BE(2, offset - 2)
  for (const at of [offset, offset + 12]) {
    index.writeUInt32BE(16, at)
    index.writeUInt32BE(4000, at + 4)
  }
  const bytes = Buffer.concat([init, index])
  const audio = {
    id: 128,
    mime_type: 'audio/mp4',
    codecs: 'mp4a.40.2',
    base_url: 'https://test.bilivideo.com/play.m4s?token=private',
    size: bytes.length + skip + 32,
    segment_base: { initialization: '0-15', index_range: '16-' + (bytes.length - 1) }
  }
  return { bytes, audio }
}
function setup(audio: object[], fields: Record<string, unknown> = {}) {
  const fetch = vi.fn().mockResolvedValueOnce(
    Response.json({
      success: true,
      info: { sound: { id: 25, download: 0, dash: { audio }, ...fields } }
    })
  )
  vi.stubGlobal('fetch', fetch)
  return fetch
}
function partial(bytes: Buffer, size: number) {
  return new Response(new Uint8Array(bytes), {
    status: 206,
    headers: { 'Content-Range': 'bytes 0-' + (bytes.length - 1) + '/' + size }
  })
}
afterEach(() => {
  releaseAudioLists()
  vi.unstubAllGlobals()
})

it.each([0, 1])(
  'maps SIDX v%i offsets relative to the index end, excluding the index and padding',
  (version) => {
    const { bytes, audio } = fixture(version, 5)
    const start = bytes.length + 5
    const { parts, target } = dashList(dashHeader(audio), bytes, 8)
    expect(target).toBe(4)
    expect(parts.map((p) => [p.kind, p.duration, p.range])).toEqual([
      ['init', 0, { start: 0, end: 15, total: audio.size }],
      ['m4s', 4, { start, end: start + 15, total: audio.size }],
      ['m4s', 4, { start: start + 16, end: start + 31, total: audio.size }]
    ])
  }
)

it('rejects malformed, nested, truncated, out-of-file and incomplete programme indexes', () => {
  const { bytes, audio } = fixture()
  const header = dashHeader(audio)
  for (const [at, value] of [
    [16, 0],
    [20, 0],
    [24, 0x02000000],
    [32, 0],
    [40, 999],
    [44, 0],
    [48, 0x80000010],
    [48, 0],
    [48, 17],
    [52, 0]
  ]) {
    const bad = Buffer.from(bytes)
    bad.writeUInt32BE(value, at)
    expect(() => dashList(header, bad, 8)).toThrow(NotAvailable)
  }
  const large = fixture(1)
  large.bytes.writeBigUInt64BE(2n ** 56n, 16 + 28)
  expect(() => dashList(dashHeader(large.audio), large.bytes, 8)).toThrow(NotAvailable)
  expect(() => dashList(header, bytes.subarray(0, -1), 8)).toThrow(NotAvailable)
  for (const duration of [0, Infinity, NaN, 120])
    expect(() => dashList(header, bytes, duration)).toThrow(NotAvailable)
})

it('requires a trusted, complete HTTPS audio/mp4 representation and adjacent bounded ranges', () => {
  const { audio } = fixture()
  for (const fields of [
    { base_url: 'https://test.bilivideo.com.example.org/play.m4s' },
    { base_url: 'https://user@www.missevan.com/play.m4s' },
    { base_url: 'http://test.bilivideo.com/play.m4s' },
    { base_url: 'https://test.bilivideo.com/preview/play.m4s' },
    { codecs: 'avc1' },
    { mime_type: 'video/mp4' },
    { segment_base: { initialization: '0-14', index_range: '16-71' } },
    { segment_base: { initialization: '0-15', index_range: '16-1048576' }, size: 9999999 }
  ])
    expect(() => dashHeader({ ...audio, ...fields })).toThrow(NotAvailable)
})

it('never fetches the protected DASH representations or license references', async () => {
  const { audio } = fixture()
  const fetch = setup(
    [
      { ...audio, id: 64, bilidrm_uri: 'uri:opaque' },
      { ...audio, bilidrm_uri: 'uri:opaque' }
    ],
    { soundurl: 'https://www.missevan.com/x/sound/hls.m3u8' }
  ).mockResolvedValueOnce(new Response('#EXTM3U\n#EXT-X-KEY:METHOD=SAMPLE-AES,URI="skd://opaque"\n'))
  await expect(meAudio(track, 128000, 'play', signal)).rejects.toMatchObject({ detail: 'protected' })
  expect(fetch).toHaveBeenCalledTimes(2)
})

it('rejects mismatched IDs, restricted or trial metadata and download requests before media access', async () => {
  const { audio } = fixture()
  for (const fields of [
    { id: 26 },
    { id: undefined },
    { need_pay: 1 },
    { is_trial: 1 },
    { freeTrialInfo: {} },
    { dash: { audio: [audio], vip: 1 } }
  ]) {
    const fetch = setup([audio], fields)
    await expect(meAudio(track, 128000, 'play', signal)).rejects.toThrow(NotAvailable)
    expect(fetch).toHaveBeenCalledTimes(1)
  }
  for (const fields of [
    { is_preview: 1 },
    { is_encrypted: 1 },
    { pssh: 'opaque' },
    { drm_info: {} },
    { trialInfo: {} },
    { pay_type: 1 }
  ]) {
    const fetch = setup([{ ...audio, ...fields }])
    await expect(meAudio(track, 128000, 'play', signal)).rejects.toThrow(NotAvailable)
    expect(fetch).toHaveBeenCalledTimes(1)
  }
  const fetch = setup([audio], { download: 1 })
  await expect(meAudio(track, 128000, 'download', signal)).rejects.toThrow(NotAvailable)
  expect(fetch).toHaveBeenCalledTimes(1)
})

it('checks actual ranges, container protection and HTTP denial before publishing a playlist', async () => {
  const { audio, bytes } = fixture()
  const protectedBytes = Buffer.from(bytes)
  protectedBytes.write('tenc', 12)
  setup([audio]).mockResolvedValueOnce(partial(protectedBytes, audio.size))
  await expect(meAudio(track, 128000, 'play', signal)).rejects.toMatchObject({ detail: 'protected' })
  setup([audio]).mockResolvedValueOnce(partial(bytes, audio.size + 1))
  await expect(meAudio(track, 128000, 'play', signal)).rejects.toThrow('incomplete')
  setup([audio], { duration: 192809 }).mockResolvedValueOnce(partial(bytes, audio.size))
  await expect(meAudio(track, 128000, 'play', signal)).rejects.toMatchObject({ detail: 'playlist' })
  const fetch = setup([audio, { ...audio, id: 64 }]).mockResolvedValueOnce(
    new Response(null, { status: 403 })
  )
  await expect(meAudio(track, 128000, 'play', signal)).rejects.toThrow('HTTP 403')
  expect(fetch).toHaveBeenCalledTimes(2)
})

it('uses an independently clear rendition from the same permitted response after a protected HLS manifest', async () => {
  const { audio, bytes } = fixture()
  const fetch = setup(
    [
      {
        ...audio,
        id: 128,
        bilidrm_uri: 'uri:protected',
        base_url: 'https://test.bilivideo.com/protected.m4s'
      },
      { ...audio, id: 64 }
    ],
    {
      soundurl: 'https://www.missevan.com/x/sound/hls.m3u8',
      duration: 8000
    }
  )
    .mockResolvedValueOnce(new Response('#EXTM3U\n#EXT-X-KEY:METHOD=SAMPLE-AES,URI="skd://opaque"\n'))
    .mockResolvedValueOnce(partial(bytes, audio.size))
  await expect(meAudio(track, 128000, 'play', signal)).resolves.toMatchObject({
    dash: true,
    url: audio.base_url
  })
  expect(fetch).toHaveBeenCalledTimes(3)
  expect(fetch.mock.calls[2][0]).toBe(audio.base_url)
})

it('selects clear audio by quality and exposes only ephemeral internal playlist identifiers', async () => {
  const { audio, bytes } = fixture()
  const fetch = setup([
    { ...audio, id: 64, base_url: 'https://test.bilivideo.com/low.m4s' },
    audio
  ]).mockResolvedValueOnce(partial(bytes, audio.size))
  const response = await meHls(track, 'index.m3u8', 320000, signal)
  expect(fetch).toHaveBeenLastCalledWith(
    audio.base_url,
    expect.objectContaining({
      redirect: 'error',
      headers: { Range: 'bytes=0-71', 'Accept-Encoding': 'identity' }
    })
  )
  expect(response.headers.get('X-LightMusic-Transport')).toBe('DASH')
  const text = await response.text()
  expect(text).not.toMatch(/bilivideo|token|private/)
  expect(text.match(/light:\/\/hls\/me-25\//g)).toHaveLength(3)
  expect(text).toContain('#EXT-X-MAP')
})
