import { expect, it } from 'vitest'
import { account as hf } from '../../src/services/sources/hf/account'
import { account as fa } from '../../src/services/sources/fa/account'
import type { AccountClient } from '../../src/services/integrations/sourceAccount'

const user = { id: '7', name: 'Listener' }
const client = (
  host: string,
  answer: (url: URL, headers: Headers) => Response,
  signal = new AbortController().signal
): AccountClient => ({
  signal,
  csrf: async () => '',
  async fetch(raw, init) {
    const url = new URL(raw)
    expect(url.origin).toBe('https://www.' + host)
    expect(init.signal).toBe(signal)
    expect(init.method || 'GET').toBe('GET')
    expect(init.body).toBeUndefined()
    return answer(url, new Headers(init.headers))
  }
})
const forum = (content = '', uid = '7') =>
  '<script>var forumarr = {}; var forum_alias = {"1":"music","2":"album"}; var uid = ' +
  uid +
  ';</script>' +
  '<header id="header"><a href="my"><span class="username">Listener</span></a></header>' +
  content
const menu = '<nav class="nav"><a href="my/thread">发布</a><a href="/my/favorite">收藏</a></nav>'
const threads =
  '<ul class="threadlist">' +
  '<li class="thread"><a href="music/11">Song - Artist</a></li>' +
  '<li class="thread"><a href="album/12">Album</a></li>' +
  '<li class="thread"><a href="https://example.org/music/13">External</a></li>' +
  '<li class="thread"><a href="/music/11">Duplicate</a></li></ul>'
const forumClient = (html: string) => client('hifiti.net', () => new Response(html))

it('HF verifies the configured viewer and refuses maintenance, visitor, ambiguous or public pages', async () => {
  expect(await hf.self(forumClient(forum()))).toEqual(user)
  expect(
    await hf.self(
      forumClient(forum('<main><p>网站维护中</p><div class="thread"><h4>维护升级中</h4></div></main>'))
    )
  ).toEqual(user)
  for (const [html, error] of [
    [forum('<h4>大版本维护升级中</h4>', '0'), 'maintenance'],
    [
      '<div class="card-body text-center"><h4 class="card-title">大版本维护升级中（时间未知）</h4></div>',
      'maintenance'
    ],
    [forum('<a href="user/7">someone</a>', '0'), 'expired'],
    [forum() + forum(), 'unavailable'],
    [forum().replace('var uid = 7;', 'var uid = 7; var uid = 8;'), 'invalid'],
    [forum().replace('id="header"', ''), 'invalid'],
    ['<script>var uid = 7;</script>', 'unavailable']
  ])
    await expect(hf.self(forumClient(html))).rejects.toThrow(error)
})

it('HF reads only menu-backed lists and selects related posts from the same signed-in site', async () => {
  const paths: string[] = []
  const c = client('hifiti.net', (url) => {
    paths.push(url.pathname)
    if (url.pathname === '/my') return new Response(forum(menu))
    if (url.pathname === '/music/11')
      return new Response(
        forum(
          '<div class="relate_post"><a href="music/11">seed</a><a href="music/14">New - Artist</a></div><a href="music/17">unrelated</a>'
        )
      )
    return new Response(forum(threads + '<div class="pagination"><a href="my/favorite/2">Next</a></div>'))
  })
  expect(await hf.feed(c, user, 'collection', 1)).toMatchObject({
    more: true,
    missing: 3,
    items: [{ song: { source: 'HF', title: 'Song', artist: 'Artist', remote: { id: '11' } } }]
  })
  expect(await hf.feed(c, user, 'topics', 2)).toMatchObject({ more: false, missing: 3 })
  expect(await hf.feed(c, user, 'fm', 1)).toMatchObject({ items: [{ song: { remote: { id: '14' } } }] })
  expect(paths).toEqual(['/my', '/my/favorite', '/my', '/my/thread/2', '/my', '/my/favorite', '/music/11'])
})

it('HF distinguishes an empty list, an unavailable collection, a cross-site link and a user change', async () => {
  expect(
    await hf.feed(forumClient(forum(menu + '<ul class="threadlist">暂无收藏</ul>')), user, 'collection', 1)
  ).toEqual({ items: [], missing: 0, more: false })
  for (const content of [
    menu,
    menu + '<ul class="threadlist"></ul>',
    menu.replace('/my/favorite', 'https://example.org/my/favorite') + threads
  ])
    await expect(hf.feed(forumClient(forum(content)), user, 'collection', 1)).rejects.toThrow(
      'privateListUnavailable'
    )
  await expect(hf.feed(forumClient(forum(menu, '9')), user, 'collection', 1)).rejects.toThrow('changed')
})

