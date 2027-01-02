// 合成输入验证挂载与取消。两首本地歌曲默认测第一首原速整曲和切歌，--actions-only 只复测交互。
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { copyFileSync, writeFileSync } from 'node:fs'
import { extname, join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { parseFile } from 'music-metadata'
import { _electron as electron } from 'playwright'
import catalog from '../../src/shared/catalog.json' with { type: 'json' }
import { ownApplication, temporaryProfile } from '../helpers/electron-session.mjs'
import { launchDebugApplication } from '../helpers/debug-transport.mjs'
import { guideWave } from '../helpers/guide-wave.mjs'
import { reserveAudioOutput } from '../helpers/audio-output.mjs'
import { percent, startLoad, stopLoad, usage, waitIdle } from '../helpers/ambient-load.mjs'
import {
  beginFoliumHandoff, foliumScene, observeEmbeddedDraws, observeFolium, observeStardrift,
  observeStageDocument, waitForFoliumSong
} from '../helpers/folium-observer.mjs'
import { delayFirstSignal, installPaintDelay, simulateBusySignal, verifyPaintDelay } from '../helpers/folium-paint-delay.mjs'
import { cancelMovieExport } from '../helpers/movie-cancel.mjs'
import { withFrameRemoval } from '../helpers/pv-preview.mjs'
import { captureCompositor, compareFoliumStalls, compareStyleReturn, watchFoliumClocks } from '../helpers/folium-trace.mjs'
import { glassTestCover, observeGlassCover, verifyGlassCover } from '../helpers/folium-cover.mjs'
import { watchExclusiveSink, watchTapDelivery, watchStyleReturn } from '../helpers/folium-output.mjs'

const args = process.argv.slice(2)
const files = args.filter(name => !name.startsWith('--'))
const full = files.length === 2
const load = args.includes('--load')
const exclusive = args.includes('--exclusive')
const endpoint = args.includes('--endpoint')
const actionsOnly = args.includes('--actions-only')
if (endpoint) assert.ok(exclusive, '端点周期诊断需要真实独占输出')
if (actionsOnly) assert.ok(full, '单独复测交互仍需两首本地歌曲')
if (exclusive) assert.ok(full && process.platform === 'win32', '独占验收需要 Windows 和两首本地歌曲')
assert.ok(full || files.length === 0 && !load)
await using profile = await temporaryProfile('lm-folium-')
const ids = ['a'.repeat(64), 'b'.repeat(64)]
const data = {}
const mod = args.find(name => name.startsWith('--mod='))?.slice(6)
const covers = !full && mod === 'lizi-581-spatial-glass'
const skew = args.includes('--stall-skew')
const extended = args.includes('--stall-long')
const busy = args.includes('--stall-busy')
const stall = skew || extended || busy || args.includes('--stall')
const fromStart = ['--trace-start', '--trace-whole', '--trace-stall', '--trace-stage', '--trace-pcm', '--trace-wake', '--trace-submit']
const trace = args.find(arg => [...fromStart, '--trace-focus', '--trace-early', '--trace-late', '--trace'].includes(arg))
if (trace === '--trace-pcm' || trace === '--trace-wake') assert.ok(endpoint, '采集延迟追踪需要 --endpoint')
if (trace) assert.ok(mod && full && !actionsOnly, '合成追踪仅用于编号舞台的本地整曲诊断')
if (stall) assert.ok(!full && /^lizi-(581|582|614|674)-/.test(mod), '停绘注入仅允许四个内置舞台的合成回归')
if (mod !== undefined) assert.match(mod, /^lizi-\d+-[a-z0-9-]+$/, '需要编号舞台的完整注册 ID')
const mode = mod ? 'mod:' + mod + ':stage' : 'mod:stardrift:stardrift'
console.log('stage', mode)
for (const [i, id] of ids.entries()) {
  const path = join(profile.path, id + (full ? extname(files[i]) : '.wav'))
  if (full) copyFileSync(files[i], path)
  else writeFileSync(path, guideWave(70 + i))
  const { format } = await parseFile(path, { duration: true, skipCovers: true })
  assert.ok(format.duration > 45)
  console.log('input', i, format.sampleRate, format.duration)
  data[id] = { id, path, duration: format.duration, title: '舞台测试 ' + i, qualityChecked: true }
  if (covers) Object.assign(data[id], glassTestCover(profile.path, i))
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
const app = await launchDebugApplication(() => electron.launch({ args: [resolve('.'), ...output.args], env }))
// 渲染端断连时应用可能仍占着声卡。先经主进程正常退出并确认子进程释放，再交还独占锁、清理临时资料。
await using appSession = ownApplication(app)
const workers = []
let readTrace, arrivals
async function flushTrace() {
  if (!readTrace) return
  const read = readTrace
  readTrace = undefined
  const summary = await read()
  const pcm = arrivals && compareFoliumStalls([{ stalls: [{ at: summary.at, gap: summary.spanMs }] }], arrivals)
  console.log('compositor', JSON.stringify({ ...summary, pcm: pcm?.rows[0] }))
}
try {
  const w = await appSession.firstWindow()
  w.setDefaultTimeout(12000)
  const errors = []
  w.on('pageerror', error => errors.push(error.message))
  await w.addInitScript(observeFolium)
  if (endpoint) {
    await app.evaluate(watchExclusiveSink)
    await w.addInitScript(watchTapDelivery)
  }
  if (stall) await w.addInitScript(installPaintDelay)
  if (mod) {
    const probes = stall ? [installPaintDelay, observeEmbeddedDraws] : [observeEmbeddedDraws]
    if (covers) probes.push(observeGlassCover)
    if (busy) probes.push(simulateBusySignal)
    if (skew) probes.unshift(delayFirstSignal)
    await w.addInitScript(observeStageDocument, probes.map(probe => '(' + probe.toString() + ')();').join('\n'))
  }
  await w.reload()
  await w.locator('main').waitFor()
  await appSession.rememberDocument('main')
  if (exclusive) {
    // 只统计原生输出实际收到的块，不替换或存储音频。另查端点协商结果，避免把浏览器回退计作通过。
    await app.evaluate(({ ipcMain }) => {
      globalThis.foliumPcm = {}
      ipcMain.on('pcm', (_, token, rate, bytes) => {
        const entry = globalThis.foliumPcm[token] ??= { rate, blocks: 0, nonzero: 0, invalid: 0, gaps: [] }
        if (rate !== entry.rate || bytes.byteLength !== 4096) return entry.invalid++
        // 对照主进程实际收包间隔和两块画布的时段，区分音频交付与渲染停顿。
        const now = Date.now()
        if (globalThis.foliumArrivals) (globalThis.foliumArrivals[token] ??= []).push(now)
        if (now - entry.last > 100 && entry.gaps.length < 12) entry.gaps.push({ at: entry.last, gap: now - entry.last })
        entry.last = now
        entry.blocks++
        const samples = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4)
        if (samples.some(x => Number.isFinite(x) && Math.abs(x) > 1e-7)) entry.nonzero++
      })
    })
    await w.evaluate(() => {
      window.failedRoutes = []
      window.light.onQueueUpdate(state => {
        // 保留首个异常及所属会话。恢复后的快照会覆盖原因，错误原文还可能包含设备名或文件名。
        if ((state.outputFallback || state.deviceMissing) && window.failedRoutes.length < 8) {
          window.failedRoutes.push({ at: Date.now(), session: state.session, fallback: !!state.outputFallback,
            missing: !!state.deviceMissing, error: !!state.error })
        }
      })
    })
  }
  await w.keyboard.press('Escape')
  const send = command => w.evaluate(cmd => window.light.send(cmd), command)
  const report = side => w.evaluate(name => window.foliumTrace.report(name), side)
  const state = () => w.evaluate(async () => {
    const s = await window.light.initial()
    const failures = window.failedRoutes ?? []
    return { session: s.session, startedSession: s.startedSession, playing: s.playing,
      token: s.pcmSession ?? s.session, output: s.prefs.output, native: s.nativeOutput, info: s.outputInfo,
      failed: !!(s.error || s.outputFallback || s.deviceMissing || failures.length),
      error: !!s.error, fallback: !!s.outputFallback, missing: !!s.deviceMissing, failures }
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
    if (s.failed) {
      const { outputOpenings, outputReopens } = JSON.parse(await send({ type: 'streamMetrics' }))
      console.log('route failure', label, JSON.stringify({ ...s, outputOpenings, outputReopens }))
    }
    assert.ok(s.output === 'exclusive' && s.native && !s.failed && /^WASAPI · \d+ Hz · \w+LE$/.test(s.info), JSON.stringify(s))
    const counters = () => app.evaluate((_, token) => globalThis.foliumPcm[token], s.token)
    const previous = (await counters())?.nonzero ?? 0
    const pcm = await until(counters, p => p?.nonzero >= previous + 3)
    assert.equal(pcm.invalid, 0)
    if (endpoint && label === 'start') {
      const sinks = await app.evaluate(() => globalThis.foliumOutputs)
      console.log('warmup', JSON.stringify(sinks))
      assert.ok(sinks.some(sink => sink.writes && sink.period), '独占插件未提供周期诊断')
    }
    const { outputOpenings, outputReopens, outputHandoff } = JSON.parse(await send({ type: 'streamMetrics' }))
    assert.ok(outputOpenings > 0 && outputReopens.every(({ reason }) =>
      !['timeout', 'failure', 'backpressure', 'missing'].includes(reason)))
    console.log('route', label, JSON.stringify({ ...s, pcm, outputOpenings, outputHandoff, outputReopens }))
    if (label === 'previous' || label === 'next') assert.equal(outputHandoff?.status, 'ready')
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
    if (mod) {
      await frame.locator('#stage[data-mode="' + mode + '"]').waitFor({ state: 'attached' })
      const scene = await foliumScene(frame, mode)
      await scene.waitForFunction(() => window.starTrace?.ready)
      return scene
    }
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
  assert.ok(single.presented && (mod || single.resized))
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
  if (covers) await verifyGlassCover([main, studio], 0)
  const win = await app.browserWindow(w)
  const width = await main.evaluate(() => innerWidth)
  await win.evaluate(window => {
    const [width, height] = window.getContentSize()
    window.setContentSize(width + 60, height + 45)
  })
  if (mod) await main.waitForFunction(w => innerWidth !== w, width)
  else await mainReport(r => r.resized > single.resized)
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
  await app.evaluate(({ ipcMain }, record) => {
    // 另起整曲统计，计数不包含开窗和调整尺寸时已经播放的样本。
    globalThis.foliumPcm = {}
    if (record) globalThis.foliumArrivals = {}
    const ids = globalThis.foliumClockIds = []
    ipcMain.on('clock', (_, clock) => {
      if (clock.spectrumFrameId) ids.push(clock.session + '/' + clock.spectrumFrameId)
    })
  }, exclusive && !actionsOnly && !!mod)
  if (endpoint) {
    await w.evaluate(() => { window.foliumTap = {} })
    await app.evaluate(() => { globalThis.foliumOutputs.length = 0 })
  }
  for (const [index, frame] of [main, studio].entries())
    await frame.evaluate(([side, early]) => window.starTrace.reset(side, early),
      [trace === '--trace-stage' || trace === '--trace-submit' ? index : undefined, trace === '--trace-submit'])
  await w.evaluate(() => window.foliumTrace.reset())
  if (full && !actionsOnly) await w.evaluate(watchFoliumClocks)
  const start = usage()
  let wholeToken
  console.log('BEGIN', duration, full, load, actionsOnly ? 'actions' : full ? 'whole' : 'guide')
  if (full) {
    // 起播轮先开启追踪，避免等到设备与非零 PCM 都确认后才开始看第一帧。其他轮沿用原测量顺序。
    const play = async () => {
      await toggle()
      await running()
      return verifyRoute('dual')
    }
    const ended = () => w.waitForFunction(() => window.foliumTrace.ended.length > 0, null,
      { polling: 200, timeout: Math.ceil(duration * 1000) + 18000 })
    let initial
    if (fromStart.includes(trace)) {
      const armed = Promise.withResolvers()
      const [recording, route] = await Promise.all([
        captureCompositor(w, duration, trace, armed.resolve),
        armed.promise.then(async () => {
          const route = await play()
          await ended()
          return route
        })
      ])
      readTrace = recording
      initial = route
    } else {
      initial = await play()
      if (actionsOnly) await w.waitForTimeout(2500)
      else [readTrace] = await Promise.all([trace ? captureCompositor(w, duration, trace) : undefined, ended()])
    }
    if (initial && !actionsOnly) {
      const last = await app.evaluate(() => globalThis.foliumPcm)
      console.log('whole', JSON.stringify(last))
      const pcm = last[initial.token]
      wholeToken = initial.token
      if (endpoint) {
        const tap = await w.evaluate(token => window.foliumTap[token], wholeToken)
        const sinks = await app.evaluate(() => globalThis.foliumOutputs)
        console.log('endpoint', JSON.stringify({ tap, sinks }))
        assert.ok(tap?.count && sinks.some(sink => sink.period && sink.writes), '未观测到采集端口或独占写入周期')
      }
      assert.ok(!pcm.invalid && pcm.blocks * 512 / pcm.rate >= duration - 1)
      assert.ok(pcm.nonzero > initial.nonzero)
    }
  } else await w.waitForTimeout(2500)
  const clockIds = await app.evaluate(() => globalThis.foliumClockIds)
  const stats = await w.evaluate(ids => window.foliumTrace.summary(ids), clockIds)
  const draws = await Promise.all([main, studio].map(frame => frame.evaluate(() => window.starTrace.finish())))
  console.log('dual', JSON.stringify({ ...stats, draws, cpu: percent(start, usage()) }))
  const reports = await Promise.all([report('main'), report('studio')])
  if (mod && wholeToken !== undefined) {
    arrivals = await app.evaluate((_, token) => {
      const times = globalThis.foliumArrivals[token]
      globalThis.foliumArrivals = undefined
      return times
    }, wholeToken)
    console.log('continuity', JSON.stringify(compareFoliumStalls(draws, arrivals)))
  }
  const consumed = reports.map((r, i) => r.consumed - baseline[i].consumed)
  console.log('reports', JSON.stringify({ reports, consumed }))
  assert.ok(consumed.every(count => count > 10))
  assert.equal(stats.duplicates + stats.main.back + stats.studio.back, 0)
  assert.ok(stats.nodes <= 1 && stats.main.counts.live > 10 && stats.studio.counts.preview > 10)
  assert.ok(stats.main.maxPower > 0 && stats.studio.maxPower > 0)
  assert.ok(stats.main.linked > 10 && stats.studio.linked === 0)
  assert.ok(!stats.main.counts.preview && !stats.studio.counts.live)
  for (const draw of draws) assert.ok(draw.draws > 10)
  if (mod) {
    assert.ok(draws.every(draw => draw.ticks > 10 && draw.audible > 0 && !draw.lost && !draw.wrongTime))
  } else {
    // 星潮连续换行时也只能由当前文档帧绘制一次。
    assert.ok(draws.every(draw => draw.duplicates === 0))
  }
  if (full && !actionsOnly) {
    assert.equal(stats.ended.length, 1)
    assert.ok(stats.clockSpan && stats.clockSpan.fromMs < 1000 && stats.clockSpan.rate === 1 &&
      !stats.clockSpan.seeking && !stats.clockSpan.ratechange, '没有观测到同一媒体从起点原速播放至自然结束')
    assert.ok(Math.abs(stats.ended[0] - duration) < 0.2 && stats.elapsed > (duration - 0.3) * 1000)
    await until(state, s => !s.playing)
    await toggle()
    await running()
  } else if (!full && !mod) {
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
    // 样本每四秒换行。切入静态模式会重建画布，换行也需要绘制，单独测量同一句内的停绘。
    await seek(17)
    await w.waitForFunction(() => window.foliumTrace.lastTime >= 17 && window.foliumTrace.lastTime < 18)
    const beforeStatic = await report('main')
    await send({ type: 'settings', patch: { staticLyrics: true } })
    const still = await mainReport(r => r.staticMode && r.resized > beforeStatic.resized)
    assert.ok(still.paused && still.source === 'silent')
    await w.waitForTimeout(450)
    const idle = await report('main')
    assert.ok(idle.staticMode && idle.paused && idle.source === 'silent')
    assert.ok(idle.presented - still.presented <= 2)
    assert.ok(await w.evaluate(() => window.foliumTrace.lastTime >= 17 && window.foliumTrace.lastTime < 20))
    await main.evaluate(() => window.starTrace.reset())
    await seek(21)
    await w.waitForFunction(() => window.foliumTrace.lastTime >= 21 && window.foliumTrace.lastTime < 24)
    await main.waitForFunction(() => window.starTrace.finish().draws > 0)
    assert.ok((await report('main')).staticMode)
    await send({ type: 'settings', patch: { staticLyrics: false } })
    await running()
  }
  if (stall) await verifyPaintDelay(w, [main, studio], report, { glass: covers, skew, extended, busy })
  const beforeSeek = await session()
  let pair = [main, studio]
  const observe = async label => {
    if (!mod) return
    const result = await Promise.all(pair.map(frame => frame.evaluate(() => {
      const stats = window.starTrace.finish()
      window.starTrace.reset()
      return stats
    })))
    console.log('draws', label, JSON.stringify(result))
    assert.ok(result.every(r => !r.lost))
    return result
  }
  if (mod) await Promise.all(pair.map(frame => frame.evaluate(() => window.starTrace.reset())))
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
  if (mod) {
    await main.waitForFunction(() => Math.abs(window.starTrace.time - 35) < 1.5)
    await observe('seek')
  }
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
  if (mod) {
    const [stage, editor] = await observe('pause')
    assert.equal(stage.playing, false)
    assert.ok(editor.playing && editor.draws > 10 && editor.audible > 0)
  }
  started = performance.now()
  await toggle()
  await running()
  actionMs.resume = Math.round(performance.now() - started)
  const resumed = await verifyRoute('resume')
  await observe('resume')
  for (const type of ['next', 'previous']) {
    const before = await session()
    started = performance.now()
    await w.evaluate(beginFoliumHandoff, { type, before })
    await until(state, s => s.session !== before)
    await running()
    assert.equal((await report('main')).session, await session())
    actionMs[type] = Math.round(performance.now() - started)
    const route = await verifyRoute(type)
    const handoff = await w.evaluate(() => window.finishHandoff())
    console.log('handoff', type, JSON.stringify(handoff))
    if (mod) {
      // 不同舞台可原地更新或重新挂载。以新歌曲的初始化、绘制和非零频段为准。
      const old = pair
      pair = await Promise.all([attach('main > iframe.folia'), attach('.fx-screen iframe.folia')])
      const index = type === 'next' ? 1 : 0
      await waitForFoliumSong(pair, index)
      const active = await observe(type)
      if (mod === 'lizi-581-spatial-glass') {
        // 同时检查舞台消费结果。仅有时钟、频谱和 WebGL 绘制不能证明歌词到达了新文档。
        const count = Math.ceil(data[ids[index]].duration / 4)
        assert.deepEqual(active.map(r => r.stageLines), [count, count])
        if (covers) await verifyGlassCover(pair, index)
      }
      console.log('scene', type, JSON.stringify(active.map((r, i) => ({
        reused: pair[i] === old[i], firstMs: Math.round(r.firstSongDraw - handoff.origin),
        resumedPosition: r.resumedPosition
      }))))
      if (/^lizi-(581|582|614|674)-/.test(mod)) {
        assert.ok(pair.every((frame, i) => frame === old[i]))
        for (const draw of active) {
          const init = draw.changes.find(change => change.changed)
          assert.ok(init && init.position !== null && init.position < 2000,
            '新歌第一次初始化仍在使用旧时间轴 ' + JSON.stringify(init))
        }
      }
    }
    assert.ok(Number.isFinite(handoff.started) && Number.isFinite(handoff.spectrum))
    if (exclusive) {
      assert.ok(Number.isFinite(handoff.device))
      assert.equal(route.outputOpenings, resumed.outputOpenings, '同端点切歌重复打开独占设备')
      assert.notEqual(route.token, before)
    }
  }
  console.log('actionMs', JSON.stringify(actionMs))
  await stopLoad(workers)
  await flushTrace()
  await w.locator('.fx-play').click()
  assert.equal((await until(() => report('studio'), r => r.paused)).source, 'silent')
  assert.equal((await report('main')).source, 'live')
  if (endpoint) {
    // 交互轮不计作整曲。从返回前最后一块开始另计交付，避免切歌前的间隔混入本次。
    const { token } = await state()
    await app.evaluate((_, id) => {
      globalThis.foliumArrivals = { [id]: [globalThis.foliumPcm[id].last] }
    }, token)
    await w.evaluate(watchStyleReturn, { token, count: catalog.styles.length })
  }
  // 宿主先移除工作室时，跨进程的原舞台卸载通知可能仍在路上。按同一次操作的剩余时限核对。
  await withFrameRemoval(w, studio, async () => {
    await w.keyboard.press('Escape')
    await w.locator('.fx-workspace').waitFor({ state: 'detached' })
  })
  if (endpoint) await w.waitForFunction(() => window.foliumReturn.completeMs != null)
  const after = await running()
  await mainReport(r => r.session === after.session && r.consumed > after.consumed)
  console.log('after', JSON.stringify(after))
  const closed = await verifyRoute('close')
  if (endpoint) {
    const { tapTimes, ...result } = await w.evaluate(() => {
      const snapshot = window.foliumReturn
      delete window.foliumReturn
      return snapshot
    })
    const { sink, times } = await app.evaluate((_, id) => {
      const times = globalThis.foliumArrivals[id]
      globalThis.foliumArrivals = undefined
      return { sink: globalThis.foliumOutputs.at(-1), times }
    }, closed.token)
    const pcm = compareStyleReturn(result, times)
    const tap = compareStyleReturn(result, tapTimes)
    console.log('return', JSON.stringify({ ...result, tap, pcm, sink }))
    assert.equal(result.token, closed.token)
    assert.equal(tap.max, result.tapMax)
    assert.equal(tap.blocks, result.tapBlocks + 1)
    assert.ok(pcm.blocks >= 4 && result.tapBlocks >= 3 && sink?.writes > 0)
    assert.deepEqual(await w.locator('.styles [data-edit]').evaluateAll(nodes => nodes.map(n => n.dataset.edit)),
      catalog.styles.map(item => item.id))
    await w.locator('.style-tune-current:focus').waitFor()
  }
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
  if (mod) {
    assert.ok(stats.main.clocks > 10 && stats.main.missing === 0, '主舞台遗漏已编号的播放时钟')
    assert.ok(draws.every(r => r.maxPacketGap < 350), '频谱更新间隔超过有效期')
    if (/^lizi-(582|614)-/.test(mod)) assert.ok(draws.every(r => r.keywords < r.ticks / 4))
    if (mod === 'lizi-674-neon-alley') assert.ok(draws.every(r => !r.spectra))
    if (mod === 'lizi-581-spatial-glass') assert.ok(draws.every(r => r.spectra > 0))
  }
  assert.ok(draws[1].fps < 33, '预览画布超出 30 帧预算 ' + draws[1].fps)
  console.log('PASS Folium compatibility, independent preview, resize, playback, seek, pause, switch, teardown')
} catch (error) {
  // 只观察同一文档是否存活。整曲和独占验收都不能重连后接上次的计数。
  if (await appSession.disconnected(error).catch(() => false))
    console.error('测试连接中断，原舞台仍在运行，本轮不计为通过')
  throw error
} finally {
  await stopLoad(workers)
  // 后续交互失败仍要收回整曲的追踪，避免用读流异常覆盖原来的失败位置。
  await flushTrace().catch(error => console.error('读取合成追踪失败', error.message))
}
