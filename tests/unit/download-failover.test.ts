import { afterEach, expect, it, vi } from 'vitest'
import { mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Library } from '../../src/main/library/library'
import { Downloads } from '../../src/main/downloads/downloads'
import { remoteTrack } from '../../src/services/media/remote'
import { stream } from '../../src/services/online'
import { canMatchDownload, canRequestDownload } from '../../src/shared/download'
import { miniActions } from '../../src/shared/miniActions'
import { installedSources } from '../../src/shared/sources'

vi.mock('electron', () => ({ dialog: {}, shell: {} }))
vi.mock('../../src/main/worker', () => ({ metadataTask: vi.fn(async () => []) }))
afterEach(() => {
  vi.unstubAllGlobals()
})

const hash = 'a'.repeat(32)
const track = (source: string) => {
  const id = source === 'KG' ? hash : source === 'FS' ? 'yc_13' : source === 'QQ' ? 'songMid' : '13'
  const [t] = remoteTrack(source, id, '歌曲', '歌手', '同版专辑', 120)
  if (source === 'QQ') t.remote!.mediaMid = 'mediaMid'
  return t
}
const radio = '<div id="aplayer1" data-songs="set" data-_nonce="fixture"></div>'
const session = () =>
  Response.json(
    { qualities: ['standard'], csrf: 'test' },
    { headers: { 'set-cookie': 'session=fixture; Path=/' } }
  )
const soda = {
  seo_track: { track: { id: '13', duration: 120000 } },
  track_player: { url_player_info: 'https://vod-luna.douyin.com/info' }
}
const migu = { resource: [{ copyrightId: '13', contentId: '13' }] }
const qq = (rows: unknown[]) => ({ code: 0, req: { code: 0, data: { midurlinfo: rows } } })
const cases: Record<string, unknown[]> = {
  NC: [{ code: 200, data: [{ id: 13, code: 200, fee: 1, url: null }] }],
  KG: [{ status: 2, priv_status: 0, fail_process: ['buy'] }],
  QQ: [qq([])],
  KW: [{ code: 200, data: { rid: '13', url: 'https://cdn.kuwo.cn/n2/73/84/3759149332.mp3' } }],
  MG: [migu, { code: '000000', data: {} }],
  QI: [{ errno: 22000, data: { TSID: '13', duration: 120, path: '' } }],
  QS: [soda, { Result: { Data: { PlayInfoList: [] } } }],
  FS: [{ success: true, data: { songId: '13', canDownload: false } }],
  BI: [{ code: 0, data: { sid: 13, size: 120000, cdns: [] } }],
  LZ: [session, { trackId: 13, url: null }],
  FA: [radio, { msg: { songs: [{ id: 13, url: '' }] } }],
  HF: ['<audio controlslist="nodownload"></audio>'],
  GG: ['<audio controlslist="nodownload"></audio>']
}
function response(payload: unknown) {
  if (typeof payload === 'function') return payload() as Response
  if (typeof payload === 'string') return new Response(payload)
  if (!payload) return new Response(null, { status: 403 })
  return Response.json(payload)
}

it('allows automatic matching for on-demand episodes without offering live radio or video matches', () => {
  for (const source of ['ME', 'XM']) {
    const episode = { ...track(source), noDownload: true }
    expect(canMatchDownload(episode)).toBe(false)
    expect(canMatchDownload(episode, 'automatic')).toBe(true)
    expect(canRequestDownload(episode)).toBe(true)
    expect(miniActions(episode).download).toBe(true)
  }
  const live = { ...track('XM'), format: 'M3U8', noDownload: true }
  expect(canRequestDownload(live)).toBe(false)
  expect(miniActions(live).download).toBe(false)
  expect(canMatchDownload({ ...track('KG'), video: true }, 'automatic')).toBe(false)
})

it('covers every manual song download entry, excluding videos, programmes and image catalogues', () => {
  const audio = installedSources.filter((s) =>
    canMatchDownload({ ...track(s), video: ['HK', 'YY'].includes(s) })
  )
  expect(Object.keys(cases).sort()).toEqual(audio.sort())
})

