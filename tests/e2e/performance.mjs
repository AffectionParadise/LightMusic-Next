import '../helpers/test-output.mjs'
// Isolated synthetic catalog, no network or user files.
import { _electron as electron } from 'playwright'
import { resolve, join } from 'node:path'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
const profile = mkdtempSync(join(tmpdir(), 'LightMusic perf '))
const n = 10000
const data = {},
  ids = []
for (let i = 0; i < n; i++) {
  const id = String(i).padStart(64, '0')
  ids.push(id)
  data[id] = { id, title: 'Test ' + i, artist: 'Test', album: 'Test', duration: 180, format: 'WAV' }
}
writeFileSync(
  join(profile, 'library.json'),
  JSON.stringify({
    version: 1,
    data,
    lists: [
      { id: 'local', kind: 'local', title: 'Local', ids },
      { id: 'liked', kind: 'collection', title: 'Likes', ids: [] }
    ]
  })
)
const start = Date.now()
const app = await electron.launch({
  args: [resolve('.'), '--mute-audio'],
  env: { ...process.env, LIGHTMUSIC_PROFILE: profile }
})
try {
  const w = await app.firstWindow()
  await w.locator('[data-track]').first().waitFor({ timeout: 15000 })
  const first = Date.now() - start
  const scrollStart = Date.now()
  await w.locator('.scroll').evaluate((el) => {
    el.scrollTop = el.scrollHeight
  })
  await w.locator('[data-track="Test 9999"]').waitFor({ timeout: 6000 })
  const scroll = Date.now() - scrollStart
  const rendered = await w.locator('[data-track]').count()
  assert.ok(rendered < 80)
  const memory = await app.evaluate(({ app }) =>
    app.getAppMetrics().map((m) => [m.type, m.memory.workingSetSize])
  )
  const result = {
    platform: process.platform,
    arch: process.arch,
    entries: n,
    launchToFirstRowMs: first,
    jumpToLastRowMs: scroll,
    visibleAndBufferedRows: rendered,
    workingSetKiB: memory
  }
  console.log(result)
  writeFileSync('.scratch/runs/reports/performance.json', JSON.stringify(result, null, 2))
} finally {
  await app.close()
}
