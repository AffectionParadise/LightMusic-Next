// 合成输入验证挂载与取消。两首本地歌曲默认测第一首原速整曲和切歌，--actions-only 只复测交互。
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { copyFileSync, mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { extname, join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { parseFile } from 'music-metadata'
import { _electron as electron } from 'playwright'
import { guideWave } from '../helpers/guide-wave.mjs'
import { reserveAudioOutput } from '../helpers/audio-output.mjs'
import { percent, startLoad, stopLoad, usage, waitIdle } from '../helpers/ambient-load.mjs'
import { observeFolium, observeStardrift } from '../helpers/folium-observer.mjs'
import { cancelMovieExport } from '../helpers/movie-cancel.mjs'

const args = process.argv.slice(2)
const files = args.filter(name => !name.startsWith('--'))
const full = files.length === 2
const load = args.includes('--load')
const exclusive = args.includes('--exclusive')
const actionsOnly = args.includes('--actions-only')
if (actionsOnly) assert.ok(full, '单独复测交互仍需两首本地歌曲')
if (exclusive) assert.ok(full && process.platform === 'win32', '独占验收需要 Windows 和两首本地歌曲')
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
    ...(exclusive ? { output: 'exclusive', volume: 0.005, volumeMode: 'last', mute: false,
      autoRate: true, depth: 'auto', nativeDevice: '' } : {}),
    mode: 100, transition: 'normal', style: mode, foliaRandom: false, foliaAutoHide: false,
    visualizerFps: full || args.includes('--capped') ? 60 : 0,
    hotSearch: false, suggest: false, followSystemMotion: false, followOS: false, spectrum: false }
}))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
if (full) await waitIdle()
using output = {
  // Chromium 不占用扬声器，独占分支由真实的原生输出管道持有端点。
  args: ['--mute-audio', '--disable-audio-output'],
  [Symbol.dispose]: exclusive ? await reserveAudioOutput() : () => {}
}
const app = await electron.launch({ args: [resolve('.'), ...output.args], env })
const workers = []
try {
  const w = await app.firstWindow()
  w.setDefaultTimeout(12000)
  const errors = []
  w.on('pageerror', error => errors.push(error.message))
  await w.addInitScript(observeFolium)
  await w.reload()
  await w.locator('main').waitFor()
  if (exclusive) {
    // 只统计原生输出实际收到的块，不替换或存储音频。另查端点协商结果，避免把浏览器回退计作通过。
    await app.evaluate(({ ipcMain }) => {
      globalThis.foliumPcm = {}
      ipcMain.on('pcm', (_, token, rate, bytes) => {
        const entry = globalThis.foliumPcm[token] ??= { rate, blocks: 0, nonzero: 0, invalid: 0 }
        if (rate !== entry.rate || bytes.byteLength !== 4096) return entry.invalid++
        entry.blocks++
        const samples = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4)
        if (samples.some(x => Number.isFinite(x) && Math.abs(x) > 1e-7)) entry.nonzero++
      })
    })
    await w.evaluate(() => {
      window.failedRoutes = 0
      window.light.onQueueUpdate(state => {
        if (state.outputFallback || state.deviceMissing) window.failedRoutes++
      })
    })
  }
  await w.keyboard.press('Escape')
  const send = command => w.evaluate(cmd => window.light.send(cmd), command)
  const report = side => w.evaluate(name => window.foliumTrace.report(name), side)
  const state = () => w.evaluate(async () => {
    const s = await window.light.initial()
    return { session: s.session, startedSession: s.startedSession, playing: s.playing,
      token: s.pcmSession ?? s.session, output: s.prefs.output, native: s.nativeOutput, info: s.outputInfo,
      failed: !!(s.error || s.outputFallback || s.deviceMissing || window.failedRoutes) }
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
  const verifyRoute = async label => {
    if (!exclusive) return
    const s = await until(state, s => s.failed || !!s.info)
    assert.ok(s.output === 'exclusive' && s.native && !s.failed && /^WASAPI · \d+ Hz · \w+LE$/.test(s.info), JSON.stringify(s))
    const counters = () => app.evaluate((_, token) => globalThis.foliumPcm[token], s.token)
    const previous = (await counters())?.nonzero ?? 0
    const pcm = await until(counters, p => p?.nonzero >= previous + 3)
    assert.equal(pcm.invalid, 0)
    const { outputOpenings, outputReopens } = JSON.parse(await send({ type: 'streamMetrics' }))
    assert.ok(outputOpenings > 0 && outputReopens.every(({ reason }) =>
      !['timeout', 'failure', 'backpressure', 'missing'].includes(reason)))
    console.log('route', label, JSON.stringify({ ...s, pcm, outputOpenings, outputReopens }))
    return { token: s.token, nonzero: pcm.nonzero, outputOpenings }
  }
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
  await verifyRoute('start')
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
      startLoad(workers, (actionsOnly ? 0 : Math.ceil(duration * 1000)) + 90000)
      await Promise.all(workers.map(worker => once(worker, 'online')))
      await w.waitForTimeout(1000)
    }
  }
  const baseline = await Promise.all([report('main'), report('studio')])
  await app.evaluate(({ ipcMain }) => {
    // 另起整曲统计，计数不包含开窗和调整尺寸时已经播放的样本。
    globalThis.foliumPcm = {}
    const ids = globalThis.foliumClockIds = []
    ipcMain.on('clock', (_, clock) => {
      if (clock.spectrumFrameId) ids.push(clock.session + '/' + clock.spectrumFrameId)
    })
  })
  for (const frame of [main, studio]) await frame.evaluate(() => window.starTrace.reset())
  await w.evaluate(() => window.foliumTrace.reset())
  const start = usage()
  console.log('BEGIN', duration, full, load, actionsOnly ? 'actions' : full ? 'whole' : 'guide')
  if (full) {
    await toggle()
    await running()
    const initial = await verifyRoute('dual')
    if (actionsOnly) await w.waitForTimeout(2500)
    else await w.waitForFunction(() => window.foliumTrace.ended.length > 0, null,
      { polling: 200, timeout: Math.ceil(duration * 1000) + 18000 })
    if (initial && !actionsOnly) {
      const last = await app.evaluate(() => globalThis.foliumPcm)
      console.log('whole', JSON.stringify(last))
      const pcm = last[initial.token]
      assert.ok(!pcm.invalid && pcm.blocks * 512 / pcm.rate >= duration - 1)
      assert.ok(pcm.nonzero > initial.nonzero)
    }
  } else await w.waitForTimeout(2500)
  const clockIds = await app.evaluate(() => globalThis.foliumClockIds)
  const stats = await w.evaluate(ids => window.foliumTrace.summary(ids), clockIds)
  const draws = await Promise.all([main, studio].map(frame => frame.evaluate(() => window.starTrace.finish())))
  console.log('dual', JSON.stringify({ ...stats, draws, cpu: percent(start, usage()) }))
  const reports = await Promise.all([report('main'), report('studio')])
  const consumed = reports.map((r, i) => r.consumed - baseline[i].consumed)
  console.log('reports', JSON.stringify({ reports, consumed }))
  assert.ok(consumed.every(count => count > 10))
  assert.equal(stats.duplicates + stats.main.back + stats.studio.back, 0)
  assert.ok(stats.nodes <= 1 && stats.main.counts.live > 10 && stats.studio.counts.preview > 10)
  assert.ok(stats.main.maxPower > 0 && stats.studio.maxPower > 0)
  assert.ok(stats.main.linked > 10 && stats.studio.linked === 0)
  assert.ok(!stats.main.counts.preview && !stats.studio.counts.live)
  for (const draw of draws) assert.ok(draw.draws > 10)
  // 连续换行时也只能由当前文档帧绘制一次。
  assert.ok(draws.every(draw => draw.duplicates === 0))
  assert.ok(draws[1].fps < 33)
  if (full && !actionsOnly) {
    assert.equal(stats.ended.length, 1)
    assert.ok(Math.abs(stats.ended[0] - duration) < 0.2 && stats.elapsed > (duration - 0.3) * 1000)
    await until(state, s => !s.playing)
    await toggle()
    await running()
  } else if (!full) {
    // 只向主舞台的星潮注入错误和持续超支，工作室继续消费自己的频谱。
    await main.evaluate(() => window.starTrace.inject())
    const slow = await mainReport(r => r.reduced === 1)
    const since = performance.now()
    assert.equal((await report('studio')).reduced, 0)
    const recovered = await mainReport(r => r.reduced === 0)
    console.log('budget', JSON.stringify({ slow, recovered, reducedMs: Math.round(performance.now() - since) }))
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
  const targets = [12, 37, 15, 31, 20, 35]
  await w.evaluate(() => {
    window.seekAcks = []
    window.stopSeekProbe = window.light.onSeek(({ session, time }) => window.seekAcks.push([session, time]))
  })
  const actionMs = {}
  let started
  for (const time of targets) {
    started = performance.now()
    await seek(time)
    if (time !== targets.at(-1)) await w.waitForTimeout(100)
  }
  const sought = await running()
  await w.waitForFunction(() => Math.abs(window.foliumTrace.lastTime - 35) < 1.5)
  actionMs.lastSeek = Math.round(performance.now() - started)
  const acks = await w.evaluate(() => {
    window.stopSeekProbe()
    return window.seekAcks
  })
  console.log('seek', beforeSeek, sought.session, await w.evaluate(() => window.foliumTrace.lastTime), acks.length)
  assert.deepEqual(acks, targets.map(time => [beforeSeek, time]))
  assert.equal(sought.session, beforeSeek)
  await verifyRoute('seek')
  started = performance.now()
  await toggle()
  assert.equal((await mainReport(r => r.paused)).source, 'silent')
  actionMs.pause = Math.round(performance.now() - started)
  // 播放器暂停后还会发送约半秒收尾时钟，等它停止再核对独立预览。
  await w.waitForTimeout(850)
  const paused = await report('studio')
  await w.waitForTimeout(850)
  const continued = await report('studio')
  console.log('paused preview', paused.source, continued.source, continued.consumed - paused.consumed)
  assert.ok(continued.source === 'preview' && continued.consumed > paused.consumed + 2)
  assert.equal((await report('main')).source, 'silent')
  started = performance.now()
  await toggle()
  await running()
  actionMs.resume = Math.round(performance.now() - started)
  const resumed = await verifyRoute('resume')
  for (const type of ['next', 'previous']) {
    const before = await session()
    started = performance.now()
    // 在渲染窗口内单独记录状态到达和首包时间，避免把跨进程轮询延迟算进切歌。
    await w.evaluate(({ type, before }) => {
      const start = performance.now()
      const mark = {}
      const off = window.light.onQueueUpdate(s => {
        if (s.session === before) return
        const elapsed = Math.round(performance.now() - start)
        mark.session ??= elapsed
        if (s.outputInfo) mark.device ??= elapsed
        if (s.startedSession === s.session) mark.started ??= elapsed
      })
      window.foliumTrace.live = session => {
        if (session !== before) mark.spectrum ??= Math.round(performance.now() - start)
      }
      window.finishHandoff = () => {
        off()
        delete window.foliumTrace.live
        return mark
      }
      return window.light.send({ type })
    }, { type, before })
    await until(state, s => s.session !== before)
    await running()
    assert.equal((await report('main')).session, await session())
    actionMs[type] = Math.round(performance.now() - started)
    const route = await verifyRoute(type)
    const handoff = await w.evaluate(() => window.finishHandoff())
    console.log('handoff', type, JSON.stringify(handoff))
    assert.ok(Number.isFinite(handoff.started) && Number.isFinite(handoff.spectrum))
    if (exclusive) {
      assert.ok(Number.isFinite(handoff.device))
      assert.equal(route.outputOpenings, resumed.outputOpenings, '同端点切歌重复打开独占设备')
      assert.notEqual(route.token, before)
    }
  }
  console.log('actionMs', JSON.stringify(actionMs))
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
  await verifyRoute('close')
  if (args.includes('--island')) {
    // 全曲统计结束后再开隐藏的原生窗口，直接核对任务栏预加载收到的五个兼容电平及帧号。
    const island = app.waitForEvent('window', { timeout: 12000 })
    await send({ type: 'island' })
    const strip = await island
    await strip.locator('.island-expand').waitFor({ timeout: 12000 })
    const clocks = await strip.evaluate(() => new Promise((resolve, reject) => {
      const ids = []
      const timer = setTimeout(() => finish('音乐岛时钟超时'), 12000)
      function finish(error) {
        clearTimeout(timer)
        off()
        if (error) reject(Error(error))
        else resolve(ids)
      }
      const off = window.light.watch(() => {}, clock => {
        if (clock.levels.length !== 5 || !clock.levels.every(x => x >= 0 && x <= 1)) return finish('音乐岛电平越界')
        if (clock.spectrumFrameId) ids.push(clock.session + '/' + clock.spectrumFrameId)
        if (ids.length === 24) finish()
      }, () => {})
    }))
    // 音乐岛 IPC 可能先于主窗口的 React 提交。保留即时读数，等主舞台赶到末帧后再核对一次。
    const compare = () => w.evaluate(ids => {
      const main = new Set(window.foliumTrace.frames.filter(f => f.side === 'main' && f.source === 'live')
        .map(f => f.session + '/' + f.id))
      return ids.flatMap((id, index) => main.has(id) ? [] : [index])
    }, clocks)
    const pending = await compare()
    assert.ok(clocks.every(key => key.startsWith(after.session + '/')))
    assert.ok(await app.evaluate((_, ids) => {
      const issued = new Set(globalThis.foliumClockIds)
      return ids.every(key => issued.has(key))
    }, clocks))
    await mainReport(r => r.session === after.session && r.frameId >= Number(clocks.at(-1).split('/')[1]))
    const missing = await compare()
    console.log('island', clocks.length, clocks.length - missing.length, JSON.stringify({ pending, missing }))
    assert.deepEqual(missing, [], '主舞台未收到音乐岛对应的实时频谱帧')
    await send({ type: 'island' })
  }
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
