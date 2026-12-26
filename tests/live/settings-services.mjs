// Read-only live smoke test. Never print remote bodies, cookies or returned media addresses.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createServer } from 'vite'
import updater from '../../resources/update.cjs'
const dev = await createServer({
  configFile: false,
  server: { middlewareMode: true, watch: null, hmr: false, ws: false },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true }
})
const load = (file) => dev.ssrLoadModule('/src/' + file + '.ts')
const status = (err) =>
  err.cause?.code ||
  (/^(HTTP \d+|未发布更新清单|schema( -?\d+)?|restricted|id)$/.test(err.message) ? err.message : err.name)
let failed = false
async function check(name, run) {
  try {
    console.log(name, await run())
  } catch (err) {
    failed = true
    console.log(name, 'FAIL', status(err))
  }
}
try {
  const { update } = await load('main/preferences/preferences')
  const { defaults } = await load('shared/model')
  const { scheduleStartupCheck, latest } = await load('main/updateFeed')
  const { discover } = await load('services/catalogue/discover')
  const { stream } = await load('services/online')
  const prefs = { ...defaults }
  const base = JSON.parse(readFileSync('resources/update.json', 'utf8'))
  const version = JSON.parse(readFileSync('package.json', 'utf8')).version
  update(prefs, { autoCheckUpdates: false })
  assert.equal(
    scheduleStartupCheck(
      true,
      '',
      () => prefs,
      () => assert.fail('unexpected update')
    ),
    undefined
  )
  update(prefs, { autoCheckUpdates: true })
  const start = performance.now()
  const pending = new Promise((resolve, reject) => {
    const timer = scheduleStartupCheck(
      true,
      '',
      () => prefs,
      async () => {
        try {
          console.log('startup elapsed ms', Math.round(performance.now() - start))
          for (const channel of ['stable', 'preview']) {
            update(prefs, { updateChannel: channel })
            assert.equal(prefs.updateChannel, channel)
            await check('feed ' + channel, async () => {
              const result = await latest(
                updater,
                { ...base, channel: 'stable' },
                version,
                prefs.updateChannel
              )
              return result.m
                ? 'verified update'
                : result.missing
                  ? 'verified stable, no preview'
                  : 'verified current'
            })
          }
          resolve()
        } catch (error) {
          reject(error)
        }
      }
    )
    timer.ref()
  })
  for (const source of ['NC', 'KG', 'QQ']) {
    for (const [kind, term] of [
      ['trends', ''],
      ['suggest', '春天']
    ]) {
      await check(source + ' ' + kind, async () => {
        const result = await discover(kind, term, 1, AbortSignal.timeout(12000), source)
        const count = ['songs', 'items', 'notes', 'threads'].reduce(
          (n, key) => n + (result[key]?.length || 0),
          0
        )
        assert.ok(count)
        return count
      })
    }
  }
  // Deliberately nonexistent test IDs. No attempt to open a link.
  const fetchReal = globalThis.fetch
  try {
    const events = []
    const attempted = []
    globalThis.fetch = async (input, init) => {
      const url = new URL(input)
      const host = url.hostname
      attempted.push(host)
      if (host === 'raw.githubusercontent.com') return fetchReal(input, init)
      // Only the resolver's control requests may leave the process.
      const allowed = {
        'ncm.kangqiovo.com': ['/Song_V1'],
        'dm.jfjt.cc': ['/Song_V1'],
        'gateway.kugou.com': ['/v5/url'],
        'api.vkeys.cn': ['/music/tencent/song/link'],
        'music.znnu.com': ['/api/key', '/api/song']
      }
      if (!allowed[host]?.includes(url.pathname) || url.protocol !== 'https:') throw Error('Metadata only')
      const started = performance.now()
      const elapsed = () => Math.round(performance.now() - started)
      try {
        const r = await fetchReal(input, { ...init, redirect: 'error' })
        events.push([host, r.status, elapsed()])
        return r
      } catch (err) {
        events.push([host, status(err), elapsed()])
        throw err
      }
    }
    for (const [source, id] of [
      ['NC', '0'],
      ['KG', '0'.repeat(31) + '1'],
      ['QQ', 'MissingTest000']
    ]) {
      let blocked = []
      for (const phase of source === 'NC' ? ['off', 'on', 'repeat'] : ['off', 'on']) {
        const enabled = phase !== 'off'
        update(prefs, { javaResolvers: enabled })
        const from = events.length
        const track = {
          id: 'test-' + source,
          source,
          title: 'Test',
          artist: 'Test',
          album: '',
          duration: 180,
          remote: { id, hash: id }
        }
        const response = await stream(
          track,
          null,
          AbortSignal.timeout(12000),
          128000,
          'play',
          false,
          prefs.javaResolvers
        ).catch(() => null)
        assert.ok(response === null, 'unexpected result for a nonexistent ID')
        const calls = events.slice(from)
        console.log(source, phase, calls, 'no media')
        const hosts = [...new Set(calls.map(([host]) => host))]
        assert.ok(!attempted.includes('api.chksz.com'), 'no anonymous request to a key-only service')
        if (source === 'KG') {
          assert.deepEqual(hosts, ['gateway.kugou.com'])
        } else if (!enabled) assert.deepEqual(hosts, [])
        else if (source === 'QQ') assert.deepEqual(hosts, ['api.vkeys.cn'])
        else {
          const order = ['dm.jfjt.cc', 'ncm.kangqiovo.com', 'music.znnu.com']
          assert.deepEqual(
            hosts,
            order.filter((host) => !blocked.includes(host))
          )
          blocked = calls
            .filter(
              ([, code]) =>
                ['TimeoutError', 'ENOTFOUND', 'ECONNRESET', 'ECONNREFUSED', 429].includes(code) ||
                code >= 500
            )
            .map(([host]) => host)
        }
      }
    }
  } finally {
    globalThis.fetch = fetchReal
  }
  await pending
} finally {
  await dev.close()
}
if (failed) process.exitCode = 1
