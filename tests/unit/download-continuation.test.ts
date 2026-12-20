import { afterEach, expect, it, vi } from 'vitest'
import { stream } from '../../src/services/online'
import { NotAvailable } from '../../src/services/media/mediaPolicy'
import { remoteTrack } from '../../src/services/media/remote'

const signal = new AbortController().signal
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it.each([
  'resume',
  'other job',
  'expired',
  'missing',
  'denied',
  'other tier',
  'other id',
  'other tag',
  'changed'
])('continues only the original 5sing download with the same validator (%s)', async (mode) => {
  const id = 'bz_42'
  const source = remoteTrack('FS', id, 'Song', 'Singer')[0]
  const job = {}
  let resolutions = 0
  const requested: string[] = []
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.stubGlobal('fetch', async (input: string, init: RequestInit) => {
    const u = new URL(input)
    if (u.hostname === 'service.5sing.kugou.com') {
      const songid = u.searchParams.get('songid')
      return Response.json({
        code: 1000,
        success: true,
        data: {
          songid,
          songtype: 'bz',
          lqurl: 'https://cdn.kugou.com/' + ++resolutions + '.mp3'
        }
      })
    }
    const h = new Headers(init.headers)
    requested.push(u.pathname)
    const headers = { etag: '"v1"', 'content-type': 'audio/mpeg' }
    if (!h.has('range')) return new Response('ID3-Song', { headers })
    expect(h.get('range')).toBe('bytes=4-')
    expect(h.get('if-range')).toBe(mode === 'other tag' ? '"v2"' : '"v1"')
    if (mode === 'denied') return new Response(null, { status: 403 })
    if (mode === 'missing' && resolutions === 1) return new Response(null, { status: 410 })
    if (mode === 'changed') return new Response('ID3-NewFile', { headers: { ...headers, etag: '"v2"' } })
    return new Response('Song', { status: 206, headers: { ...headers, 'content-range': 'bytes 4-7/8' } })
  })
  const first = await stream(source, null, signal, 128000, 'download', false, false, undefined, job)
  expect(await first.text()).toBe('ID3-Song')
  if (mode === 'expired') vi.setSystemTime(Date.now() + 31000)
  const next = stream(
    mode === 'other id' ? remoteTrack('FS', 'bz_43', 'Song', 'Singer')[0] : source,
    'bytes=4-',
    signal,
    mode === 'other tier' ? 320000 : 128000,
    'download',
    false,
    false,
    mode === 'other tag' ? '"v2"' : '"v1"',
    mode === 'other job' ? {} : job
  )
  if (mode === 'denied') await expect(next).rejects.toThrow(NotAvailable)
  else {
    const part = await next
    expect(part.status).toBe(mode === 'changed' ? 200 : 206)
    expect(await part.text()).toBe(mode === 'changed' ? 'ID3-NewFile' : 'Song')
  }
  const same = ['resume', 'denied', 'changed'].includes(mode)
  expect(resolutions).toBe(same ? 1 : 2)
  expect(requested).toEqual([
    '/1.mp3',
    ...(mode === 'missing' ? ['/1.mp3'] : []),
    same ? '/1.mp3' : '/2.mp3'
  ])
})

it.each(['https', 'http', 'loop', 'unknown', 'preview', 'login'])(
  'validates redirects before resuming a confirmed Qishui rendition (%s)',
  async (mode) => {
    const t = remoteTrack('QS', '52', 'Song', 'Singer', 'Album', 180)[0]
    const requested: string[] = []
    vi.stubGlobal('fetch', async (input: string, init: RequestInit) => {
      const u = new URL(input)
      if (u.hostname === 'beta-luna.douyin.com')
        return Response.json({
          seo_track: { track: { id: '52', duration: 180000 } },
          track_player: { url_player_info: 'https://vod-luna.douyin.com/song' }
        })
      if (u.hostname === 'vod-luna.douyin.com')
        return Response.json({
          Result: {
            Data: {
              PlayInfoList: [
                {
                  Quality: 'medium',
                  Duration: 180,
                  MainPlayUrl: 'https://v.douyinvod.com/one',
                  BackupPlayUrl: 'https://v.douyinvod.com/two'
                }
              ]
            }
          }
        })
      requested.push(u.href)
      expect(new Headers(init.headers).get('range')).toBe('bytes=512-')
      if (u.pathname === '/one') {
        const location =
          mode === 'loop'
            ? '/one'
            : mode === 'unknown'
              ? 'https://invalid.example/audio'
              : mode === 'login' || mode === 'preview'
                ? '/' + mode + '/audio'
                : mode + '://b.douyinvod.com/new'
        return new Response(null, { status: 302, headers: { location, 'content-type': 'text/html' } })
      }
      return new Response(new Uint8Array(999488), {
        status: 206,
        headers: {
          'content-type': 'audio/mp4',
          'content-range': 'bytes 512-999999/1000000',
          etag: '"song"'
        }
      })
    })
    const task = stream(t, 'bytes=512-', signal, 128000, 'download', false, false, '"song"')
    if (mode === 'login' || mode === 'preview') {
      await expect(task).rejects.toThrow(NotAvailable)
      expect(requested).toEqual(['https://v.douyinvod.com/one'])
    } else {
      const response = await task
      expect(response.status).toBe(206)
      expect(requested).toEqual([
        'https://v.douyinvod.com/one',
        ['http', 'https'].includes(mode) ? 'https://b.douyinvod.com/new' : 'https://v.douyinvod.com/two'
      ])
      await response.body?.cancel()
    }
  }
)
