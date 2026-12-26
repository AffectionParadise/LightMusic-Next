// Query only the registered resolver control endpoints with impossible IDs.
// Do not follow redirects or retrieve returned media links.
import assert from 'node:assert/strict'
import { createServer } from 'vite'
const dev = await createServer({
  configFile: false,
  server: { middlewareMode: true, watch: null, hmr: false, ws: false },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true }
})
const real = globalThis.fetch
const allowed = new Set([
  'musicapi.haitangw.net',
  'metings.qjqq.cn',
  'api.bileizhen.top',
  'api.qijieya.cn',
  'metingapi.nanorocky.top',
  'api.byfuns.top',
  'api.xunhuisi.store',
  'music.nxinxz.com',
  'trackercdn.kugou.com'
])
const calls = []
const denied = []
try {
  const { musicdlLinks } = await dev.ssrLoadModule('/src/services/integrations/musicdl.ts')
  globalThis.fetch = async (input, init) => {
    const u = new URL(input)
    if (
      u.protocol !== 'https:' ||
      !allowed.has(u.hostname) ||
      init?.redirect !== 'manual' ||
      init.credentials !== 'omit'
    ) {
      denied.push('unexpected request')
      throw Error('unexpected request')
    }
    const start = performance.now()
    let status
    try {
      const r = await real(input, init)
      status = r.status
      return r
    } catch (e) {
      status = e.cause?.code || e.name
      throw e
    } finally {
      calls.push([u.hostname, status, Math.round(performance.now() - start)])
    }
  }
  for (const source of ['NC', 'QQ', 'KW', 'KG']) {
    const id = source === 'KG' ? '0'.repeat(31) + '1' : source === 'QQ' ? 'MissingTest000' : '9'.repeat(20)
    const song = {
      source,
      id: source + '-invalid',
      title: 'Test',
      artist: 'Test',
      duration: 180,
      remote: { id }
    }
    for (const enabled of [false, true]) {
      // The KG service is a provider endpoint, independent of the preference.
      if (source === 'KG' && enabled) continue
      const prior = calls.length
      for (let n = 0; n < (enabled && source === 'NC' ? 2 : 1); n++) {
        const items = musicdlLinks(song, 128000, 'play', AbortSignal.timeout(10000), enabled)
        const result = await items.next()
        await items.return()
        if (!result.done) throw Error('unexpected candidate for invalid ID')
      }
      console.log(source, enabled, calls.slice(prior))
      if (!enabled && source !== 'KG') assert.equal(calls.length, prior)
      if (enabled && source === 'QQ' && calls[prior]?.[1] === 'TimeoutError') {
        const started = performance.now()
        const items = musicdlLinks(song, 128000, 'play', AbortSignal.timeout(10000), true)
        assert.ok((await items.next()).done)
        assert.equal(calls.length, prior + 1)
        console.log(
          'QQ repeated after timeout, no external requests',
          Math.round(performance.now() - started),
          'ms'
        )
      }
    }
  }
  assert.deepEqual(denied, [])
} finally {
  globalThis.fetch = real
  await dev.close()
}
