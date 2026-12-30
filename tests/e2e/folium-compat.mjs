// 合成输入验证挂载与取消，传入两首本地歌曲时额外测第一首原速整曲和切歌。
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { copyFileSync, mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { extname, join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { parseFile } from 'music-metadata'
import { _electron as electron } from 'playwright'
import { guideWave } from '../helpers/guide-wave.mjs'
import { percent, startLoad, stopLoad, usage, waitIdle } from '../helpers/ambient-load.mjs'
import { observeFolium, observeStardrift } from '../helpers/folium-observer.mjs'
import { cancelMovieExport } from '../helpers/movie-cancel.mjs'

const args = process.argv.slice(2)
const files = args.filter(name => !name.startsWith('--'))
const full = files.length === 2
const load = args.includes('--load')
assert.ok(full || files.length === 0 && !load)
using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-folium-'))
const ids = ['a'.repeat(64), 'b'.repeat(64)]
const data = {}
const mode = 'mod:stardrift:stardrift'
for (const [i, id] of ids.entries()) {
  const path = join(profile.path, id + (full ? extname(files[i]) : '.wav'))
  if (full) copyFileSync(files[i], path)
  else writeFileSync(path, guideWave(70 + i))
  const { format } = await parseFile(path, { duration: true, skipCovers: true })
  assert.ok(format.duration > 45)
  console.log('input', i, format.sampleRate, format.duration)
  data[id] = { id, path, duration: format.duration, title: '星潮测试 ' + i, qualityChecked: true }
  // 用固定行号覆盖换行，避免把本地歌词内容写入日志。
  writeFileSync(join(profile.path, id + '.lrc'), Array.from({ length: Math.ceil(format.duration / 4) }, (_, n) =>
    '[' + String(Math.floor(n / 15)).padStart(2, '0') + ':' + String(n * 4 % 60).padStart(2, '0') + '.00]Test ' + n
  ).join('\n'))
}
const duration = data[ids[0]].duration
writeFileSync(join(profile.path, 'library.json'), JSON.stringify({
  version: 1, data, lists: [{ id: 'local', kind: 'local', title: '本地音乐', ids }],
  queue: ids.map(id => ({ id, key: id })), current: ids[0],
  prefs: { language: 'zh', onlineLyrics: false, autoCheckUpdates: false, output: 'browser', autoResume: false,
    mode: 100, transition: 'normal', style: mode, foliaRandom: false, foliaAutoHide: false,
    visualizerFps: full || args.includes('--capped') ? 60 : 0,
    hotSearch: false, suggest: false, followSystemMotion: false, followOS: false, spectrum: false }
}))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
if (full) await waitIdle()
const app = await electron.launch({ args: [resolve('.'), '--mute-audio', '--disable-audio-output'], env })
const workers = []
try {
  const w = await app.firstWindow()
  w.setDefaultTimeout(12000)
  const errors = []
  w.on('pageerror', error => errors.push(error.message))
  await w.addInitScript(observeFolium)
  await w.reload()
  await w.locator('main').waitFor()
  await w.keyboard.press('Escape')
  const send = command => w.evaluate(cmd => window.light.send(cmd), command)
  const report = side => w.evaluate(name => window.foliumTrace.report(name), side)
  const state = () => w.evaluate(async () => {
    const { session, startedSession, playing } = await window.light.initial()
    return { session, startedSession, playing }
  })
  const session = async () => (await state()).session
  const seek = async time => send({ type: 'seek', time, session: await session() })
  const toggle = () => send({ type: 'toggle' })
  // 异步探针必须等到回包后再判断。保留命中的同一份报告，防止短暂的降档被下次读取覆盖。
  async function until(read, ready) {
    const end = performance.now() + 12000
    let value
    do {
      value = await read()
      if (ready(value)) return value
      await delay(80)
    } while (performance.now() < end)
    assert.fail('未满足 ' + ready + '，最后读数 ' + JSON.stringify(value))
  }
  const mainReport = ready => until(() => report('main'), ready)
  const running = async () => {
    const s = await until(state, s => s.playing && s.startedSession === s.session)
    return mainReport(r => r.session === s.session && r.source === 'live' && !r.paused)
  }
  const attach = async selector => {
    const stage = w.locator(selector + '[data-stage-state=ready]')
    await stage.waitFor()
    const frame = await (await stage.elementHandle()).contentFrame()
    await frame.locator('[data-folium-kind=visualizer] canvas').first().waitFor()
    await frame.evaluate(observeStardrift)
    return frame
  }
  await send({ type: 'picture', key: 'visual', value: {
    source: 'gradient', texture: 'fluid', motion: 'audio', hue: 0, saturation: 100, brightness: 100,
    blur: 0, shade: 25, strength: 100, zoom: 100, fade: 200, linkAmount: 100, fps: 60
  } })
  await w.getByRole('button', { name: '打开播放页', exact: true }).click()
  const main = await attach('main > iframe.folia')
  await toggle()
  await running()
  await w.waitForTimeout(900)
  const single = await report('main')
  console.log('single', JSON.stringify(single))
  assert.ok(single.presented && single.resized)
  const created = await w.evaluate(() => window.foliumTrace.created)
  await w.locator('.folia-launch').click()
  await w.locator('.folia-current button:last-child').click()
  const studio = await attach('.fx-screen iframe.folia')
  await w.waitForTimeout(1100)
  const preview = await report('studio')
  console.log('studio', JSON.stringify(preview))
  assert.equal(preview.source, 'preview')
  assert.equal((await report('main')).source, 'live')
  assert.equal(await w.evaluate(() => window.foliumTrace.created), created)
  const win = await app.browserWindow(w)
  await win.evaluate(window => {
    const [width, height] = window.getContentSize()
    window.setContentSize(width + 60, height + 45)
  })
  await mainReport(r => r.resized > single.resized)
  if (full) {
    // 重开本曲以完整测量解码起点，保留两块已挂载的画布。
    await toggle()
    await until(state, s => !s.playing)
    await seek(0)
    await w.waitForTimeout(700)
    if (load) {
      startLoad(workers, Math.ceil(duration * 1000) + 90000)
      await Promise.all(workers.map(worker => once(worker, 'online')))
      await w.waitForTimeout(1000)
    }
  }
  const baseline = await Promise.all([report('main'), report('studio')])
  for (const frame of [main, studio]) await frame.evaluate(() => window.starTrace.reset())
  await w.evaluate(() => window.foliumTrace.reset())
  const start = usage()
  console.log('BEGIN', duration, full, load)
  if (full) {
    await toggle()
    await running()
    await w.waitForFunction(() => window.foliumTrace.ended.length > 0, null,
      { polling: 200, timeout: Math.ceil(duration * 1000) + 18000 })
  } else await w.waitForTimeout(2500)
  const stats = await w.evaluate(() => window.foliumTrace.summary())
  const draws = await Promise.all([main, studio].map(frame => frame.evaluate(() => window.starTrace.finish())))
  console.log('dual', JSON.stringify({ ...stats, draws, cpu: percent(start, usage()) }))
  const reports = await Promise.all([report('main'), report('studio')])
  const consumed = reports.map((r, i) => r.consumed - baseline[i].consumed)
  console.log('reports', JSON.stringify({ reports, consumed }))
  assert.ok(consumed.every(count => count > 10))
  assert.equal(stats.duplicates + stats.main.back + stats.studio.back, 0)
  assert.ok(stats.nodes <= 1 && stats.main.counts.live > 10 && stats.studio.counts.preview > 10)
  assert.ok(stats.main.maxPower > 0 && stats.studio.maxPower > 0)
  assert.ok(!stats.main.counts.preview && !stats.studio.counts.live)
  for (const draw of draws) assert.ok(draw.draws > 10)
  // 连续换行时也只能由当前文档帧绘制一次。
  assert.ok(draws.every(draw => draw.duplicates === 0))
  assert.ok(draws[1].fps < 33)
  if (full) {
    assert.equal(stats.ended.length, 1)
    assert.ok(Math.abs(stats.ended[0] - duration) < 0.2 && stats.elapsed > (duration - 0.3) * 1000)
    await until(state, s => !s.playing)
    await toggle()
    await running()
  } else {
    // 只向主舞台的星潮注入错误和持续超支，工作室继续消费自己的频谱。
    await main.evaluate(() => window.starTrace.inject())
    const slow = await mainReport(r => r.reduced === 1)
    assert.equal((await report('studio')).reduced, 0)
    const recovered = await mainReport(r => r.reduced === 0)
    console.log('budget', JSON.stringify({ slow, recovered }))
    assert.ok(recovered.skipped > slow.skipped && recovered.presented > slow.presented)
    assert.equal(await main.evaluate(() => window.starTrace.finish().faults), 1)
    assert.ok((await report('studio')).presented > preview.presented + 30)
    console.log('isolated', JSON.stringify({ skipped: recovered.skipped - slow.skipped, reduced: recovered.reduced }))
    await send({ type: 'settings', patch: { staticLyrics: true } })
    const still = await mainReport(r => r.staticMode)
    assert.ok(still.paused && still.source === 'silent')
    await w.waitForTimeout(450)
    assert.ok((await report('main')).presented - still.presented <= 2)
    await send({ type: 'settings', patch: { staticLyrics: false } })
    await running()
  }
  const beforeSeek = await session()
  for (const time of [12, 37, 15, 31, 20, 35]) {
    await seek(time)
    await w.waitForTimeout(100)
  }
  const sought = await running()
  await w.waitForFunction(() => Math.abs(window.foliumTrace.lastTime - 35) < 1.5)
  console.log('seek', beforeSeek, sought.session, await w.evaluate(() => window.foliumTrace.lastTime))
  await toggle()
  assert.equal((await mainReport(r => r.paused)).source, 'silent')
  await toggle()
  await running()
  for (const type of ['next', 'previous']) {
    const before = await session()
    await send({ type })
    await until(state, s => s.session !== before)
    await running()
    assert.equal((await report('main')).session, await session())
  }
  await stopLoad(workers)
  await w.locator('.fx-play').click()
  assert.equal((await until(() => report('studio'), r => r.paused)).source, 'silent')
  assert.equal((await report('main')).source, 'live')
  await w.keyboard.press('Escape')
  await w.locator('.fx-workspace').waitFor({ state: 'detached' })
  assert.equal(studio.isDetached(), true)
  const after = await running()
  await mainReport(r => r.session === after.session && r.consumed > after.consumed)
  console.log('after', JSON.stringify(after))
  if (!full) {
    await cancelMovieExport(app, w, async () => {
      const frozen = await mainReport(r => r.staticMode && r.paused)
      assert.equal(frozen.source, 'silent')
      assert.equal(frozen.power, 0)
      await delay(300)
      assert.equal((await report('main')).consumed, frozen.consumed)
    }, async () => {
      const restored = await running()
      assert.equal(restored.session, after.session)
      await mainReport(r => !r.staticMode && r.consumed > restored.consumed)
    })
    console.log('PASS Folium silent during export, same session resumed after cancellation')
  }
  assert.deepEqual(errors, [])
  console.log('PASS Folium compatibility, independent preview, resize, playback, seek, pause, switch, teardown')
} finally {
  await stopLoad(workers)
  await app.close()
}
