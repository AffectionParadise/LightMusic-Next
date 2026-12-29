import { liveResponse } from '../../src/services/sources/xm/live'
import { artistPage } from '../../src/services/sources/kw/artist'
import { podcastMode, podcastPage } from '../../src/services/sources/xm/podcast'
import { albumPictures } from '../../src/services/catalogue/gallery'
import { sodaArtist } from '../../src/services/catalogue/sodaArtist'
import { bindKugou } from '../../src/services/integrations/kgSession'
import { miguInfo } from '../../src/services/catalogue/miguInfo'
import { afterEach, expect, it, vi } from 'vitest'
import {
  accountReadAllowed,
  readFetch,
  withAccountReads
} from '../../src/services/integrations/accountReads'
import { publishListener, type AccountClient } from '../../src/services/integrations/sourceAccount'
import { body, remoteTrack } from '../../src/services/media/remote'
import { comments } from '../../src/services/catalogue/comments'
import { resolveMedia } from '../../src/services/media/mediaSources'
import { discover } from '../../src/services/catalogue/discover'
import type { AccountSource } from '../../src/shared/sourceAccounts'

const cases: [AccountSource, string][] = [
  ['NC', 'music.163.com/api/artist/head/info/get?id=1'],
  ['KG', 'mobiles.kugou.com/api/v3/album/info?albumid=1'],
  ['QQ', 'u.y.qq.com/cgi-bin/musicu.fcg'],
  ['KW', 'wapi.kuwo.cn/api/www/album/albumInfo'],
  ['MG', 'app.c.nf.migu.cn/MIGUM3.0/strategy/pc/listen/v1.0'],
  ['QI', 'music.91q.com/v1/song/tracklink'],
  ['QS', 'api.qishui.com/luna/pc/playlist/detail'],
  ['FS', '5sservice.kugou.com/song/getsongurl'],
  ['ME', 'www.missevan.com/sound/getsound'],
  ['XM', 'www.ximalaya.com/revision/play/v1/audio'],
  ['HK', 'haokan.baidu.com/v?vid=5'],
  ['GG', 'www.gggmusic.com/thread-5-2.htm'],
  ['DB', 'movie.douban.com/subject/5/comments/'],
  ['DT', 'www.duitang.com/napi/vienna/blog/by_album/'],
  ['FA', 'www.chatcyf.com/radio/'],
  ['HF', 'www.hifiti.net/music/1'],
  ['LZ', 'www.lizhinb.com/api/v1/music/session']
]
const controllers: AbortController[] = []
function login(source: AccountSource, fetch: AccountClient['fetch'], id = '12') {
  const c = new AbortController()
  controllers.push(c)
  const client = { fetch, signal: c.signal, csrf: async () => '' }
  publishListener(source, { client, user: { id, name: 'Fixture' } })
  return c
}
afterEach(() => {
  for (const c of controllers.splice(0)) c.abort()
  vi.unstubAllGlobals()
})
it.each(cases)('%s confines first-party metadata to its own verified account', async (source, path) => {
  const url = 'https://' + path
  const controller = new AbortController()
  const guest = vi.fn(async () => new Response('guest'))
  const member = vi.fn(async (_url: string, _init: RequestInit) => new Response('member'))
  vi.stubGlobal('fetch', guest)
  const read = () => withAccountReads(source, () => body(url, controller.signal))
  expect(await read()).toBe('guest')
  const session = login(source, member)
  expect(await read()).toBe('member')
  expect(member).toHaveBeenCalledWith(
    url,
    expect.objectContaining({ redirect: 'error', credentials: 'include', signal: controller.signal })
  )
  for (const other of cases) if (other[0] !== source) expect(accountReadAllowed(other[0], url)).toBe(false)
  expect(
    await withAccountReads(source, () => body('https://cdn.example.org/a.mp3', controller.signal))
  ).toBe('guest')
  expect(member).toHaveBeenCalledTimes(1)
  session.abort()
  expect(await read()).toBe('guest')
})
it('does not extend login to public websites, legacy insecure APIs, login requests, mirrors or delivery hosts', () => {
  for (const url of [
    'http://wapi.kuwo.cn/api/www/album/albumInfo',
    'https://wapi.kuwo.cn.example.org/api/www/a',
    'https://user@wapi.kuwo.cn/api/www/a',
    'https://wapi.kuwo.cn:8443/api/www/a',
    'https://wapi.kuwo.cn/api/../login',
    'https://nplserver.kuwo.cn/pl.svc?op=getlistbyuid',
    'https://mobileapi.5sing.kugou.com/song/getSongUrl',
    'https://www.chatcyf.com/wp-admin/admin-ajax.php?action=other',
    'https://www.hifiti.net/user/login',
    'https://www.yinyuetai.com/',
    'https://music.taihe.com/v1/song/info',
    'https://vod-luna.douyin.com/',
    'https://static.missevan.com/sound/a.m3u8'
  ])
    for (const [source] of cases) expect(accountReadAllowed(source, url)).toBe(false)
})
it('does not retry an authenticated denial as a guest or publish a stale answer after changing accounts', async () => {
  const guest = vi.fn()
  vi.stubGlobal('fetch', guest)
  const url = 'https://haokan.baidu.com/v?vid=5'
  login('HK', async () => new Response(null, { status: 403 }))
  await expect(withAccountReads('HK', () => body(url, new AbortController().signal))).rejects.toThrow(
    'HTTP 403'
  )
  const pending = withAccountReads('HK', () => readFetch(url, {}))
  login('HK', async () => Response.json({}))
  await expect(pending).rejects.toThrow('changed')
  expect(guest).not.toHaveBeenCalled()
})
it('keeps parallel comments, detail and media decisions scoped to the right source and user', async () => {
  const guest = vi.fn()
  vi.stubGlobal('fetch', guest)
  const signal = new AbortController().signal
  const kw = vi.fn(async (raw: string, init: RequestInit) => {
    const u = new URL(raw)
    if (u.hostname === 'comment.kuwo.cn') {
      expect(u.searchParams.get('uid')).toBe('61')
      expect(new Headers(init.headers).get('Referer')).toBe('https://www.kuwo.cn/')
      return Response.json({ rows: [], total: 0 })
    }
    expect(u.hostname).toBe('mobi.kuwo.cn')
    expect(u.searchParams.get('user')).toBe('61')
    return Response.json({ code: 200, data: { rid: 11, duration: 20, url: 'https://a.kuwo.cn/test.mp3' } })
  })
  const lz = vi.fn(async () => Response.json({ album: { slug: 'demo', title: 'Demo' }, tracks: [] }))
  login('KW', kw, '61')
  login('LZ', lz, '62')
  const track = remoteTrack('KW', '11', 'Test', 'Artist', 'Album', 20)[0]
  const [page, reply, ...links] = await Promise.all([
    discover('albumId', 'demo', 1, signal, 'LZ'),
    comments('KW', 'new.song.11', 1, signal),
    resolveMedia(track, signal, 128000, 'play'),
    resolveMedia(track, signal, 128000, 'download')
  ])
  expect(page.album?.item.name).toBe('Demo')
  expect(reply.threads).toEqual([])
  expect(links).toEqual(['https://a.kuwo.cn/test.mp3', 'https://a.kuwo.cn/test.mp3'])
  expect(kw).toHaveBeenCalledTimes(3)
  expect(lz).toHaveBeenCalledTimes(1)
  expect(guest).not.toHaveBeenCalled()
})
it('uses HTTPS for signed 5sing comments and preserves HTTP only for its public client', async () => {
  const replies = vi.fn(async () => Response.json({ data: { comments: [], page: { totalCount: 0 } } }))
  vi.stubGlobal('fetch', replies)
  const member = vi.fn(async () => Response.json({ data: { comments: [], page: { totalCount: 0 } } }))
  const call = () => comments('FS', 'new.song.yc_77', 1, new AbortController().signal)
  await call()
  login('FS', member)
  await call()
  expect(replies).toHaveBeenCalledOnce()
  expect(member).toHaveBeenCalledWith(
    expect.stringMatching(/^https:\/\/5sservice\.kugou\.com\/yc\/comments\/list1/),
    expect.anything()
  )
})

