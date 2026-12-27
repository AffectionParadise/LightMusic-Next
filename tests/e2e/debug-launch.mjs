// F5 smoke test. Run twice to exercise cold/warm builds, also verify that
// the first stage navigation during a cold build returns complete assets.
import assert from 'node:assert/strict'
import { _electron as electron } from 'playwright'
import { mkdtempDisposableSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { withSnapshot } from '../../scripts/debug-snapshot.mjs'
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
const start = Date.now()
await withSnapshot(
  async (snapshot, env) => {
    assert.equal(env.LIGHTMUSIC_PROFILE, dir.path)
    const app = await electron.launch({ env, args: [snapshot, '--mute-audio'] })
    try {
      const w = await app.firstWindow()
      await w.locator('main').waitFor()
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
