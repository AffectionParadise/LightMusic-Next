import { afterEach, expect, it, vi } from 'vitest'
import { biliComments } from '../../src/services/catalogue/biliComments'
import { biliRequests } from '../../src/services/integrations/biliRead'
import { publishListener, type AccountClient } from '../../src/services/integrations/sourceAccount'
import { resolveMedia } from '../../src/services/media/mediaSources'
import { audioDetails, parts, videoDetails } from '../../src/services/sources/bi/details'

const bvid = 'BV17x411w7KC'
const cdn = 'https://a.bilivideo.com/test.mp4'
const view = {
  bvid,
  aid: 77,
  cid: 11,
  title: 'Test',
  duration: 120,
  owner: { name: 'Author' },
  rights: { download: 1 },
  pages: [
    { page: 1, cid: 11, part: 'One', duration: 50 },
    { page: 2, cid: 22, part: 'Two', duration: 70 }
  ]
}
const sessions: AbortController[] = []
function account() {
  const controller = new AbortController()
  sessions.push(controller)
  const transport = vi.fn(async (url: string, init: RequestInit) => {
    const path = new URL(url).pathname
    expect(new Headers(init.headers).get('Referer')).toBe('https://www.bilibili.com/')
    expect(init.signal).toBeDefined()
    const ok = (data: unknown) => Response.json({ code: 0, data })
    if (path.endsWith('/nav')) {
      const image = 'https://i0.hdslb.com/' + 'a'.repeat(32) + '.png'
      return ok({ wbi_img: { img_url: image, sub_url: image } })
    }
    if (path.endsWith('/view/detail')) return ok({ View: view, Tags: [] })
    if (path.endsWith('/view')) return ok(view)
    if (path.endsWith('/song/info')) return ok({ id: 42, title: 'Audio', author: 'Test', duration: 61 })
    if (path.endsWith('/web/url')) return ok({ sid: 42, size: 120000, cdns: [cdn] })
    if (path.endsWith('/playurl')) return ok({ bvid, cid: 22, timelength: 70000, durl: [{ url: cdn }] })
    if (path.endsWith('/reply/wbi/main'))
      return ok({
        replies: [{ oid: 77, type: 1, rpid: 4, rcount: 1, content: { message: 'comment' } }],
        cursor: { all_count: 8, is_end: false, pagination_reply: { next_offset: 'next' } }
      })
    if (path.endsWith('/reply/reply')) return ok({ replies: [{ oid: 77, type: 1, rpid: 5, root: 4 }] })
    return ok([])
  })
  const client: AccountClient = { signal: controller.signal, fetch: transport, csrf: async () => '' }
  return { client, transport, controller }
}
afterEach(() => {
  for (const controller of sessions.splice(0)) controller.abort()
  vi.unstubAllGlobals()
})

it('uses the active BI partition for media decisions, never for CDN files', async () => {
  const { client, transport, controller } = account()
  publishListener('BI', { client, user: { id: '1', name: 'Test' } })
  const guest = vi.fn(async () => Response.json({ code: 0, data: view }))
  vi.stubGlobal('fetch', guest)
  const signal = new AbortController().signal
  const audio = (await audioDetails('42', signal)).songs[0]
  const video = (await videoDetails(bvid + '_p2', signal)).songs[0]
  expect((await parts(bvid, 1, signal)).songs[1].id).toBe(video.id)
  await resolveMedia(audio, signal, 128000, 'play')
  await resolveMedia(video, signal, 480, 'download')
  const paths = transport.mock.calls.map(([url]) => new URL(url).pathname)
  expect(paths).toEqual(
    expect.arrayContaining([
      '/x/web-interface/view/detail',
      '/x/web-interface/view',
      '/audio/music-service-c/web/song/info',
      '/audio/music-service-c/web/url',
      '/x/player/wbi/playurl'
    ])
  )
  expect(transport.mock.calls.some(([url]) => url === cdn)).toBe(false)
  expect(guest).not.toHaveBeenCalled()
  controller.abort()
  expect((await parts(bvid, 1, signal)).songs).toHaveLength(2)
  expect(guest).toHaveBeenCalledTimes(1)
})

it('keeps part replies and pagination scoped to their verified session', async () => {
  const { client, transport } = account()
  const next = (page: number, handle?: string, owner?: AccountClient) =>
    biliComments('video', bvid + '_p2_22', false, page, handle, new AbortController().signal, owner)
  const first = await next(1, undefined, client)
  expect(first.cursor).toBeTruthy()
  expect(first.list[0].replies).toEqual([expect.objectContaining({ rpid: 5 })])
  await expect(next(2, first.cursor)).rejects.toThrow('cursor')
  await expect(next(2, first.cursor, account().client)).rejects.toThrow('cursor')
  await expect(next(2, first.cursor, client)).resolves.toMatchObject({ total: 8 })
  expect(transport.mock.calls.filter(([url]) => url.includes('/reply/wbi/main'))).toHaveLength(2)
})

it('rejects foreign origins and stale responses without retrying anonymously', async () => {
  const { client, transport, controller } = account()
  const signal = new AbortController().signal
  const { get } = biliRequests(client)
  for (const url of [
    cdn,
    'https://api.bilibili.com/x/../other',
    'https://api.bilibili.com.example.org/x/test',
    'https://www.bilibili.com/video/1'
  ])
    await expect(get(url, signal)).rejects.toThrow('unsupported')
  expect(transport).not.toHaveBeenCalled()
  const request = get('https://api.bilibili.com/x/web-interface/view?bvid=' + bvid, signal)
  controller.abort()
  await expect(request).rejects.toMatchObject({ name: 'AbortError' })
})
