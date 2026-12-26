// Anonymous metadata probes only. No user profile, media, login submission or writes.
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
const get = (url, init = {}) =>
  fetch(url, {
    signal: AbortSignal.timeout(18000),
    ...init,
    credentials: 'omit',
    redirect: 'manual'
  })
const client = () => ({ fetch: get, csrf: async () => '', signal: AbortSignal.timeout(40000) })
async function check(label, run) {
  try {
    const result = await run()
    console.log(result?.blocked ? 'BLOCKED' : 'PASS', label, result?.info || '')
  } catch (error) {
    console.error('FAIL', label, error.name, error.cause?.code || '')
    process.exitCode = 1
  }
}

try {
  const { requireSource } = await server.ssrLoadModule('/src/services/sources/registry.ts')
  const { relatedVideos } = await server.ssrLoadModule('/src/services/sources/fa/account.ts')
  for (const [site, url] of [
    ['HF', 'https://www.hifiti.net/user/login'],
    ['FA', 'https://www.chatcyf.com/login/']
  ]) {
    await check(site + ' sign-in page', async () => {
      const r = await get(url)
      assert.equal(r.status, 200)
      assert.ok(load(await r.text())('form').length)
    })
    await check(site + ' unsigned visitor', async () => {
      try {
        await requireSource(site).account.self(client())
        assert.fail('Guest accepted')
      } catch (error) {
        if (site === 'HF' && error.message === 'maintenance') return { blocked: true, info: 'maintenance' }
        assert.equal(error.message, 'expired')
      }
    })
  }
  for (const path of ['my', 'my/thread', 'music/1']) {
    await check('HF ' + path, async () => {
      const r = await get('https://www.hifiti.net/' + path)
      if (r.status === 200 && /维护升级中|网站维护中/.test(await r.text()))
        return { blocked: true, info: 'maintenance' }
      assert.ok([200, 301, 302, 401, 403].includes(r.status))
      return { info: 'HTTP ' + r.status + ' (no authenticated check)' }
    })
  }
  await check('FA member page / REST identity', async () => {
    const member = await get('https://www.chatcyf.com/user/')
    assert.equal(member.status, 302)
    assert.equal(new URL(member.headers.get('location'), member.url).pathname, '/login/')
    const me = await get('https://www.chatcyf.com/wp-json/wp/v2/users/me?_fields=id,name')
    assert.equal(me.status, 401)
  })
  await check('FA related posts → video taxonomy → MV metadata', async () => {
    const items = await relatedVideos(client(), '7968', new Set())
    assert.ok(items.length)
    for (const { song } of items) {
      assert.ok(song.video && song.noDownload && song.title && song.source === 'FA')
      assert.ok(song.remote?.id && song.remote.id !== '7968')
    }
    assert.equal(new Set(items.map((i) => i.song.remote.id)).size, items.length)
    return { info: items.length + ' unique public videos' }
  })
  assert.equal(requireSource('YY').account, undefined)
  for (const host of ['www', 'index']) {
    await check('YY ' + host + ' /profile', async () => {
      const r = await get('https://' + host + '.yinyuetai.com/profile')
      assert.equal(r.status, 200)
      const $ = load(await r.text())
      assert.ok($('script[src^="https://webcdn.yinyuetai.com/_nuxt/"]').length)
      return { info: 'site shell only' }
    })
  }
  for (const [service, path] of [
    ['account', '/'],
    ['person', '/person/get'],
    ['interaction', '/interaction/favorite/get_favorites.json'],
    ['video', '/video/playlist/listByUser'],
    ['video', '/video/listByUser']
  ]) {
    await check('YY ' + service + ' ' + path, async () => {
      try {
        const r = await get('https://' + service + '-api.yinyuetai.com' + path)
        const code = service === 'video' && r.ok ? Number((await r.json()).code) : undefined
        return {
          blocked: true,
          info: 'HTTP ' + r.status + (code ? ' code ' + code : ' (identity unverified)')
        }
      } catch (error) {
        if (error.cause?.code !== 'ENOTFOUND') throw error
        return { blocked: true, info: 'ENOTFOUND' }
      }
    })
  }
} finally {
  await server.close()
}