// Supply the same release as an existing playback candidate. Its download
// still needs a new provider grant and a complete, independently read file.
it.each(Object.keys(cases))('recovers a missing %s download only when enabled', async (source) => {
  const dir = realpathSync.native(mkdtempSync(join(tmpdir(), 'lightmusic-recovery-')))
  const original = track(source)
  const replacement = track(source === 'KW' ? 'KG' : 'KW')
  const bytes = Buffer.alloc(44 + 120 * 8000)
  bytes.write('RIFF')
  bytes.writeUInt32LE(bytes.length - 8, 4)
  bytes.write('WAVEfmt ', 8)
  bytes.writeUInt32LE(16, 16)
  bytes.writeUInt16LE(1, 20)
  bytes.writeUInt16LE(1, 22)
  bytes.writeUInt32LE(8000, 24)
  bytes.writeUInt32LE(8000, 28)
  bytes.writeUInt16LE(1, 32)
  bytes.writeUInt16LE(8, 34)
  bytes.write('data', 36)
  bytes.writeUInt32LE(bytes.length - 44, 40)
  try {
    const lib = new Library(dir)
    lib.folder = dir
    lib.add([original])
    Object.assign(lib.s.prefs, {
      downloadSwitch: false,
      downloadQuality: 128000,
      downloadLyrics: false,
      javaResolvers: false
    })
    const d = new Downloads(
      lib,
      () => {},
      () => ({ duration: 120, replacement })
    )
    const grants: string[] = []
    let replies: unknown[] = []
    vi.stubGlobal('fetch', async (input: string | URL) => {
      const u = new URL(input)
      if (source === 'NC' && u.pathname.endsWith('/v3/song/detail'))
        return Response.json({ code: 200, privileges: [{ id: 13, st: 0, dl: 128000 }] })
      if (replies.length) return response(replies.shift())
      grants.push(u.hostname)
      if (u.hostname === 'mobi.kuwo.cn' && replacement.source === 'KW')
        return Response.json({
          code: 200,
          data: { rid: '13', duration: 120, url: 'https://file.kuwo.cn/full.mp3' }
        })
      if (u.hostname === 'gateway.kugou.com' && replacement.source === 'KG')
        return Response.json({
          status: 1,
          priv_status: 1,
          timeLength: 120,
          url: ['https://cdn.kugou.com/full.mp3']
        })
      if (u.pathname === '/full.mp3')
        return new Response(bytes, { headers: { 'content-type': 'audio/wav' } })
      return response(null)
    })
    replies = [...cases[source]]
    d.add(original.id)
    await vi.waitFor(() => expect(d.running.size).toBe(0))
    expect(replies).toEqual([])
    expect(grants).toEqual([])
    expect(lib.s.jobs[0]).toMatchObject({ state: '失败', reason: '当前来源未开放完整歌曲下载' })
    lib.s.prefs.downloadSwitch = true
    replies = [...cases[source]]
    d.retry(original.id)
    await vi.waitFor(() => expect(d.running.size).toBe(0))
    expect(replies).toEqual([])
    expect(lib.s.jobs[0]).toMatchObject({
      state: '已完成',
      actualSource: replacement.source,
      trackId: original.id
    })
    expect(grants).toEqual(
      source === 'KW' ? ['gateway.kugou.com', 'cdn.kugou.com'] : ['mobi.kuwo.cn', 'file.kuwo.cn']
    )
    expect(lib.data[original.id].source).toBe(source)
    expect(readFileSync(lib.published[original.id]).equals(bytes)).toBe(true)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

it.each(['play', 'download'] as const)('ends an NC preview-only %s request without another lookup', async purpose => {
  const fetch = vi.fn(async () => response({ data: [{ id: 13, code: -110, freeTrialInfo: { end: 30 }, url: null }] }))
  vi.stubGlobal('fetch', fetch)
  await expect(
    stream(track('NC'), null, AbortSignal.timeout(3000), 128000, purpose, false, false)
  ).rejects.toMatchObject({ detail: 'preview' })
  expect(fetch).toHaveBeenCalledOnce()
})

it.each<[string, unknown[]]>([
  ['NC', [{ data: [{ id: 42, code: 200, fee: 1, url: null }] }]],
  ['QQ', [qq([{ songmid: 'other', result: 104003 }])]],
  ['KW', [{ code: 200, data: { rid: '13', needLogin: 1, canDownload: false } }]],
  [
    'QI',
    [{ errno: 22000, data: { TSID: '13', duration: 120, trail_audio_info: { path: 'preview' }, path: '' } }]
  ],
  ['MG', [migu, { code: '000000', data: { auditionsLength: 60 } }]],
  ['QS', [soda, { Result: { Data: { PlayInfoList: [{ Quality: 'medium', Duration: 30 }] } } }]],
  [
    'QS',
    [
      soda,
      { Result: { Data: { PlayInfoList: [{ Quality: 'medium', Duration: 120, PlayAuth: 'required' }] } } }
    ]
  ],
  ['BI', [{ code: 0, data: { sid: 14, size: 120000, cdns: [] } }]],
  ['LZ', [session, { trackId: 13, preview: true, url: null }]],
  ['FA', [radio, { msg: { songs: [{ id: 13, loginRequired: true, url: '' }] } }]],
  ['FS', [{ success: true, data: { songId: '42', canDownload: false } }]]
])('ends the original %s request on identity errors, login and protected responses', async (source, replies) => {
  const inputs = [...replies]
  vi.stubGlobal('fetch', async () => response(inputs.shift()))
  await expect(
    stream(track(source), null, AbortSignal.timeout(3000), 128000, 'download', false, false)
  ).rejects.toMatchObject({ detail: 'unavailable' })
  expect(inputs).toEqual([])
})

it.each<[string, unknown[]]>([
  ['MG', [migu, { code: '000000', data: { song: { copyrightId: '13', duration: 120 }, url: '' } }]],
  [
    'QS',
    [soda, { Result: { Data: { PlayInfoList: [{ Quality: 'medium', Duration: 120, MainPlayUrl: '' }] } } }]
  ]
])(
  'identifies a confirmed full %s rendition without an address only for downloads',
  async (source, replies) => {
    for (const purpose of ['play', 'download'] as const) {
      const inputs = [...replies]
      vi.stubGlobal('fetch', async () => response(inputs.shift()))
      await expect(
        stream(track(source), null, AbortSignal.timeout(3000), 128000, purpose, false, false)
      ).rejects.toMatchObject({ detail: purpose === 'download' ? 'audio-download' : 'unavailable' })
      expect(inputs).toEqual([])
    }
  }
)
