// 在 WebGL2 机器执行 npm run build 后运行 node tests/e2e/folia-startup.mjs。监测实际 PIXI 程序，
// 含暂停首绘和驱动繁忙时退出。回读只验正确性，不作计时。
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
    if (/shader error|could not initialize shader|too many active webgl|花笺启动失败|stage renderer failed|stage recreated/i.test(m.text()))
      issues.push(m.text())
  })
  await page.locator('main > header').waitFor()
  // 设置保存和舞台接收是两个异步步骤。按消息到达时刻划分粒子帧，仍然核对应用新配置的第一帧。
  await page.addInitScript(() => {
    window.addEventListener('message', event => {
      if (event.source !== parent || event.data !== 'lightmusic-stage') return
      event.ports[0].addEventListener('message', ({ data }) => {
        if (data.config?.mode === 'mod:huajian:stage') window.particleParams = data.config.profile?.params
        if (Number.isFinite(data.mediaTime)) {
          window.stageClock = { time: data.mediaTime, session: data.session, paused: data.paused, buffering: data.buffering }
          if (window.seekSamples) window.seekSamples.push(window.stageClock)
        }
      }, true)
    }, true)
  })
  const send = command => page.evaluate(cmd => window.light.send(cmd), command)
  await send({ type: 'play', ids: [id] })
  await page.getByRole('button', { name: '打开播放页' }).click()
  const host = await (await page.locator('main > iframe.folia').elementHandle()).contentFrame()
  await host.locator('#stage[data-mode=partita]').waitFor()
  // 直接等舞台收到的播放状态，避免把尚未解析的异步查询当成已满足的条件。
  const waitPaused = paused => host.waitForFunction(value => window.stageClock?.paused === value, paused)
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
    // 绘制任务结束时立即检查合成目标，赶在 Chromium 丢弃未保留的绘制缓冲区之前。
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
      await waitPaused(true)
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
  // 保持一个尘埃发射器活动，让无天气效果的歌曲也有可测粒子数。检查 PIXI 实际提交，首个静止帧也应有效，
  // 无需额外推进。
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
        window.particleFrames.push({ amount, count, ...window.particleParams })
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
    const first = await host.waitForFunction(({ before, particles, quality }) =>
      window.particleFrames.find((f, i) => i >= before && f.particles === particles && f.quality === quality),
    { before, particles, quality })
    const frame = await first.jsonValue()
    console.log('paused particles', quality, frame)
    assert.equal(frame.amount, expected)
    assert.equal(frame.count > 0, particles > 0)
  }
  await select('partita')
  await host.evaluate(() => {
    delete window.__huajian
    delete window.__HUAJIAN_DEBUG__
  })
  // Three 舞台既要显示暂停场景，也要释放未完成的预热。保持 KHR 状态不变直到宿主移除图层。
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

  // 旧检查器不能让画布常驻或删除下一场景的检查器。测试保留上下文，避免回收掩盖泄漏。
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

  // 使用实际播放时钟跨过换行点。跟踪每块画布，避免把天空与光层的两次合成误报为重绘。
  await host.evaluate(() => {
    const stats = window.moonDraws = { frames: 0, duplicate: 0, watching: true }
    const seen = new WeakMap()
    const context = CanvasRenderingContext2D.prototype
    const draw = context.drawImage
    context.drawImage = function (source, ...args) {
      const canvas = this.canvas
      if (source instanceof HTMLCanvasElement && source.width === canvas.width &&
          source.height === canvas.height && canvas.closest('.is-moonfall')) {
        const time = document.timeline.currentTime
        const prev = seen.get(source)
        if (stats.watching && prev && time !== null && time === prev.time &&
            prev.width === canvas.width && prev.height === canvas.height) stats.duplicate++
        seen.set(source, { time, width: canvas.width, height: canvas.height })
        stats.frames++
      }
      return Reflect.apply(draw, this, [source, ...args])
    }
  })
  await send({ type: 'toggle' })
  await waitPaused(false)
  await select('mod:moonfall:moonfall')
  await host.locator('.is-moonfall.is-painted').waitFor()
  const begin = await page.evaluate(async () => (await window.light.initial()).time)
  const deadline = Date.now() + 15000
  while ((await page.evaluate(async () => (await window.light.initial()).time)) < begin + 4.3) {
    assert.ok(Date.now() < deadline, '换行测试未能推进播放时钟')
    await page.waitForTimeout(180)
  }
  const draws = await host.evaluate(() => {
    window.moonDraws.watching = false
    return window.moonDraws
  })
  assert.ok(draws.frames > 12)
  assert.equal(draws.duplicate, 0, '同一帧重复合成月落星阶')

  // 保持连续播放，先向后定位再倒拖。主进程会先写入目标值，必须等新位置的音频和歌词时钟都推进。
  await select('nebbia')
  for (const target of [44, 4]) {
    await host.evaluate(() => { window.seekSamples = [] })
    await send({ type: 'seek', session, time: target })
    await host.waitForFunction(({ target, session }) => {
      const c = window.stageClock
      return c.session === session && !c.paused && !c.buffering && c.time > target + 0.5 && c.time < target + 12
    }, { target, session }, { timeout: 12000 })
    const samples = await host.evaluate(() => {
      const rows = window.seekSamples
      delete window.seekSamples
      return rows
    })
    const first = samples.findIndex(c => !c.buffering && Math.abs(c.time - target) < 1)
    assert.ok(first >= 0, '未收到新位置的播放时钟')
    assert.ok(samples.slice(first).every(c => c.session === session && c.time >= target - 1 && c.time < target + 12),
      '雾笺倒拖后收到定位前的时钟')
    const current = await page.evaluate(async () => (await window.light.initial()).time)
    assert.ok(current >= target && current < target + 12)
    console.log('雾笺定位', target, '已确认时钟', current, '有效样本', samples.length - first)
  }
  await select('mod:moonfall:moonfall')
  await host.locator('.is-moonfall.is-painted').waitFor()
  await send({ type: 'toggle' })
  await waitPaused(true)
  const before = await host.evaluate(() => window.moonDraws.frames)
  await send({ type: 'seek', time: 28, session })
  await host.waitForFunction(n => window.moonDraws.frames > n, before)
  await select('partita')
  await host.locator('.is-moonfall').waitFor({ state: 'detached' })
  console.log('月落星阶合成次数', draws.frames, '同帧重复', draws.duplicate)

  // 新纸面加入布局的那一轮就应有底色。等到舞台 ready 再取样会错过中间的空帧。
  await select('nebbia')
  await host.locator('[data-visualizer-style="nebbia"] canvas').first().waitFor({ state: 'attached' })
  await page.locator('main > iframe.folia[data-stage-state=ready]').waitFor()
  await host.evaluate(() => {
    const stage = document.getElementById('stage')
    const outgoing = stage.querySelector('[data-visualizer-style="nebbia"]')
    const canvas = outgoing.querySelector('canvas')
    window.paperTransition = { replaced: false, ended: false }
    const exit = new MutationObserver(() => {
      if (!outgoing.isConnected) {
        window.paperTransition.ended = true
        exit.disconnect()
      } else if (!outgoing.contains(canvas)) {
        window.paperTransition.replaced = true
      }
    })
    exit.observe(stage, { childList: true, subtree: true })
    const observer = new MutationObserver(() => {
      const paper = stage.querySelector('[data-visualizer-style="miro"] canvas.pointer-events-none')
      if (!paper || !paper.clientWidth) return
      observer.disconnect()
      const cx = Math.floor(paper.width / 2)
      const cy = Math.floor(paper.height / 2)
      window.firstPaperAlpha = paper.getContext('2d').getImageData(cx, cy, 1, 1).data[3]
    })
    observer.observe(stage, { childList: true, subtree: true })
  })
  await select('miro')
  await host.waitForFunction(() => window.firstPaperAlpha !== undefined && window.paperTransition.ended)
  assert.equal(await host.evaluate(() => window.paperTransition.replaced), false, '雾笺退场时画布被替换')
  assert.ok(await host.evaluate(() => window.firstPaperAlpha > 0), '首帧缺少米偌纸面')
  await select('partita')
  console.log('Passed interrupted startup, resource teardown and seeking in both directions')
  assert.deepEqual(issues, [])
} finally {
  await app.close()
}
