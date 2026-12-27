// Run on a built app, without accessing a user profile or external media.
import assert from 'node:assert/strict'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import { guideWave } from '../helpers/guide-wave.mjs'
import { nativeCycle } from '../helpers/native-cycle.mjs'

const temp = mkdtempDisposableSync(join(tmpdir(), 'lm-perf-cycle-'))
try {
  const ids = ['a'.repeat(64), 'b'.repeat(64)]
  const data = Object.fromEntries(ids.map((id, i) => {
    const path = join(temp.path, id + '.wav')
    writeFileSync(path, guideWave(16))
    return [id, {
      id, path, title: 'Sample ' + i, album: 'Group ' + i, artist: 'Test',
      format: 'WAV', duration: 16, qualityChecked: true, coverChecked: true
    }]
  }))
  writeFileSync(join(temp.path, 'library.json'), JSON.stringify({
    version: 1, data, lists: [{ id: 'local', kind: 'local', title: '本地音乐', ids }],
    prefs: { autoCheckUpdates: false, onlineLyrics: false, autoResume: false, hotSearch: false,
      output: 'browser', reduce: true, autoSwitch: false, suggest: false, followOS: false }
  }))
  const env = { ...process.env, LIGHTMUSIC_PROFILE: temp.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
  delete env.ELECTRON_RUN_AS_NODE
  const native = process.argv.includes('--native')
  const diagnostic = process.argv.includes('--network-diagnostic')
  const repeat = process.argv.includes('--repeat-playback')
  const clockGated = process.argv.includes('--clock-gated')
  const heapProbe = process.argv.includes('--heap-diagnostic')
  assert.ok(!(diagnostic || repeat || clockGated || heapProbe) || native, 'Use --native for process memory measurements')
  assert.ok(!heapProbe || repeat, 'Run the heap probe after the second natural pause')
  assert.ok(!native || !process.argv.includes('--gc'), 'Forced collection needs the Playwright diagnostic')
  assert.ok(!diagnostic || (!repeat && !clockGated), 'Keep CDP and natural memory measurements separate')
  if (native) nativeCycle(ids, env, { diagnostic, repeat, clockGated, heapProbe })
  else {
    const app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
    try { await checkWindows(app, ids) } finally { await app.close() }
  }
} finally {
  temp.remove()
}

async function checkWindows(app, ids) {
  const page = await app.firstWindow()
  const errors = []
  const observe = w => w.on('pageerror', e => errors.push(e.name))
  observe(page)
  app.on('window', observe)
  const send = cmd => page.evaluate(cmd => window.light.send(cmd), cmd)
  const state = () => page.evaluate(() => window.light.initial())
  async function until(check) {
    const deadline = Date.now() + 8000
    do {
      const value = await state()
      if (check(value)) return value
      await page.waitForTimeout(40)
    } while (Date.now() < deadline)
    assert.fail('No matching playback or window state')
  }
  // Keep forced collection isolated from the natural memory curve.
  const cdp = process.argv.includes('--gc') ? await page.context().newCDPSession(page) : undefined
  const sample = async (stage, n) => {
    if (cdp && (stage === 'start' || stage === 'end' ||
        (stage === 'play' ? n % 25 === 0 : n === 30))) {
      await cdp.send('HeapProfiler.collectGarbage')
      await page.waitForTimeout(250)
      console.log(JSON.stringify({
        gc: stage, n, ...await cdp.send('Runtime.getHeapUsage'), ...await cdp.send('Memory.getDOMCounters')
      }))
    }
    const stat = await app.evaluate(({ app, BrowserWindow }) => ({
      windows: BrowserWindow.getAllWindows().length,
      memory: app.getAppMetrics().map(({ type, memory }) => [
        type, memory.privateBytes == null ? null : Math.round(memory.privateBytes / 1024)
      ])
    }))
    const workers = app.windows().reduce((sum, w) => sum + w.workers().length, 0)
    console.log(JSON.stringify({ stage, n, ...stat, workers }))
    return stat.windows
  }
  async function rest(stage) {
    for (let i = 1; i <= (cdp ? 1 : 12); ++i) {
      await page.waitForTimeout(5000)
      await sample(stage, i * 5)
    }
  }
  const rows = page.locator('.local-music [data-track]')
  await rows.first().waitFor()
  await rest('start')
  for (let i = 1; i <= 30; ++i) {
    await page.getByRole('button', { name: '专辑', exact: true }).click()
    await page.locator('.music-card').first().waitFor()
    await page.getByRole('button', { name: '单曲', exact: true }).click()
    await rows.first().waitFor()
    if (i % 5 === 0) await sample('browse', i)
  }
  let warm
  for (let i = 1; i <= 30; ++i) {
    await send({ type: 'mini' })
    await until(s => s.mini)
    if (i === 1) {
      const mini = app.windows().find(w => w !== page && w.url().endsWith('#mini')) ??
        await app.waitForEvent('window', { timeout: 8000 })
      await mini.locator('.mini-strip').waitFor()
    }
    await page.waitForTimeout(200)
    await send({ type: 'mini' })
    await until(s => !s.mini)
    await page.waitForTimeout(200)
    if (i % 5 === 0) {
      const n = await sample('mini', i)
      warm ??= n
      assert.equal(n, warm)
    }
  }
  let prev = (await state()).session
  const sessions = cdp ? 200 : 100
  for (let i = 1; i <= sessions; ++i) {
    const index = (i - 1) % ids.length
    await send({ type: 'play', ids, index })
    const current = await until(s => s.playing && s.session !== prev && s.time > 0.2 &&
      s.time < 3 && s.queue.find(e => e.key === s.current)?.id === ids[index])
    prev = current.session
    if (i % 5 === 0) await sample('play', i)
  }
  await send({ type: 'toggle' })
  await until(s => !s.playing)
  await rest('end')
  assert.deepEqual(errors, [])
  console.log('PASS 30 browse cycles, 30 mini cycles and %d muted playback sessions', sessions)
}
