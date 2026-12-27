// Run after npm run build. A physical Apple Silicon pass requires the explicit
// --apple-silicon guard. Hosted Apple guests are only additional coverage.
import { _electron as electron } from 'playwright'
import { mkdirSync, mkdtempDisposableSync, writeFileSync, openSync, closeSync, writeSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import assert from 'node:assert/strict'
import { graphics } from '../helpers/folia-gpu.mjs'
import { verifyMachine, gpuBusy } from '../helpers/folia-machine.mjs'
import { guideWave } from '../helpers/guide-wave.mjs'

const minutes = Number(process.argv.find((arg) => arg.startsWith('--minutes='))?.split('=')[1] ?? 30)
assert.ok(Number.isFinite(minutes) && minutes >= 1 && minutes <= 120)
const trio = process.argv.includes('--trio')
const releaseProfile = process.argv.includes('--release-profile')
assert.ok(!releaseProfile || trio, '--release-profile requires --trio')
const duration = Math.ceil(minutes * 60) + (releaseProfile ? 600 : 240)
using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-endurance-'))
const id = 'd'.repeat(64)
const path = join(profile.path, id + '.wav')
// Stream the fixture into the temp file so a long run does not allocate
// a session-sized audio buffer in the test driver.
const wave = guideWave(1)
const pcm = wave.subarray(44)
wave.writeUInt32LE(36 + pcm.length * duration, 4)
wave.writeUInt32LE(pcm.length * duration, 40)
const file = openSync(path, 'wx')
try {
  writeSync(file, wave)
  for (let i = 1; i < duration; i++) writeSync(file, pcm)
} finally {
  closeSync(file)
}
const text = Array.from({ length: Math.ceil(duration / 4) }, (_, index) => {
  const t = index * 4
  return (
    '[' +
    String(Math.floor(t / 60)).padStart(2, '0') +
    ':' +
    String(t % 60).padStart(2, '0') +
    '.00]Test ' +
    index
  )
})
writeFileSync(join(profile.path, id + '.lrc'), text.join('\n'))
writeFileSync(
  join(profile.path, 'library.json'),
  JSON.stringify({
    version: 1,
    data: {
      [id]: { id, path, title: 'Test', artist: 'QA', format: 'WAV', duration, qualityChecked: true }
    },
    current: id,
    queue: [{ id, key: id }],
    lists: [{ id: 'local', kind: 'local', title: 'QA', ids: [id] }],
    prefs: {
      autoCheckUpdates: false,
      onlineLyrics: false,
      hotSearch: false,
      autoResume: false,
      output: 'browser',
      followSystemMotion: false,
      followOS: false,
      style: 'partita',
      mode: 101,
      visualizerFps: 30
    }
  })
)
const env = {
  ...process.env,
  LIGHTMUSIC_PROFILE: profile.path,
  LIGHTMUSIC_TEST_WINDOWS: process.env.CI || process.platform === 'darwin' ? 'visible' : 'hidden'
}
delete env.ELECTRON_RUN_AS_NODE
const output = resolve('.scratch/runs/folia-endurance')
mkdirSync(output, { recursive: true })
const report = { minutes, phases: [], checkpoints: [], issues: [] }
let sampling = false
let poll
const gpuReadings = []
async function sampleLoad() {
  const value = await gpuBusy()
  if (!sampling) return
  if (value !== null) gpuReadings.push(value)
  poll = setTimeout(sampleLoad, 2000)
}
const save = () => writeFileSync(join(output, 'results.json'), JSON.stringify(report, null, 2))
const app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
const percentile = (values, p) => [...values].sort((a, b) => a - b)[Math.floor((values.length - 1) * p)]
const mean = (list) => (list.length ? Math.round(list.reduce((a, b) => a + b, 0) / list.length) : null)

try {
  const page = await app.firstWindow()
  page.setDefaultTimeout(16000)
  page.on('crash', () => {
    report.issues.push('player renderer crashed')
    console.log('::error title=Playback::player renderer crashed')
  })
  await page.locator('main > header').waitFor()
  const device = (report.device = await graphics(app, page))
  verifyMachine(device)
  console.log('::notice title=Renderer::' + JSON.stringify(device))
  assert.ok(device.hardware, 'hardware WebGL2 required')
  await app.evaluate(({ app }) => {
    globalThis.gpuFailures = 0
    app.on('child-process-gone', (_, info) => {
      if (info.type === 'GPU') globalThis.gpuFailures++
    })
  })
  page.on('pageerror', (error) => report.issues.push(error.name))
  page.on('console', (msg) => {
    const problem = msg
      .text()
      .match(
        /too many active webgl|shader error|stage renderer failed|initialization failed|CONTEXT_LOST_WEBGL/i
      )
    if (problem) report.issues.push(problem[0])
    if (/Folia stage recreated/.test(msg.text())) console.log('::warning title=Stage::' + msg.text().slice(0, 110))
  })
  const send = (command) => page.evaluate((value) => window.light.send(value), command)
  const state = () =>
    page.evaluate(async () => {
      const { session, time, playing } = await window.light.initial()
      return { session, time, playing }
    })
  await send({ type: 'play', ids: [id] })
  await page.getByRole('button', { name: '打开播放页' }).click()
  const session = (await state()).session
  let host, dev, stageContext
  report.recoveries = []
  const attach = async (mode) => {
    const root = await page.locator('main > iframe.folia').elementHandle()
    host = await root.contentFrame()
    await host.waitForFunction((name) => document.getElementById('stage')?.dataset.mode === name, mode)
    // Some macOS builds place the stage in the player's renderer. Select
    // the actual stage document even when both frames share a CDP target.
    try {
      dev = await page.context().newCDPSession(host)
      report.target = 'stage'
    } catch (error) {
      if (!error.message.includes('does not have a separate CDP session')) throw error
      dev = await page.context().newCDPSession(page)
      report.target = 'shared'
    }
    const contexts = []
    dev.on('Runtime.executionContextCreated', ({ context }) => {
      if (context.auxData?.isDefault) contexts.push(context.id)
    })
    await dev.send('Runtime.enable')
    stageContext = undefined
    for (const contextId of contexts) {
      const { result } = await dev.send('Runtime.evaluate', {
        contextId,
        expression: 'document.getElementById("stage") && location.href'
      })
      if (result.value === host.url()) stageContext = contextId
    }
    assert.ok(stageContext, 'unable to identify the active Folia document')
    console.log('Stage target', report.target)
  }
  await attach('partita')
  const ready = async (style, visualizerFps = 30) => {
    const start = performance.now()
    await send({ type: 'settings', patch: { style, visualizerFps } })
    await host.waitForFunction((mode) => document.getElementById('stage')?.dataset.mode === mode, style)
    await page.locator('main > iframe.folia[data-stage-state=ready]').waitFor()
    return Math.round(performance.now() - start)
  }

  // Count frames with actual WebGL2 draws separately from animation callbacks.
  const road = 'mod:lizi-559-highway:stage'
  await ready(road, 0)
  // Chromium may swap the temporary about:blank target when the sandboxed
  // srcdoc gets its own renderer. Install the counter in the live canvas
  // document, after the visualizer has replaced the provisional frame.
  const canvas = host.frameLocator('iframe').first().locator('canvas').first()
  await canvas.waitFor({ state: 'attached' })
  console.log('Embedded canvas mounted')
  const installCounter = () => canvas.evaluate(() => {
    if (window.__drawCounter) return
    let dirty = false
    for (const op of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) {
      const original = WebGL2RenderingContext.prototype[op]
      WebGL2RenderingContext.prototype[op] = function (...args) {
        dirty = true
        return original.apply(this, args)
      }
    }
    const counter = window.__drawCounter = { frames: 0 }
    function count() {
      if (dirty) counter.frames++
      dirty = false
      requestAnimationFrame(count)
    }
    requestAnimationFrame(count)
  })
  for (const [name, limit] of [
    ['open', 0],
    ['cap', 24],
    ['pause', 24],
    ['resume', 30]
  ]) {
    if (name === 'pause' || name === 'resume') await send({ type: 'toggle' })
    if (name !== 'pause') await ready(road, limit)
    await page.waitForTimeout(1200)
    await installCounter()
    const frameSample = () => canvas.evaluate(() => {
      if (!window.__drawCounter) throw new Error('visualizer document changed during frame sampling')
      return [performance.now(), window.__drawCounter.frames]
    })
    const [begin, first] = await frameSample()
    const usage = []
    for (let i = 0; i < 4; i++) {
      await page.waitForTimeout(950)
      const value = await gpuBusy()
      if (value !== null) usage.push(value)
    }
    const [finish, last] = await frameSample()
    const fps = Math.round(((last - first) * 1000) / (finish - begin))
    const phase = { name, fps, gpuPercent: mean(usage) }
    console.log('Phase', JSON.stringify(phase))
    report.phases.push(phase)
    if (name !== 'pause') assert.ok(fps > 0, 'no WebGL draws: ' + name)
    assert.ok(fps <= { open: Infinity, cap: 26, pause: 17, resume: 32 }[name], 'excess drawing: ' + name)
  }

  // Exercise all ordered pairs, then repeat the two entry paths which
  // stalled in the original 12-effect test. Finish at the same DOM renderer.
  const flower = 'mod:huajian:stage'
  const modes = trio ? [
    'diorama', flower, 'partita', flower, 'diorama', 'partita',
    'machi', 'diorama', 'metaphor', flower, 'partita'
  ] : [
    'machi',
    'diorama',
    road,
    'mod:lizi-582-tunnel:stage',
    'mod:visualizer-prompt:prompt',
    'mod:visualizer-kinetic:kinetic',
    'tune',
    'sonnet',
    'nebbia',
    'metaphor',
    'mod:huajian:stage',
    'partita'
  ]
  await ready('partita')
  const start = performance.now()
  const end = start + minutes * 60000
  report.modes = modes
  report.trio = trio
  report.forceGC = process.argv.includes('--gc')
  sampling = true
  void sampleLoad()
  const startTime = (await state()).time
  let previous = startTime
  // Count long frames independently of the app's own statistics. The native
  // audio position must continue advancing even during a slow first mount.
  const observeStage = () => host.evaluate((measure) => {
    window.frameGaps = []
    window.glFrames = 0
    let drawn = false
    if (measure) {
      // A late draw from an outgoing canvas may count towards glFrames.
      // Separately time a connected Three canvas owned by the requested
      // style. Do not wait for it or change the sampling window.
      const born = new WeakMap()
      window.beginVisit = (mode) => {
        window.visit = { mode, start: performance.now(), contexts: 0, probes: 0 }
      }
      const gl = WebGL2RenderingContext.prototype
      for (const method of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) {
        const draw = gl[method]
        gl[method] = function (...args) {
          drawn = true
          const value = draw.apply(this, args)
          const v = window.visit
          if (v && v.first == null && this.canvas.dataset?.foliaScene === v.mode && this.canvas.isConnected) {
            const created = born.get(this)
            if (created && created.at >= v.start && !this.isContextLost()) {
              v.open = Math.round(created.at - v.start)
              v.create = created.ms
              v.first = Math.round(performance.now() - v.start)
            }
          }
          return value
        }
      }
      // Record only weak refs. A strong handle here would itself retain
      // the outgoing renderer for the entire run.
      const original = HTMLCanvasElement.prototype.getContext
      const seen = new WeakSet()
      let contexts = []
      HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
        const webgl = kind.startsWith('webgl')
        const at = webgl ? performance.now() : 0
        const gl = original.call(this, kind, ...args)
        if (webgl && gl && !seen.has(gl)) {
          born.set(gl, { at, ms: Math.round(performance.now() - at) })
          if (window.visit) {
            window.visit.contexts++
            if (this.width === 1 && this.height === 1) window.visit.probes++
          }
          seen.add(gl)
          contexts.push(new WeakRef(gl))
        }
        return gl
      }
      window.liveContexts = () => {
        contexts = contexts.filter((ref) => {
          const gl = ref.deref()
          return gl && !gl.isContextLost()
        })
        return contexts.length
      }
    }
    let last = 0
    function frame(t) {
      if (drawn) window.glFrames++
      drawn = false
      if (last) window.frameGaps.push(t - last)
      last = t
      requestAnimationFrame(frame)
    }
    requestAnimationFrame(frame)
  }, trio)
  await observeStage()
  let round = 0
  const countKeys = async () => {
    const { result } = await dev.send('Runtime.evaluate', {
      contextId: stageContext,
      expression: 'document'
    })
    try {
      const { listeners } = await dev.send('DOMDebugger.getEventListeners', { objectId: result.objectId })
      return listeners.filter((e) => e.type === 'keydown' || e.type === 'keyup').length
    } finally {
      await dev.send('Runtime.releaseObject', { objectId: result.objectId })
    }
  }
  do {
    const from = gpuReadings.length
    const switches = []
    const intervals = []
    const gaps = []
    for (const mode of modes) {
      if (trio) await host.evaluate((mode) => window.beginVisit(mode), mode)
      const started = performance.now()
      let ms
      try {
        ms = await ready(mode)
      } catch (error) {
        if (!host.isDetached() || page.isClosed()) throw error
        // Only follow the player's own recovery. Do not reload the page,
        // restart playback, retry settings or reset the elapsed clock.
        report.recoveries.push({ round: round + 1, mode, at: Math.round(previous) })
        console.log('::warning title=Stage recreated::' + JSON.stringify(report.recoveries.at(-1)))
        save()
        await dev.detach().catch(() => {})
        await attach(mode)
        await page.locator('main > iframe.folia[data-stage-state=ready]').waitFor()
        await observeStage()
        ms = Math.round(performance.now() - started)
      }
      switches.push(ms)
      // Hold some effects for sustained playback, interleaved with bursts.
      const hold = mode === 'machi' ? 1800 : mode === road && round % 3 === 0 ? 5500 : 470
      await page.waitForTimeout(trio ? (round % 6 === 0 && switches.length === 1 ? 3800 : 850) : hold)
      if (mode === 'machi')
        await host.evaluate(() =>
          document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Control', ctrlKey: true }))
        )
      if (mode === 'diorama')
        await host.evaluate(() => document.dispatchEvent(new KeyboardEvent('keyup', { key: 'Control' })))
      if (trio) {
        const interval = await host.evaluate(() => {
          const frames = window.glFrames
          window.glFrames = 0
          const { first, open, create, contexts, probes } = window.visit ?? {}
          window.visit = null
          return { frames, gaps: window.frameGaps.splice(0), first, open, create, contexts, probes }
        })
        gaps.push(...interval.gaps)
        intervals.push({
          frames: interval.frames,
          first: interval.first, open: interval.open, create: interval.create,
          contexts: interval.contexts, probes: interval.probes,
          gap: Math.round(Math.max(0, ...interval.gaps)),
          over100: interval.gaps.filter((time) => time > 100).length
        })
      }
      const current = await state()
      assert.equal(current.session, session, 'unexpected session switch')
      assert.ok(current.playing && current.time >= previous, 'playback interrupted')
      previous = current.time
    }
    await page.waitForTimeout(500)
    gaps.push(...await host.evaluate(() => window.frameGaps.splice(0)))
    const keys = await countKeys()
    const memory = await app.evaluate(({ app }) =>
      app.getAppMetrics().map((row) => [row.type, row.memory.workingSetSize])
    )
    const rss = (type) =>
      Math.round(memory.reduce((n, [kind, kb]) => n + (kind === type ? kb : 0), 0) / 1024)
    // GC only at equal, quiescent checkpoints. Do not count the forced
    // collection itself as a playback hitch.
    // In the long run use natural collection between sparse, comparable
    // checkpoints. Keep pre-collection readings to distinguish both.
    const collect = report.forceGC || (trio && (round === 2 || (round + 1) % 20 === 0 || performance.now() >= end))
    const pre = collect ? (await dev.send('Runtime.getHeapUsage')).usedSize : undefined
    if (collect) await dev.send('HeapProfiler.collectGarbage')
    const heap = await dev.send('Runtime.getHeapUsage')
    const { documents, nodes, jsEventListeners } = await dev.send('Memory.getDOMCounters')
    const point = {
      round: ++round,
      time: Math.round(previous),
      keys,
      documents,
      nodes,
      jsEventListeners,
      heapMB: Math.round(heap.usedSize / 1048576),
      beforeGC: collect ? Math.round(pre / 1048576) : undefined,
      liveGL: trio ? await host.evaluate(() => window.liveContexts()) : undefined,
      intervals: trio ? intervals : undefined,
      rendererMB: rss('Tab'),
      gpuProcessMB: rss('GPU'),
      gpuPercent: mean(gpuReadings.slice(from)),
      p95: percentile(switches, 0.95),
      max: Math.max(...switches),
      longFrames: gaps.filter((x) => x > 100).length,
      gapMax: Math.round(Math.max(...gaps)),
      switches
    }
    report.checkpoints.push(point)
    console.log('Round', JSON.stringify(point))
    if (trio && (round % 100 === 0 || round === 3)) {
      console.log('Checkpoint', round, point.time, point.heapMB, point.liveGL, point.gpuProcessMB)
    }
    save()
    await host.evaluate(() => window.frameGaps.splice(0))
  } while (performance.now() < end)
  const seconds = Math.round((performance.now() - start) / 1000)
  const samples = report.checkpoints
  const last = samples.at(-1)
  const warm = samples[Math.min(2, samples.length - 1)]
  const crashes = await app.evaluate(() => globalThis.gpuFailures)
  const elapsed = Math.round(previous - startTime)
  if (trio) {
    const reclaimed = samples.filter((s) => s.beforeGC != null)
    const ranges = (field) => {
      const values = samples.map((s) => s[field])
      return [Math.min(...values), Math.max(...values), values.at(-1)]
    }
    const memory = {
      gc: reclaimed.map((s) => [s.round, s.beforeGC, s.heapMB]),
      liveGL: ranges('liveGL'), documents: ranges('documents'), nodes: ranges('nodes'),
      listeners: ranges('jsEventListeners'), renderer: ranges('rendererMB'), gpu: ranges('gpuProcessMB')
    }
    report.memory = memory
    // Keep progress in the log. A busy run can exhaust Actions' notice
    // quota before these end-of-run measurements are displayed.
    console.log('::notice title=Memory::' + JSON.stringify(memory))
    // Keep the original ordering so a slow predecessor can be distinguished
    // from a slow destination without relying on individual job logs.
    const directions = modes.map((_, index) => {
      const waits = samples.map((s) => s.switches[index])
      const gaps = samples.map((s) => s.intervals[index].gap)
      return [index + 1, ...[waits, gaps].flatMap((values) => [
        percentile(values, 0.95), Math.max(...values), values.filter((v) => v > 1000).length
      ]), samples.filter((s) => s.intervals[index].frames > 0).length]
    })
    report.directions = directions
    // Keep the original draw criterion. Identify the exact rounds so a
    // cold miss cannot disappear in the hour-long aggregate.
    const missing = {}
    for (const mode of [flower, 'diorama', 'machi']) {
      const visits = samples.flatMap((s) => modes.flatMap((name, i) =>
        name === mode && !s.intervals[i].frames ? [[s.round, i + 1, s.switches[i], s.intervals[i].gap]] : []
      ))
      missing[mode] = visits
    }
    report.missing = missing
    console.log('::notice title=Missing::' + JSON.stringify(Object.fromEntries(
      Object.entries(missing).map(([mode, rows]) => [mode, { count: rows.length, first: rows.slice(0, 10) }])
    )))
    console.log('::notice title=Directions::' + JSON.stringify(directions))
    const arrivals = {}
    for (const [index, mode] of modes.entries()) {
      if (mode !== 'machi' && mode !== 'diorama') continue
      const visits = samples.map((s) => s.intervals[index])
      const times = (name) => {
        const v = visits.map((entry) => entry[name]).filter(Number.isFinite)
        return v.length ? [percentile(v, 0.95), Math.max(...v)] : []
      }
      arrivals[index + 1] = {
        open: times('open'), create: times('create'), first: times('first'),
        draws: visits.filter((v) => v.first != null).length,
        missed: visits.flatMap((v, i) => v.first == null ? [samples[i].round] : []).slice(0, 10)
      }
    }
    const growth = samples.filter((s) => s.beforeGC != null).map((s) => [s.round, s.gpuProcessMB])
    const count = (key) => samples.flatMap((s) => s.intervals).reduce((n, v) => n + (v[key] ?? 0), 0)
    report.graphics = { arrivals, growth, contexts: count('contexts'), probes: count('probes') }
    console.log('::notice title=Graphics::' + JSON.stringify(report.graphics))
    report.timing = {}
    for (const mode of [flower, 'diorama', 'partita']) {
      const all = samples.flatMap((s) => modes.flatMap((name, i) => name === mode
        ? [{ ms: s.switches[i], ...s.intervals[i] }] : []))
      const times = all.map((item) => item.ms)
      const info = {
        count: all.length, p95: percentile(times, 0.95), max: Math.max(...times),
        over1000: times.filter((ms) => ms > 1000).length,
        longestGap: Math.max(...all.map((item) => item.gap)),
        over100: all.reduce((n, item) => n + item.over100, 0),
        withDraws: all.filter((item) => item.frames > 0).length
      }
      report.timing[mode] = info
      console.log('::notice title=Timing::' + mode + ' ' + JSON.stringify(info))
    }
  }
  const summary = {
    seconds,
    elapsed,
    switches: round * modes.length,
    crashes,
    issues: report.issues.length,
    recoveries: report.recoveries.length,
    keys: [samples[0].keys, last.keys],
    heapMB: [warm.heapMB, last.heapMB],
    gpuProcessMB: [warm.gpuProcessMB, last.gpuProcessMB],
    gpuMean: mean(gpuReadings),
    gpuPeak: gpuReadings.length ? Math.max(...gpuReadings) : null,
    framesOver100ms: samples.reduce((n, row) => n + row.longFrames, 0),
    p95: percentile(
      samples.slice(1).flatMap((s) => s.switches),
      0.95
    ),
    phases: report.phases
  }
  report.summary = summary
  console.log('::notice title=Endurance::' + JSON.stringify(summary))
  if (trio) {
    assert.ok(elapsed >= (minutes - 0.1) * 60, 'media clock short of requested duration')
    assert.equal(last.liveGL, 0, 'WebGL contexts still alive at the last Partita checkpoint')
    assert.ok(last.heapMB <= warm.heapMB + 32, 'check post-GC heap growth')
  }
  assert.equal(report.recoveries.length, 0, 'visualizer restarted during switching')
  assert.equal(crashes, 0)
  assert.deepEqual(report.issues, [])
  assert.ok(elapsed >= seconds * 0.95, 'media clock lagged')
  assert.ok(last.keys <= samples[0].keys, 'retained keyboard listeners')
  assert.ok(last.documents <= warm.documents + 2, 'retained stage documents')
  if (trio && !releaseProfile) {
    // The timed endpoint and all its assertions above stand on their own.
    // Is memory still resident when the last scene has been idle for 15s?
    sampling = false
    clearTimeout(poll)
    await page.waitForTimeout(15000)
    const current = await state()
    assert.equal(current.session, session)
    assert.ok(current.playing && current.time > previous, 'playback stopped during idle sample')
    const gpu = await app.evaluate(({ app }) => app.getAppMetrics()
      .filter((row) => row.type === 'GPU')
      .reduce((total, row) => total + row.memory.workingSetSize, 0))
    const live = await host.evaluate(() => window.liveContexts())
    report.settled = { gpu: Math.round(gpu / 1024), live }
    console.log('::notice title=Settled::' + JSON.stringify(report.settled))
    assert.equal(live, 0)
    assert.equal(await app.evaluate(() => globalThis.gpuFailures), 0)
    assert.deepEqual(report.issues, [])
  }
  if (releaseProfile) {
    // Keep these measurements outside the timed run. Sample only on
    // Partita after the last mounted scene had time to drop its probe.
    const checkpoint = async () => {
      await dev.send('HeapProfiler.collectGarbage')
      const heap = await dev.send('Runtime.getHeapUsage')
      const gpu = await app.evaluate(({ app }) => app.getAppMetrics()
        .filter((row) => row.type === 'GPU')
        .reduce((total, row) => total + row.memory.workingSetSize, 0))
      const { live, frames } = await host.evaluate(() => {
        const frames = window.glFrames
        window.frameGaps.length = 0
        window.glFrames = 0
        return { live: window.liveContexts(), frames }
      })
      const current = await state()
      assert.equal(current.session, session)
      assert.ok(current.playing && current.time > previous, 'playback interrupted during release profile')
      previous = current.time
      return { gpu: Math.round(gpu / 1024), heap: Math.round(heap.usedSize / 1048576), live, frames }
    }
    // Dedicated test-branch diagnostics. Discard trace events in memory;
    // retain only aggregate allocator totals for the Electron GPU helper.
    const budget = []
    const inspect = async (mode) => {
      const id = await app.evaluate(({ app }) => app.getAppMetrics().find(p => p.type === 'GPU')?.pid)
      const cdp = await page.context().newCDPSession(page)
      const usage = {}
      let started = false
      try {
        cdp.on('Tracing.dataCollected', ({ value }) => {
          for (const entry of value) {
            if (entry.pid !== id || !entry.args?.dumps?.allocators) continue
            for (const [key, node] of Object.entries(entry.args.dumps.allocators)) {
              if (!/^(?:gpu|malloc|partition_alloc|skia|v8|shared_memory|discardable|blink_gc)(?:\/|$)/.test(key)) continue
              const group = key.split('/')[0]
              const size = parseInt(node.attrs?.size?.value, 16) || 0
              if (size) usage[group] = (usage[group] || 0) + size
            }
          }
        })
        await cdp.send('Tracing.start', { categories: '-*,disabled-by-default-memory-infra', transferMode: 'ReportEvents' })
        started = true
        await cdp.send('Tracing.requestMemoryDump', { levelOfDetail: 'detailed' })
        const done = new Promise(resolve => cdp.once('Tracing.tracingComplete', resolve))
        await cdp.send('Tracing.end')
        started = false
        await Promise.race([done, page.waitForTimeout(2000)])
      } catch { usage.unsupported = -1048576 }
      finally {
        if (started) await cdp.send('Tracing.end').catch(() => {})
        await cdp.detach()
      }
      const details = await host.evaluate(() => window.inspectGL())
      budget.push([mode, Object.fromEntries(Object.entries(usage).map(([k,v])=>[k,Math.round(v / 104857.6)/10])), ...details])
    }
    await host.evaluate(() => {
      const shaders = new Set()
      const gl = WebGL2RenderingContext.prototype
      const raw = gl.shaderSource
      let total = 0
      gl.shaderSource = function (shader, text) {
        shaders.add(text)
        total++
        return raw.call(this, shader, text)
      }
      const stalls = []
      for (const name of ['getExtension','getParameter','getProgramParameter','getProgramInfoLog','texImage2D','texSubImage2D','drawArrays','drawElements','flush','clientWaitSync']) {
        const method = gl[name]
        gl[name] = function (...args) {
          const start = performance.now()
          const value = method.apply(this, args)
          const time = Math.round(performance.now() - start)
          if (time >= 25) stalls.push([time, name, ['getExtension','getParameter'].includes(name) ? args[0] : null])
          return value
        }
      }
      window.inspectGL = () => {
        const data = [total, shaders.size, stalls.splice(0).sort((a,b)=>b[0]-a[0]).slice(0,3)]
        total = 0
        return data
      }
    })
    const group = [flower, 'diorama', 'machi', 'metaphor']
    const points = []
    report.releaseProfile = points
    for (const mode of ['idle', ...group, ...group.toReversed(), 'idle']) {
      if (mode === 'idle') {
        await page.waitForTimeout(15000)
      } else {
        for (let visit = 0; visit < 12; visit++) {
          await ready(mode)
          await page.waitForTimeout(850)
          await ready('partita')
          await page.waitForTimeout(650)
        }
      }
      const point = await checkpoint()
      points.push({ mode, ...point })
      await inspect(mode)
      if (mode !== 'idle') assert.ok(point.frames > 0, mode + ' did not draw during release profile')
      save()
    }
    console.log('::notice title=Budget::' + JSON.stringify(budget))
    console.log('::notice title=Release profile::' + JSON.stringify(points))
    assert.equal(points.at(-1).live, 0, 'WebGL contexts still live after idle')
    // Separately hold the scene to verify drawing beyond the startup period.
    await ready('machi')
    const sample = () => host.evaluate(() => {
      const canvas = Array.from(document.querySelectorAll('canvas')).sort((a, b) => b.width - a.width)[0]
      return [window.glFrames, canvas?.width, canvas?.height]
    })
    await host.waitForFunction(() => window.glFrames > 0)
    const early = await sample()
    await page.waitForTimeout(5000)
    const sustained = await sample()
    report.machi = { early, sustained }
    console.log('::notice title=Machi::' + JSON.stringify(report.machi))
    assert.ok(sustained[0] > early[0], 'Machi stopped rendering after startup')
    assert.ok(early[1] && sustained[1] >= early[1], 'Machi lost resolution after startup')
    await ready('partita')
    await page.waitForTimeout(1500)
    assert.equal((await checkpoint()).live, 0, 'Machi did not retire after sustained playback')
    assert.equal(await app.evaluate(() => globalThis.gpuFailures), 0)
    assert.deepEqual(report.issues, [])
  }
  // Preserve diagnostic samples even when a transition missed its draw window.
  if (trio) {
    for (const name of [flower, 'diorama']) {
      const timing = report.timing[name]
      assert.ok(timing.withDraws >= timing.count * 0.95, name + ' missing GL frames')
    }
    for (const [index, entry] of Object.entries(report.graphics.arrivals)) {
      if (modes[Number(index) - 1] === 'diorama')
        assert.ok(entry.draws >= round * 0.95, 'missing Diorama draws at step ' + index)
    }
  }
} catch (error) {
  const line = error.stack?.match(/folia-endurance\.mjs:(\d+)/)?.[1]
  console.log('::error title=Endurance::' + error.name + ' at line ' + line + ' ' + error.message.split('\n')[0].slice(0, 150))
  throw error
} finally {
  sampling = false
  clearTimeout(poll)
  save()
  await app.close()
}
