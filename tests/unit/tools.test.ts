import { it, expect, vi, afterEach } from 'vitest'
import {
  collapsedBounds,
  intersects,
  miniAnchor,
  miniBounds,
  miniFrame,
  miniHeightStep,
  miniPanels
} from '../../src/core/mini'
import { legacyDownload, downloadName } from '../../src/shared/download'
import { remoteTrack } from '../../src/services/media/remote'
import { sheetImage, sheets } from '../../src/services/catalogue/sheets'
import { resolveMedia, NotAvailable } from '../../src/services/media/mediaSources'
import { mediaIssue, serviceError } from '../../src/services/online'
import { decode } from '../../src/core/legacy'
import { deflateSync } from 'node:zlib'
afterEach(() => vi.unstubAllGlobals())
const area = { x: -1600, y: -200, width: 1600, height: 1000 }
const normal = { x: -1100, y: 30, width: 480, height: 88 }
it.each([1, 1.25, 1.5, 1.75, 2])('keeps the mini panel aligned to physical pixels at scale %s', (scale) => {
  const step = miniHeightStep(scale)
  expect(Number.isInteger(step * scale)).toBe(true)
  for (const panel of miniPanels) {
    const { rect } = miniFrame(area, normal, panel, 0)
    expect((rect.height - normal.height) % step).toBe(0)
  }
})
it('anchors mini panels on negative coordinates, fits small screens and adapts to queue length', () => {
  const bottom = { ...normal, y: area.y + area.height - 88 }
  const { above, rect } = miniFrame(area, bottom, 'window', 0)
  expect(above).toBe(true)
  expect(rect.y + rect.height).toBe(bottom.y + 88)
  expect(miniFrame(area, normal, 'queue', 1).rect.height).toBeLessThan(
    miniFrame(area, normal, 'queue', 20).rect.height
  )
  expect(miniFrame({ ...area, height: 200 }, { ...normal, y: area.y }, 'queue', 400).rect.height).toBe(200)
  expect(miniFrame(area, bottom, null, 0).rect).toEqual(bottom)
})
it.each(['top', 'bottom', 'left', 'right'])(
  'round trips mini edge %s on a negative display',
  (miniEdge) => {
    const a = { miniEdge, miniPosition: 360, miniWidth: 480 }
    const pos = miniBounds(area, normal, a)
    expect(miniAnchor(area, pos)).toMatchObject(a)
    expect(collapsedBounds(pos, miniEdge, 0)).toEqual(pos)
    const hidden = collapsedBounds(pos, miniEdge, 1)
    expect(intersects(hidden, area)).toBe(true)
    expect(
      intersects(hidden, {
        x: area.x + 10,
        y: area.y + 10,
        width: area.width - 20,
        height: area.height - 20
      })
    ).toBe(false)
  }
)
it('clips a floating player to the new work area and clamps snap/width', () => {
  const free = miniAnchor(area, { ...normal, x: -1587, width: 200 })
  expect(free).toMatchObject({ miniEdge: 'free', miniWidth: 340 })
  expect(miniAnchor(area, { ...normal, x: -1588, width: 740 })).toMatchObject({
    miniEdge: 'left',
    miniWidth: 640
  })
  expect(miniBounds({ x: 0, y: 0, width: 500, height: 450 }, normal, free)).toMatchObject({
    x: 0,
    y: 30,
    width: 340
  })
})
it('reads mini controls and edge numbers from a Java backup', () => {
  const p = decode(
    deflateSync(
      JSON.stringify({
        tasks: [
          {
            name: 'mv',
            type: 1,
            mvInfo: { id: '123', source: 0, name: 'mv' },
            dest: 'movie.mp4',
            status: 1
          }
        ],
        miniEdge: 4,
        miniPosition: 250,
        miniWidth: 560,
        showFobButton: true,
        showSheetButton: false
      })
    ),
    true
  ).prefs
  expect(p).toMatchObject({
    miniEdge: 'right',
    miniPosition: 250,
    miniWidth: 560,
    showSeekButtons: true,
    showSheetButton: false
  })
})
it('rejects path and device names and only accepts typed suffixes', () => {
  for (const name of [
    '..',
    'COM1.txt',
    'aux.mp3',
    'file:stream',
    'a/b.mp3',
    'b.',
    't' + String.fromCharCode(0)
  ])
    expect(downloadName(name)).toBeUndefined()
  expect(legacyDownload('/tmp/song.MP3', 'flac', 'lml', false)).toEqual({
    previousName: 'song.MP3',
    format: 'mp3',
    lyricFormat: 'lml'
  })
  expect(legacyDownload('a', 'cmd', 'exe', true).format).toBeUndefined()
})
it('scopes preview identifiers to one song, deduplicates rows and only proxies sheet images', async () => {
  const track = remoteTrack('NC', 122, 'title', 'artist')[0]
  const get = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({
        code: 200,
        data: {
          musicSheetSimpleInfoVOS: [
            { id: 5, name: '琴谱', coverImageUrl: 'https://example.com/no', bpm: 120 },
            { id: 5, name: 'dup' },
            { id: '../', name: 'bad' }
          ]
        }
      })
    )
    .mockResolvedValueOnce(
      Response.json({
        code: 200,
        data: [{ url: 'https://p1.music.126.net/page.png' }, { url: 'https://example.com/bad.png' }]
      })
    )
  vi.stubGlobal('fetch', get)
  await expect(sheets(track, '5')).rejects.toThrow('Unknown')
  const list = await sheets(track)
  expect(list.rows).toHaveLength(1)
  expect(list.rows[0].cover).toBeUndefined()
  await expect(sheets({ ...track }, '5')).rejects.toThrow('Unknown')
  const preview = await sheets(track, '5')
  expect(preview.images).toHaveLength(1)
  expect(sheetImage(preview.images[0].split('/').at(-1)!)).toBe('https://p1.music.126.net/page.png')
  expect(get).toHaveBeenCalledTimes(2)
})
it('keeps Migu playback independent of download rights, sends public channel metadata and refuses previews', async () => {
  const track = remoteTrack('MG', 'abc', 'title', 'artist', 'album', 180)[0]
  const sample = 'https://freetyst.nf.migu.cn/song.mp3'
  const detail = () => Response.json({ resource: [{ contentId: 12, vipType: '', auditionsType: '00' }] })
  let flag = 0
  const fetcher = vi.fn(async (url: string, init: RequestInit) => {
    if (url.includes('resourceinfo')) return detail()
    expect(init.headers).toMatchObject({ channel: '0146832', language: 'Chinese' })
    expect(init.redirect).toBe('manual')
    expect(url).toContain('toneFlag=PQ')
    return Response.json({
      code: '000000',
      data: { url: sample, freeListenType: flag, song: { duration: 180 } }
    })
  })
  vi.stubGlobal('fetch', fetcher)
  const play = () => resolveMedia(track, AbortSignal.timeout(1000), 128000, 'play')
  await expect(play()).resolves.toBe(sample)
  await expect(resolveMedia(track, AbortSignal.timeout(1000), 128000, 'download')).rejects.toBeInstanceOf(
    NotAvailable
  )
  expect(fetcher).toHaveBeenCalledTimes(3)
  flag = 1
  await expect(play()).rejects.toBeInstanceOf(NotAvailable)
})
it('separates certificate errors, access restrictions, timeouts and playlists from an empty catalogue', () => {
  const tls = new TypeError('fetch failed', { cause: { code: 'ERR_TLS_CERT_ALTNAME_INVALID' } })
  expect(serviceError(tls)).toBe('certificate')
  expect(mediaIssue(tls, false)).toContain('证书')
  expect(mediaIssue(Error('HTTP 403'), false)).toContain('限制')
  expect(mediaIssue(Error('network'), true, true)).toContain('timed out')
  expect(mediaIssue(new NotAvailable('playlist'), false)).toContain('分段')
})
