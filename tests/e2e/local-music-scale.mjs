// Synthetic catalog benchmark. No music is opened or played.
import { _electron as electron } from 'playwright'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'

// Keep the extra waits and main-process inspection out of timing runs.
const memory = process.argv.includes('--memory')
async function sample(app, count, stage) {
  const rows = await app.evaluate(({ app, BrowserWindow }) => {
    const main = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('#main'))
    const pid = main?.webContents.getOSProcessId()
    return app.getAppMetrics().map(({ type, pid: id, memory }) => ({
      role: id === pid ? 'Renderer' : type,
      workingMiB: Math.round(memory.workingSetSize / 1024),
      privateMiB: memory.privateBytes == null ? null : Math.round(memory.privateBytes / 1024)
    }))
  })
  assert.ok(rows.some((row) => row.role === 'Renderer'))
  console.log(JSON.stringify({ count, stage, rows }))
}

for (const count of process.argv.includes('--large') ? [100000] : [10000, 50000, 100000]) {
  const temp = mkdtempDisposableSync(join(tmpdir(), 'lm-scale-'))
  const profile = temp.path
  const env = { ...process.env, LIGHTMUSIC_PROFILE: profile, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
  delete env.ELECTRON_RUN_AS_NODE
  let app
  try {
    const ids = Array.from({ length: count }, (_, i) => i.toString(16).padStart(64, '0'))
    const data = Object.fromEntries(
      ids.map((id, i) => [
        id,
        {
          id,
          path: join(profile, id + '.wav'),
          filename: i + '.wav',
          title: '合成曲目 ' + i,
          artist: '歌手 ' + (i % 500),
          album: '专辑 ' + Math.floor(i / 10),
          albumArtist: '乐队',
          duration: 240,
          addedAt: 1 + i,
          format: 'WAV',
          bytes: 3000000,
          qualityChecked: true,
          coverChecked: true
        }
      ])
    )
    writeFileSync(
      join(profile, 'library.json'),
      JSON.stringify({
        version: 1,
        lists: [
          { id: 'local', title: '本地音乐', kind: 'local', ids },
          { id: 'liked', title: '我的收藏', kind: 'collection', ids: [] }
        ],
        data,
        prefs: {
          reduce: true,
          onlineLyrics: false,
          autoCheckUpdates: false,
          hotSearch: false,
          suggest: false,
          followOS: false
        }
      })
    )
    const start = performance.now()
    app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
    const w = await app.firstWindow()
    const errors = []
    w.on('pageerror', (e) => errors.push(e.message))
    const box = w.locator('.local-music .filter input')
    const rows = w.locator('.local-music [data-track]')
    await rows.first().waitFor()
    const ready = performance.now()
    const rendered = await rows.count()
    assert.ok(rendered > 0 && rendered < 100)
    if (memory) await sample(app, count, 'first rows')
    const query = performance.now()
    await box.fill('合成曲目 ' + (count - 1))
    await w.locator('[data-track="合成曲目 ' + (count - 1) + '"]').waitFor()
    const hit = performance.now()
    assert.equal(await rows.count(), 1)
    await box.fill('')
    await w.getByRole('button', { name: '专辑', exact: true }).click()
    await w.locator('.music-card').first().waitFor()
    const grid = performance.now()
    assert.ok((await w.locator('.music-card').count()) < 100)
    await w.locator('.music-card').first().click()
    await rows.first().waitFor()
    assert.equal(await rows.count(), 10)
    if (memory) {
      await sample(app, count, 'album')
      await new Promise((resolve) => setTimeout(resolve, 10000))
      await sample(app, count, 'album + 10s')
    }
    assert.deepEqual(errors, [])
    console.log(
      'PASS',
      count,
      'rendered',
      rendered,
      'startup / input to direct hit / clear + album grid ms',
      [ready - start, hit - query, grid - hit].map(Math.round)
    )
  } finally {
    await app?.close()
    temp.remove()
  }
}