it('keeps a guest Migu request separate from another simultaneous signed lookup for the same track', async () => {
  const reply = (account: boolean) =>
    Response.json({ code: '000000', resource: [{ copyrightId: '42', resourceType: 2, account }] })
  const fetch = vi.fn(async () => reply(true))
  const guest = vi.fn(async () => reply(false))
  vi.stubGlobal('fetch', guest)
  login('MG', fetch)
  const signal = new AbortController().signal
  const read = () => miguInfo('42', signal)
  const result = await Promise.all([read(), withAccountReads('MG', read), withAccountReads('MG', read)])
  expect(result.map((row) => row.account)).toEqual([false, true, true])
  expect(fetch).toHaveBeenCalledOnce()
  expect(guest).toHaveBeenCalledOnce()
})

it('keeps KuGou hot and hash-only comments on the verified HTTPS gateway', async () => {
  const controller = new AbortController()
  controllers.push(controller)
  const fetch = vi.fn(async (raw: string, init: RequestInit) => {
    const url = new URL(raw)
    expect(url.origin).toBe('https://gateway.kugou.com')
    expect(new Headers(init.headers).get('x-router')).toBe('m.comment.service.kugou.com')
    expect(url.searchParams.get('kugouid')).toBe('88')
    expect(url.searchParams.get('clienttoken')).toBe('fixture')
    return Response.json({ status: 1, count: 0, list: [] })
  })
  const client = { signal: controller.signal, fetch, csrf: async () => '' }
  bindKugou(client, { userid: '88', name: 'Test', mid: '1', token: 'fixture' })
  publishListener('KG', { client, user: { id: '88', name: 'Test' } })
  for (const order of ['hot', 'new'])
    await comments('KG', order + '.song.' + 'a'.repeat(32), 1, controller.signal)
  expect(fetch).toHaveBeenCalledTimes(2)
})