const base = 'https://www.chatcyf.com'
const post = (id: number, category = 45) => ({
  id,
  status: 'publish',
  type: 'post',
  categories: [category],
  link: base + '/topics/' + id + '/',
  title: { rendered: '<b>Clip</b> &amp; more' }
})
const member = (content: string) =>
  '<body class="logged-in"><main class="user-main"><a href="/topics/19/">Unrelated</a>' +
  '<div class="user-postlist">' +
  content +
  '</div></main></body>'
const collected =
  '<a href="/topics/11/">Clip</a><a href="/topics/12/">Post</a><a href="/topics/13/">Draft</a>' +
  '<a href="/topics/14/">Wrong link</a><a href="/topics/11/">Duplicate</a><a href="//example.org/topics/18/">Other</a>' +
  '<div class="pagination"><a href="?action=collect&amp;paged=2">Next</a></div>'
function wp(content = collected, nav = '<a href="?action=collect">我的收藏</a>', id = 7) {
  return client('chatcyf.com', (url, headers) => {
    const path = url.pathname
    const me = path.endsWith('/users/me')
    expect(headers.get('X-WP-Nonce')).toBe(me ? 'abcdefgh12' : null)
    if (me) {
      expect(url.search).toBe('?_fields=id,name')
      return Response.json({ id, name: user.name })
    }
    if (path === '/wp-admin/admin-ajax.php' && url.search === '?action=rest-nonce')
      return new Response('abcdefgh12')
    if (path === '/user/' && !url.search) return new Response(member(nav))
    if (path === '/user/' && /^\?action=collect(&paged=2)?$/.test(url.search))
      return new Response(member(content))
    if (path === '/topics/11/')
      return new Response(
        '<div class="single-related"><div class="relateds"><a href="/topics/12/">saved</a><a href="/topics/15/">new</a></div></div>'
      )
    if (path.endsWith('/categories'))
      return Response.json(
        url.searchParams.has('parent')
          ? [{ id: 45, link: base + '/video/shorts/', parent: 5 }]
          : [{ id: 5, slug: 'video', link: base + '/video/' }]
      )
    if (path.endsWith('/posts')) {
      const ids = url.searchParams.get('include')
      if (ids === '15') return Response.json([post(15, 5)])
      expect(ids).toBe('11,12,13,14')
      return Response.json([
        post(12, 30),
        post(11),
        { ...post(13), status: 'draft' },
        { ...post(14), link: base + '/topics/77/' },
        post(99)
      ])
    }
    throw Error('Unexpected request')
  })
}

it('FA confines the one-time REST header to the current user lookup and rejects guests and bad responses', async () => {
  expect(await fa.self(wp())).toEqual(user)
  for (const [status, body, error] of [
    [400, '0', 'expired'],
    [400, 'Blocked', 'unavailable'],
    [200, '0', 'expired'],
    [200, '<html>', 'unavailable']
  ] as const)
    await expect(fa.self(client('chatcyf.com', () => new Response(body, { status })))).rejects.toThrow(
      error
    )
  await expect(
    fa.self(
      client('chatcyf.com', (url) =>
        url.pathname.endsWith('/users/me') ? new Response('', { status: 401 }) : new Response('abcdefgh12')
      )
    )
  ).rejects.toThrow('expired')
})

it('FA requires exact post and category identity, excludes drafts, and keeps suggestions separate from bookmarks', async () => {
  expect(await fa.feed(wp(), user, 'videos', 1)).toMatchObject({
    items: [
      { song: { source: 'FA', video: true, noDownload: true, title: 'Clip & more', remote: { id: '11' } } }
    ],
    missing: 3,
    more: true
  })
  expect(await fa.feed(wp(), user, 'videos', 2)).toMatchObject({ more: false })
  expect(await fa.feed(wp(), user, 'suggestedVideos', 1)).toMatchObject({
    items: [{ song: { remote: { id: '15' } } }]
  })
})

it('FA will not read an arbitrary member action, unknown page or another account', async () => {
  for (const href of [
    'https://example.org/user/?action=collect',
    '?action=delete',
    '?action=collect&logout=1',
    '?action=collect&action=delete'
  ])
    await expect(
      fa.feed(wp(collected, '<a href="' + href + '">收藏</a>'), user, 'videos', 1)
    ).rejects.toThrow('privateListUnavailable')
  await expect(fa.feed(wp(''), user, 'videos', 1)).rejects.toThrow('privateListUnavailable')
  await expect(fa.feed(wp(collected, undefined, 8), user, 'videos', 1)).rejects.toThrow('changed')
  expect(await fa.feed(wp('暂无收藏'), user, 'videos', 1)).toEqual({ items: [], more: false, missing: 0 })
})

it('cancels before making requests and rejects unrelated sections', async () => {
  const never = client(
    'example.org',
    () => {
      throw Error('Unexpected fetch')
    },
    AbortSignal.abort()
  )
  for (const api of [hf, fa]) {
    await expect(api.self(never)).rejects.toMatchObject({ name: 'AbortError' })
    await expect(api.feed(never, user, 'playlists', 1)).rejects.toThrow('unsupported')
  }
})
