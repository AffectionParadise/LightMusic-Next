// F5 smoke test. Run twice to exercise cold/warm builds, also verify that
// the first stage navigation during a cold build returns complete assets.
import assert from 'node:assert/strict'
import { _electron as electron } from 'playwright'
import { mkdtempDisposableSync, writeFileSync, readFileSync, readdirSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { waitForRenderer, withSnapshot } from '../../scripts/debug-snapshot.mjs'
using dir = mkdtempDisposableSync(join(tmpdir(), 'lightmusic-f5-'))
writeFileSync(
  join(dir.path, 'library.json'),
  JSON.stringify({
    version: 1,
    data: {},
    lists: [],
    prefs: { language: 'zh', autoCheckUpdates: false, hotSearch: false, suggest: false }
  })
)
process.env.LIGHTMUSIC_PROFILE = dir.path
process.env.LIGHTMUSIC_TEST_WINDOWS = 'hidden'
const launch = JSON.parse(readFileSync('.vscode/launch.json', 'utf8'))
const main = launch.configurations.find((item) => item.name === '快照主进程')
const ready = main.serverReadyAction
const renderer = launch.configurations.find((item) => item.name === ready.name)
const compound = launch.compounds.find((item) => item.name === 'LightMusic（快照）')
assert.deepEqual(compound.configurations, [main.name])
assert.equal(ready.action, 'startDebugging')
assert.equal(ready.killOnServerStop, true)
assert.ok(renderer.cascadeTerminateToConfigurations.includes(main.name))
assert.ok(main.args.includes('--remote-debugging-port=' + renderer.port))
const start = Date.now()
await withSnapshot(
  async (snapshot, env) => {
    assert.equal(env.LIGHTMUSIC_PROFILE, dir.path)
    env.LIGHTMUSIC_DEBUG_RENDERER = main.env.LIGHTMUSIC_DEBUG_RENDERER
    const app = await electron.launch({ env, args: [snapshot, '--mute-audio'] })
    try {
      const w = await app.firstWindow()
      await w.locator('main').waitFor()
      assert.equal(main.env.LIGHTMUSIC_DEBUG_RENDERER, '1')
      assert.ok(w.url().endsWith('#main'))
      // Playwright starts Chromium on a private, OS-selected inspector port.
      const port = Number(readFileSync(join(dir.path, 'DevToolsActivePort'), 'utf8').split('\n')[0])
      assert.ok(port > 0)
      assert.match('LightMusic snapshot renderer ready ' + port, new RegExp(ready.pattern))
      const deadline = AbortSignal.timeout(3000)
      assert.ok(await waitForRenderer(snapshot, port, deadline))
      // Keep a real, otherwise short-lived artwork worker alive during
      // discovery to reproduce the debugger's worker-attachment race.
      const asset = readdirSync(join(snapshot, 'out/renderer/assets'))
        .find((file) => /^stillArtwork\.worker-.*\.js$/.test(file))
      assert.ok(asset)
      const created = w.waitForEvent('worker', (worker) => worker.url().endsWith('/' + asset))
      const worker = await w.evaluateHandle((file) =>
        new Worker('./assets/' + file, { type: 'module' }), asset)
      await created
      try {
        assert.equal(await waitForRenderer(snapshot, port, AbortSignal.timeout(700)), false)
      } finally {
        await worker.evaluate((instance) => instance.terminate())
        await worker.dispose()
      }
      assert.ok(await waitForRenderer(snapshot, port, AbortSignal.timeout(3000)))
      // Neither an early marker in another snapshot nor a page at the
      // right port without the matching file URL is a valid target.
      writeFileSync(join(dir.path, '.lightmusic-renderer-ready'), '')
      assert.equal(await waitForRenderer(dir.path, port, AbortSignal.timeout(450)), false)
      const cancelled = new AbortController()
      cancelled.abort()
      assert.equal(await waitForRenderer(snapshot, port, cancelled.signal), false)
      console.log('PASS VS Code renderer target, stale snapshot cancellation and linked stop')
      const stage = join(snapshot, 'out/folia')
      console.log('main', Date.now() - start, 'ms', 'pending', existsSync(join(stage, '.building')))
      const page = await app.evaluate(async ({ net }) => {
        const r = await net.fetch('light://folia/index.html')
        if (!r.ok) throw Error('stage ' + r.status)
        return await r.text()
      })
      assert.ok(page.includes('<script'))
      assert.equal(page, readFileSync(join(stage, 'index.html'), 'utf8'))
      assert.ok(!existsSync(join(stage, '.building')))
      console.log('stage', Date.now() - start, 'ms')
    } finally {
      await app.close()
    }
  },
  { deferFolia: true }
)