it('uses a partition-owned LZ session even without another Set-Cookie response', async () => {
  const fetch = vi.fn(async (raw: string, init: RequestInit) => {
    expect(new Headers(init.headers).has('Cookie')).toBe(false)
    if (raw.endsWith('session')) return Response.json({ csrf: 'test', qualities: ['standard'] })
    expect(new Headers(init.headers).get('X-CSRF-TOKEN')).toBe('test')
    return Response.json({ trackId: 25, url: 'https://media.tinglizhi.com/test.m4a' })
  })
  login('LZ', fetch)
  const signal = new AbortController().signal
  const track = remoteTrack('LZ', '25', 'Test', 'Test', 'Album', 10)[0]
  for (const purpose of ['play', 'download'] as const)
    await expect(resolveMedia(track, signal, 128000, purpose)).resolves.toBe(
      'https://media.tinglizhi.com/test.m4a'
    )
  expect(fetch).toHaveBeenCalledTimes(4)
})

it('reports a missing comment page without claiming there are zero comments', async () => {
  login('LZ', async () => new Response(null, { status: 404 }))
  const data = await comments('LZ', 'new.song.42', 1, new AbortController().signal)
  expect(data.commentUnavailable).toBe('missingPage')
  expect(data.total).toBeUndefined()
  expect(data.threads).toBeUndefined()
})

it('accepts an explicitly empty Qishui page while retaining provider errors and incomplete responses', async () => {
  const signal = new AbortController().signal
  let data = {}
  const read = () => comments('QS', 'new.song.42', 1, signal)
  const transport = async () => Response.json(data)
  vi.stubGlobal('fetch', transport)
  for (const signed of [false, true]) {
    if (signed) login('QS', transport)
    data = { count: 0, has_more: false, status_info: {} }
    await expect(read()).resolves.toMatchObject({ threads: [], total: 0, more: false })
    data = { count: 0, has_more: false, status_info: { status_code: 403 } }
    await expect(read()).rejects.toThrow('restricted')
    data = { count: 0 }
    await expect(read()).rejects.toThrow('schema')
  }
})

