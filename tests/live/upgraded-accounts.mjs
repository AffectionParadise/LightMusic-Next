// Anonymous, metadata-only checks. Every public result is tested separately from sign-in.
import assert from 'node:assert/strict'
import { load } from 'cheerio'
import { createServer } from 'vite'

const server = await createServer({
  configFile: false,
  envFile: false,
  logLevel: 'silent',
  server: { middlewareMode: true, watch: null, hmr: false, ws: false },
  optimizeDeps: { noDiscovery: true }
})
const client = () => ({
  signal: AbortSignal.timeout(18000),
  csrf: async () => '',
  fetch: (url, init) => fetch(url, { ...init, redirect: 'error', credentials: 'omit' })
})
async function check(label, run) {
  try {
    console.log('PASS', label, (await run()) ?? '')
  } catch (error) {
    console.error('FAIL', label, error.name, error.cause?.code ?? '')
    process.exitCode = 1
  }
}
try {
  const { requireSource } = await server.ssrLoadModule('/src/services/sources/registry.ts')
  const { accountBody, accountJson } = await server.ssrLoadModule(
    '/src/services/integrations/websiteAccount.ts'
  )
  const { json } = await server.ssrLoadModule('/src/services/media/remote.ts')
  const { haokanVideos } = await server.ssrLoadModule('/src/services/sources/hk/account.ts')
  const { savedThreads } = await server.ssrLoadModule('/src/services/sources/gg/account.ts')
  const kw = requireSource('KW').account
  await check('KW guest profile', async () => {
    const data = await accountJson(client(), 'https://vip1.kuwo.cn/vip/v2/sysinfo?op=gui')
    assert.equal(data.data, null)
  })
  // Public authors credited by Kuwo's homepage. No credentials or personal account required.
  for (const [i, id] of ['132026710', '578116791'].entries()) {
    await check('KW public playlists ' + (i + 1), async () => {
      const c = client()
      const user = { id, name: 'Public author' }
      const page = await kw.feed(c, user, 'playlists', 1)
      assert.ok(page.items.length && page.items.length <= 50)
      const ids = new Set(page.items.map((item) => item.playlist))
      let count = ids.size
      if (page.more) {
        const second = await kw.feed(c, user, 'playlists', 2)
        assert.ok(second.items.length && second.items.every((item) => !ids.has(item.playlist)))
        count += second.items.length
      }
      return count
    })
  }
  await check('KW public favorite list metadata', async () => {
    const page = await kw.feed(client(), { id: '132026710', name: 'Public author' }, 'likes', 1)
    assert.ok(page.items.every((item) => item.song?.source === 'KW'))
    return page.items.length
  })
  await check('HK public homepage', async () => {
    const $ = load(await accountBody(client(), 'https://haokan.baidu.com/'))
    const data = json($('#__NEXT_DATA__').text()).props.pageProps.pageSSRData
    assert.equal(data.login_status, 0)
    const rows = haokanVideos(data.top_video_list)
    assert.ok(rows.items.length && rows.items.every(({ song }) => song.video && song.noDownload))
    return rows.items.length
  })
  for (const feed of ['following', 'newVideos']) {
    await check('HK guest rejected ' + feed, async () => {
      await assert.rejects(
        requireSource('HK').account.feed(client(), { id: '7' }, feed, 1),
        /^Error: expired$/
      )
    })
  }
  await check('GG public thread markup', async () => {
    const $ = load(await accountBody(client(), 'https://www.gggmusic.com/'))
    const result = savedThreads($, 'thread', 1)
    assert.ok(result.items.length && result.items.every((item) => item.song.source === 'GG'))
    return result.items.length
  })
  for (const path of ['favorite', 'thread']) {
    await check('GG guest login redirect ' + path, async () => {
      const url = 'https://www.gggmusic.com/my-' + path + '.htm'
      const r = await fetch(url, {
        redirect: 'manual',
        credentials: 'omit',
        signal: AbortSignal.timeout(15000)
      })
      assert.equal(r.status, 302)
      assert.equal(new URL(r.headers.get('location'), url).href, 'https://www.gggmusic.com/user-login.htm')
    })
  }
  // Report service availability separately. Reachability alone never proves a signed-in identity.
  for (const [label, url] of Object.entries({
    'HF my threads': 'https://www.hifiti.net/my/thread',
    'FA personal center': 'https://www.chatcyf.com/user/',
    'FA WordPress self': 'https://www.chatcyf.com/wp-json/wp/v2/users/me',
    'HK personal center': 'https://haokan.baidu.com/videoui/page/pc/ucenter',
    'YY profile': 'https://person-api.yinyuetai.com/person/get',
    'YY saved MVs': 'https://interaction-api.yinyuetai.com/interaction/favorite/get_favorites.json'
  })) {
    try {
      const response = await fetch(url, {
        credentials: 'omit',
        redirect: 'manual',
        signal: AbortSignal.timeout(12000)
      })
      const redirect = response.headers.get('location')
      const protocol = redirect && URL.parse(redirect, url)?.protocol
      const notice = label.startsWith('HF') && /维护升级中/.test(await response.text())
      console.log('OBSERVED', label, response.status, notice ? 'maintenance' : protocol || '')
      if (!response.bodyUsed) await response.body?.cancel()
    } catch (error) {
      console.log('UNREACHABLE', label, error.cause?.code ?? error.name)
    }
  }
} finally {
  await server.close()
}
