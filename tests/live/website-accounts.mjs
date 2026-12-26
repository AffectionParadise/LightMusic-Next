// No account, saved credentials or media requests. Incomplete/blocked pages must not pass as a user.
import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({
  configFile: false,
  envFile: false,
  logLevel: 'silent',
  server: { middlewareMode: true, watch: null, hmr: false, ws: false },
  optimizeDeps: { noDiscovery: true }
})
try {
  const { requireSource } = await server.ssrLoadModule('/src/services/sources/registry.ts')
  const { websiteOnlySources, upgradedWebsiteSources } = await server.ssrLoadModule('/src/shared/sourceAccounts.ts')
  for (const site of ['ME', 'FS', 'LZ', 'DT', 'DB', 'QI', ...upgradedWebsiteSources]) {
    const api = requireSource(site).account
    assert.ok(api)
    const client = {
      signal: AbortSignal.timeout(14000),
      csrf: async () => '',
      fetch: (url, init) => fetch(url, { ...init, redirect: 'error', credentials: 'omit' })
    }
    try {
      try {
        await api.self(client)
        assert.fail('Anonymous identity accepted')
      } catch (error) {
        if (site === 'HF' && error.message === 'maintenance') {
          console.log('BLOCKED HF maintenance detected, no identity')
          continue
        }
        assert.equal(error.message, 'expired')
        console.log('PASS', site, 'guest rejected', api.feeds.length, 'sections')
      }
    } catch (error) {
      console.error('FAIL', site, error.name)
      process.exitCode = 1
    }
  }
  for (const site of websiteOnlySources) assert.equal(requireSource(site).account, undefined)
  console.log('PASS website-only sources never become native accounts', websiteOnlySources.length)
  const sites = {
    KW: 'www.kuwo.cn/',
    HK: 'haokan.baidu.com/',
    HF: 'www.hifiti.net/user/login',
    GG: 'www.gggmusic.com/user-login.htm',
    FA: 'www.chatcyf.com/login/',
    YY: 'www.yinyuetai.com/profile'
  }
  for (const site of [...websiteOnlySources, ...upgradedWebsiteSources]) {
    try {
      const page = await fetch('https://' + sites[site], {
        redirect: 'error',
        credentials: 'omit',
        signal: AbortSignal.timeout(14000)
      })
      assert.equal(page.status, 200)
      assert.match(page.headers.get('content-type') ?? '', /text\/html/)
      const html = await page.text()
      assert.match(html, /<title[ >]/i)
      if (['HF', 'GG', 'FA'].includes(site)) assert.match(html, /<form[ >]/i)
      console.log('PASS website', site, page.status)
    } catch (error) {
      console.error('FAIL website', site, error.name)
      process.exitCode = 1
    }
  }
  // Use a creator advertised by the public homepage. This is not a signed-in test.
  const { discover } = await server.ssrLoadModule('/src/services/catalogue/discover.ts')
  const { presetTags } = await server.ssrLoadModule('/src/shared/recommendations.ts')
  const tag = Object.entries(presetTags('FS', 'new')).find(
    ([, row]) => row.CATALOGUE_FEED === 'fsYc_composite'
  )
  assert.ok(tag)
  const page = await discover('new', tag[0], 1, AbortSignal.timeout(15000), 'FS')
  const id = page.songs.find((song) => song.remote?.credits?.[0]?.id)?.remote.credits[0].id
  assert.ok(id, 'Missing public creator')
  const adapter = requireSource('FS').account
  for (const feed of ['likes', 'collection', 'following', 'followers']) {
    const client = {
      signal: AbortSignal.timeout(15000),
      fetch: () => assert.fail('Unexpected account request')
    }
    try {
      const result = await adapter.feed(client, { id: String(id), name: 'Public' }, feed, 1)
      for (const row of result.items) assert.ok(row.song?.remote?.id || row.playlist || row.profile)
      console.log('PASS FS public profile', feed, result.items.length, result.more)
    } catch (error) {
      console.error('FAIL FS public profile', feed, error.name)
      process.exitCode = 1
    }
  }
} finally {
  await server.close()
}