it('keeps the guest artist snapshot separate when continuing a Kuwo page after login', async () => {
  const signal = new AbortController().signal
  function list(start: number, n: number) {
    return Response.json({
      total: 60,
      musiclist: Array.from({ length: n }, (_, i) => ({
        musicrid: 'MUSIC_' + (start + i),
        artistid: 336,
        artist: 'Artist',
        name: 'Song ' + (start + i)
      }))
    })
  }
  vi.stubGlobal('fetch', async () => list(1, 60))
  const read = (page: number) => withAccountReads('KW', () => artistPage('336', page, signal))
  await read(1)
  const signed = login('KW', async () => list(101, 30))
  expect((await read(2)).songs[0].title).toBe('Song 101')
  signed.abort()
  expect((await read(2)).songs[0].title).toBe('Song 31')
})

it('isolates podcast pages and feed modes on login, account change and logout', async () => {
  const signal = new AbortController().signal
  const feed = (name: string) => async () =>
    new Response(
      '<rss><channel><link>https://www.ximalaya.com/album/56</link><title>Station</title>' +
        '<item><link>https://www.ximalaya.com/sound/42</link><title>' +
        name +
        '</title><itunes:duration>01:00</itunes:duration><enclosure url="https://jt.ximalaya.com/test.m4a"/>' +
        '</item></channel></rss>'
    )
  const read = () => withAccountReads('XM', () => podcastPage('56', 1, false, signal, 'restricted'))
  vi.stubGlobal('fetch', feed('guest'))
  expect((await read()).songs[0].title).toBe('guest')
  login('XM', feed('first'))
  await withAccountReads('XM', async () => expect(podcastMode('56')).toBeUndefined())
  expect((await read()).songs[0].title).toBe('first')
  const stats = await discover('xmFeed', '56_0', 1, signal, 'XM')
  expect(stats.songs[0].title).toBe('first')
  const next = login('XM', feed('second'), '27')
  expect((await read()).songs[0].title).toBe('second')
  next.abort()
  expect((await read()).songs[0].title).toBe('guest')
})

it('does not carry opaque cursors between guest and signed galleries or artist pages', async () => {
  const signal = new AbortController().signal
  const calls: string[] = []
  const fetch = async (raw: string) => {
    const params = new URL(raw).searchParams
    if (params.has('after_id')) {
      calls.push('DT-' + params.get('after_id'))
      return Response.json({ status: 1, data: { object_list: [], more: 1, after: '82' } })
    }
    calls.push('QS-' + params.get('cursor'))
    return Response.json({ tracks: [], next_cursor: '74', has_more: true })
  }
  vi.stubGlobal('fetch', fetch)
  const read = async (page: number) => {
    await withAccountReads('DT', () => albumPictures('51', page, signal))
    await withAccountReads('QS', () => sodaArtist('52', page, false, signal))
  }
  await read(1)
  login('DT', fetch)
  login('QS', fetch)
  await read(2)
  expect(calls).toEqual(['DT-', 'QS-0', 'DT-', 'DT-82', 'QS-30'])
})

it('binds station metadata and segment handles to the current account without sending cookies to the CDN', async () => {
  const signal = new AbortController().signal
  const t = remoteTrack('XM', 'fm_1042', 'Station', '')[0]
  const data = { id: 1042, name: 'Station', playUrl: { ts64: 'https://live.ximalaya.com/test.m3u8' } }
  const api = vi.fn(async () => Response.json({ ret: 0, data }))
  const session = login('XM', api)
  const cdn = vi.fn(async (url: string, init: RequestInit) => {
    expect(new URL(url).hostname).toBe('live.ximalaya.com')
    expect(init.credentials).not.toBe('include')
    return new Response(
      '#EXTM3U\n#EXT-X-MEDIA-SEQUENCE:3\n#EXTINF:7,\nhttps://broadcast.tx.xmcdn.com/3.ts\n'
    )
  })
  vi.stubGlobal('fetch', cdn)
  const index = await liveResponse(t, 'index.m3u8', '1', signal)
  const part = (await index.text()).match(/([\w-]+\.ts)\?/)![1]
  expect(api).toHaveBeenCalledOnce()
  session.abort()
  await expect(liveResponse(t, part, '1', signal)).rejects.toThrow('id')
  expect(cdn).toHaveBeenCalledOnce()
})
