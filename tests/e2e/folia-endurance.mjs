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
const duration = Math.ceil(minutes * 60) + 150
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
  })
  const send = (command) => page.evaluate((value) => window.light.send(value), command)
  const state = () =>
    page.evaluate(async () => {
      const { session, time, playing } = await window.light.initial()
      return { session, time, playing }
    })
  await send({ type: 'play', ids: [id] })
  await page.getByRole('button', { name: '打开播放页' }).click()
  const root = await page.locator('main > iframe.folia').elementHandle()
  const host = await root.contentFrame()
  const session = (await state()).session
  await host.locator('#stage[data-mode=partita]').waitFor()
  // Some macOS builds place the stage in the player's renderer. Select
  // the actual stage document even when both frames share a CDP target.
  let dev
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
  let stageContext
  for (const contextId of contexts) {
    const { result } = await dev.send('Runtime.evaluate', {
      contextId,
      expression: 'document.getElementById("stage") && location.href'
    })
    if (result.value === host.url()) stageContext = contextId
  }
  assert.ok(stageContext, 'unable to identify the active Folia document')
  console.log('::notice title=Stage target::' + report.target)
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
  console.log('::notice title=Playback::embedded canvas mounted')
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
    console.log('::notice title=Phase::' + JSON.stringify(phase))
    report.phases.push(phase)
    if (name !== 'pause') assert.ok(fps > 0, 'no WebGL draws: ' + name)
    assert.ok(fps <= { open: Infinity, cap: 26, pause: 17, resume: 32 }[name], 'excess drawing: ' + name)
  }

  const modes = [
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
  report.forceGC = process.argv.includes('--gc')
  sampling = true
  void sampleLoad()
  const startTime = (await state()).time
  let previous = startTime
  // Count long frames independently of the app's own statistics. The native
  // audio position must continue advancing even during a slow first mount.
  await host.evaluate(() => {
    window.frameGaps = []
    let last = 0
    function frame(t) {
      if (last) window.frameGaps.push(t - last)
      last = t
      requestAnimationFrame(frame)
    }
    requestAnimationFrame(frame)
  })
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
    for (const mode of modes) {
      const ms = await ready(mode)
      switches.push(ms)
      // Hold some effects for sustained playback, interleaved with bursts.
      await page.waitForTimeout(mode === 'machi' ? 1800 : mode === road && round % 3 === 0 ? 5500 : 470)
      if (mode === 'machi')
        await host.evaluate(() =>
          document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Control', ctrlKey: true }))
        )
      if (mode === 'diorama')
        await host.evaluate(() => document.dispatchEvent(new KeyboardEvent('keyup', { key: 'Control' })))
      const current = await state()
      assert.equal(current.session, session, 'unexpected session switch')
      assert.ok(current.playing && current.time >= previous, 'playback interrupted')
      previous = current.time
    }
    await page.waitForTimeout(500)
    const gaps = await host.evaluate(() => window.frameGaps.splice(0))
    const keys = await countKeys()
    const memory = await app.evaluate(({ app }) =>
      app.getAppMetrics().map((row) => [row.type, row.memory.workingSetSize])
    )
    const rss = (type) =>
      Math.round(memory.reduce((n, [kind, kb]) => n + (kind === type ? kb : 0), 0) / 1024)
    // GC only at equal, quiescent checkpoints. Do not count the forced
    // collection itself as a playback hitch.
    if (report.forceGC) await dev.send('HeapProfiler.collectGarbage')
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
    if (round === 1) console.log('::notice title=First cycle::' + JSON.stringify(point))
    console.log('Round', JSON.stringify(point))
    save()
    await host.evaluate(() => window.frameGaps.splice(0))
  } while (performance.now() < end)
  const seconds = Math.round((performance.now() - start) / 1000)
  const samples = report.checkpoints
  const last = samples.at(-1)
  const warm = samples[Math.min(2, samples.length - 1)]
  const crashes = await app.evaluate(() => globalThis.gpuFailures)
  const elapsed = Math.round(previous - startTime)
  const summary = {
    seconds,
    elapsed,
    switches: round * modes.length,
    crashes,
    issues: report.issues.length,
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
  assert.equal(crashes, 0)
  assert.deepEqual(report.issues, [])
  assert.ok(elapsed >= seconds * 0.95, 'media clock lagged')
  assert.ok(last.keys <= samples[0].keys, 'retained keyboard listeners')
  assert.ok(last.documents <= warm.documents + 2, 'retained stage documents')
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
