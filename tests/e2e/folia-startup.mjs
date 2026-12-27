// Run with node tests/e2e/folia-startup.mjs after npm run build on a WebGL2 machine.
// Instrument the actual PIXI programs, including paused first paint and leaving
// while the driver is still busy. The readback is for correctness, not timing.
import assert from 'node:assert/strict'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import { guideWave } from '../helpers/guide-wave.mjs'

using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-huajian-'))
const id = 'e'.repeat(64)
const path = join(profile.path, id + '.wav')
writeFileSync(path, guideWave(60))
writeFileSync(join(profile.path, id + '.lrc'), Array.from({ length: 15 }, (_, i) =>
  '[00:' + String(i * 4).padStart(2, '0') + '.00]Test ' + i + ' · 轻音'
).join('\n'))
writeFileSync(join(profile.path, 'library.json'), JSON.stringify({
  version: 1, data: { [id]: { id, path, title: 'Test', artist: 'QA', format: 'WAV', duration: 60, qualityChecked: true } },
  lists: [{ id: 'local', kind: 'local', title: 'QA', ids: [id] }],
  current: id, queue: [{ id, key: id }],
  prefs: { autoCheckUpdates: false, onlineLyrics: false, hotSearch: false, output: 'browser',
    style: 'partita', autoResume: false, followOS: false, followSystemMotion: false }
}))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
const mode = 'mod:huajian:stage'
try {
  const page = await app.firstWindow()
  const issues = []
  page.on('pageerror', e => issues.push(e.message))
  page.on('console', m => {
    if (/shader error|could not initialize shader|too many active webgl|花笺启动失败|stage renderer failed/i.test(m.text()))
      issues.push(m.text())
  })
  await page.locator('main > header').waitFor()
  const send = command => page.evaluate(cmd => window.light.send(cmd), command)
  await send({ type: 'play', ids: [id] })
  await page.getByRole('button', { name: '打开播放页' }).click()
  const host = await (await page.locator('main > iframe.folia').elementHandle()).contentFrame()
  await host.locator('#stage[data-mode=partita]').waitFor()
  await host.evaluate(() => {
    document.addEventListener('lm-first-draw', event => {
      if (event.target.closest('[data-visualizer-style="mod:huajian:stage"]')) window.probe.announced++
    })
    const proto = WebGL2RenderingContext.prototype
    const links = new WeakSet()
    const canvases = new WeakSet()
    const versioned = new WeakSet()
    const shader300 = new WeakSet()
    const patch = (key, wrap) => {
      const original = proto[key]
      proto[key] = function (...args) {
        return wrap(this, args, () => Reflect.apply(original, this, args))
      }
    }
    patch('getExtension', (_, [name], call) => {
      if (name !== 'KHR_parallel_shader_compile') return call()
      const ext = window.probe.fallback ? null : call()
      if (ext) window.probe.parallel = true
      return ext
    })
    patch('shaderSource', (gl, [shader, text], call) => {
      if (text.includes('SHADER_NAME')) canvases.add(gl.canvas)
      if (/#\s*version\b/.test(text)) shader300.add(shader)
      return call()
    })
    patch('attachShader', (_, [program, shader], call) => {
      if (shader300.has(shader)) versioned.add(program)
      return call()
    })
    patch('linkProgram', (gl, [program], call) => {
      if (canvases.has(gl.canvas)) {
        if (links.has(program)) window.probe.duplicates++
        links.add(program)
        window.probe.links++
      }
      return call()
    })
    patch('getProgramParameter', (gl, [program, parameter], call) => {
      if (window.probe.blockSignal && parameter === 0x91b1 && gl.canvas.closest('[data-signal-state]')) {
        window.probe.signalPolls++
        return false
      }
      if (links.has(program) && parameter === gl.ACTIVE_UNIFORM_BLOCKS && !versioned.has(program))
        window.probe.blocks++
      return call()
    })
    patch('clientWaitSync', (gl, _, call) => {
      if (window.probe.hold && canvases.has(gl.canvas)) {
        window.probe.polls++
        return gl.TIMEOUT_EXPIRED
      }
      return call()
    })
    // Inspect the composited target at the end of the draw task, before
    // Chromium discards a non-preserved drawing buffer.
    for (const op of ['drawElements', 'drawArrays']) patch(op, (gl, _, call) => {
      const result = call()
      const test = window.probe
      if (!canvases.has(gl.canvas) || !gl.canvas.isConnected || test.waiting) return result
      test.waiting = true
      queueMicrotask(() => {
        test.waiting = false
        if (!gl.canvas.isConnected || gl.isContextLost()) return
        test.draws++
        if (test.painted || gl.getParameter(gl.FRAMEBUFFER_BINDING)) return
        const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight
        const pixels = new Uint8Array(w * h * 4)
        gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
        for (let i = 3; i < pixels.length; i += 32) {
          if (pixels[i] > 8) { test.painted = true; break }
        }
      })
      return result
    })
  })
  const select = async style => {
    await send({ type: 'settings', patch: { style } })
    await host.waitForFunction(id => document.getElementById('stage').dataset.mode === id, style)
  }
  for (const scenario of ['playing', 'interrupted', 'paused', 'no-extension']) {
    if (scenario === 'paused') {
      await send({ type: 'toggle' })
      await page.waitForFunction(async () => !(await window.light.initial()).playing)
    }
    await host.evaluate(scenario => {
      window.probe = { fallback: scenario === 'no-extension', hold: scenario === 'interrupted',
        links: 0, duplicates: 0, blocks: 0, announced: 0, draws: 0, polls: 0, painted: false }
    }, scenario)
    await select(mode)
    await host.waitForFunction(() => window.probe.painted || window.probe.polls > 0)
    const result = await host.evaluate(() => window.probe)
    assert.equal(result.duplicates, 0)
    assert.equal(result.blocks, 0)
    assert.ok(result.links > 0)
    if (scenario !== 'interrupted' || !result.parallel) {
      assert.ok(result.painted)
      await page.locator('main > iframe.folia[data-stage-state=ready]').waitFor()
      await host.locator('#stage[data-mode="mod:huajian:stage"]').waitFor()
      assert.equal(await host.evaluate(() => window.probe.announced), 1)
      assert.equal(await host.locator('[data-folia-initializing]').count(), 0)
    }
    if (scenario === 'playing') await host.waitForFunction(() => window.probe.draws >= 3)
    if (scenario === 'playing') await host.evaluate(() => { window.hasKHR = !!window.probe.parallel })
    await select('partita')
    await page.waitForTimeout(350)
    const settled = await host.evaluate(() => window.probe.polls)
    await page.waitForTimeout(100)
    assert.equal(await host.evaluate(() => window.probe.polls), settled)
    console.log(scenario, result)
  }
  // Keep one dust emitter active so even a song with no weather has a
  // measurable particle count. Observe PIXI's real submission, including
  // the first still frame. No additional ticks should be necessary.
  await host.evaluate(() => {
    window.probe.fallback = false
    window.particleFrames = []
    window.__HUAJIAN_DEBUG__ = true
    Object.defineProperty(window, '__huajian', { configurable: true, set({ particles }) {
      const budget = particles.setBudget, update = particles.update
      let amount
      particles.setBudget = value => {
        amount = value
        budget(value)
      }
      particles.update = (...args) => {
        particles.setAmbient({ dust: 1 })
        const count = update(...args)
        window.particleFrames.push({ amount, count })
        return count
      }
    } })
  })
  for (const [particles, quality, expected] of [[0, 'eco', 0], [1, 'high', 1.25], [0, 'auto', 0], [1, 'eco', 0.6]]) {
    const before = await host.evaluate(() => window.particleFrames.length)
    await send({ type: 'effectProfile', mode, payload: JSON.stringify({ params: { particles, quality } }) })
    const saved = await page.evaluate(async id => (await window.light.initial()).prefs.foliaProfiles[id]?.params, mode)
    assert.deepEqual(saved, { particles, quality })
    if (before === 0) await select(mode)
    await host.waitForFunction(index => window.particleFrames.length > index, before)
    const frame = await host.evaluate(index => window.particleFrames[index], before)
    console.log('paused particles', quality, frame)
    assert.equal(frame.amount, expected)
    assert.equal(frame.count > 0, particles > 0)
  }
  await select('partita')
  await host.evaluate(() => {
    delete window.__huajian
    delete window.__HUAJIAN_DEBUG__
  })
  // The Three stage must release an unfinished warm-up as well as show a
  // paused scene. Hold KHR's status until the host has removed the layer.
  await host.evaluate(() => {
    Object.assign(window.probe, { fallback: false, signalPolls: 0, blockSignal: true })
  })
  const television = 'mod:signal-channel:signal-channel'
  if (await host.evaluate(() => window.hasKHR)) {
    await select(television)
    await host.waitForFunction(() => window.probe.signalPolls > 0)
    await select('partita')
    await host.waitForFunction(() => !document.querySelector('[data-signal-state]'))
    const stopped = await host.evaluate(() => window.probe.signalPolls)
    await page.waitForTimeout(100)
    assert.equal(await host.evaluate(() => window.probe.signalPolls), stopped)
  }
  await host.evaluate(() => { window.probe.blockSignal = false })
  await select(television)
  await host.locator('[data-signal-state=ready]').waitFor()
  await page.locator('main > iframe.folia[data-stage-state=ready]').waitFor()
  assert.equal(await host.locator('[data-folia-initializing]').count(), 0)

  // An old inspector must neither keep the canvas alive nor delete the next
  // scene's inspector. Retain the context in the test so GC cannot mask a leak.
  for (let i = 0; i < 2; i++) {
    await select('mod:zichao:zichao')
    await host.waitForFunction(() => window.__zc && document.querySelector('.zc-post')?.width > 0)
    const canLose = await host.evaluate(() => {
      const gl = document.querySelector('.zc-post').getContext('webgl2')
      if (!gl || gl.isContextLost()) throw Error('Missing post-processing context')
      window.previousContext = gl
      return !!gl.getExtension('WEBGL_lose_context')
    })
    await select('partita')
    await host.waitForFunction(() => !window.__zc && !document.querySelector('.zc-post'))
    if (canLose) await host.waitForFunction(() => window.previousContext.isContextLost())
  }

  const session = await page.evaluate(async () => (await window.light.initial()).session)
  await select('mod:room:room')
  for (const index of [2, 12, 3]) {
    await send({ type: 'seek', time: index * 4 + 2, session })
    await host.waitForFunction(index => Array.from(document.querySelectorAll('.folr-line')).some(
      line => line.textContent.replace(/\s/g, '').includes('Test' + index + '·')
    ), index)
    assert.ok(await host.locator('.folr-line').count() < 15)
  }
  console.log('Passed interrupted startup, resource teardown and seeking in both directions')
  assert.deepEqual(issues, [])
} finally {
  await app.close()
}
