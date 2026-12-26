import assert from 'node:assert/strict'
import { join } from 'node:path'

export async function verify(app, w, state, patch, fallback) {
  const timeout = 12000
  w.setDefaultTimeout(timeout)
  const errors = []
  w.on('pageerror', e => errors.push(e.message.slice(0, 140)))
  const send = action => w.evaluate(action => window.light.send(action), action)
  const button = name => w.getByRole('button', { name, exact: true }).first()
  const ink = process.argv.includes('--ink')
  await patch({ style: 'nebbia', foliaAutoHide: false, output: 'browser', speed: 1, transition: 'normal' })
  const session = (await state()).session
  const inspector = w.frameLocator('.fx-parameters iframe')
  const inkStatus = inspector.locator('[data-ink]')
  const openInk = async id => {
    await w.locator('[data-edit="' + id + '"]').click()
    await w.locator('.fx-parameters iframe[data-ready]').waitFor()
    await inspector.locator('.lm-inspector').waitFor()
  }
  const checkInkLayout = async name => {
    const action = inspector.getByRole('button', { name, exact: true })
    await action.scrollIntoViewIfNeeded()
    assert.equal(await inkStatus.count(), 1)
    assert.ok(await action.evaluate(button => {
      const panel = button.closest('.lm-inspector')
      const row = button.closest('.st-row')
      const bounds = button.getBoundingClientRect()
      const range = document.createRange()
      range.selectNodeContents(button)
      return row.contains(panel.querySelector('[data-ink]')) && range.getClientRects().length === 1 &&
        bounds.left >= 0 && bounds.right <= panel.clientWidth + 1 && panel.scrollWidth <= panel.clientWidth + 1 &&
        button.scrollHeight <= button.clientHeight + 1 && row.scrollWidth <= row.clientWidth + 1
    }), 'The stroke model action must fit its settings row')
    return action
  }
  if (ink) {
    const dir = process.env.LIGHTMUSIC_TEST_INK_DIR
    assert.ok(dir)
    const pick = paths => app.evaluate(({ dialog }, paths) => {
      globalThis.inkPicks = 0
      dialog.showOpenDialog = async () => {
        globalThis.inkPicks++
        return { canceled: !paths, filePaths: paths ?? [] }
      }
    }, paths)
    await send({ type: 'toggle' })
    await button('设置').click()
    await w.locator('.pref-side [data-page="lyrics"]').click()
    await button('样式与参数').waitFor()
    assert.equal(await w.locator('[data-ink]').count(), 0)
    await button('样式与参数').click()
    await openInk('monet')
    assert.equal(await inkStatus.count(), 0)
    await button('返回歌词样式').click()
    const filter = w.getByPlaceholder('查找样式')
    await filter.fill('笔顺')
    assert.deepEqual(await w.locator('[data-edit]').evaluateAll(nodes => nodes.map(n => n.dataset.edit)), ['nebbia'])
    await filter.fill('')
    await openInk('nebbia')
    await inspector.locator('[data-ink="off"]').waitFor()
    const load = await checkInkLayout('载入笔顺模型')
    assert.ok(await inkStatus.evaluate(el => el.closest('section').querySelector('h3').innerText.includes('雾上写字')))
    await pick(null)
    await load.click()
    await inspector.locator('[data-ink="off"]').waitFor()
    assert.equal(await app.evaluate(() => globalThis.inkPicks), 1)
    await pick([join(dir, 'own2-folia.bin'), join(dir, 'own2-folia.bin')])
    await load.click()
    await inspector.locator('[data-ink="invalid"]').waitFor()
    await pick(['own2', 'full6'].map(m => join(dir, m + '-folia.bin')))
    await load.click()
    await inspector.locator('[data-ink]:not([data-ink="loading"]):not([data-ink="invalid"])').waitFor({ timeout: 47000 })
    const code = await inkStatus.getAttribute('data-ink')
    console.log('Stroke test', code)
    assert.equal(code, fallback ? 'failed' : 'ready')
    if (fallback) {
      await checkInkLayout('载入笔顺模型')
      assert.match(await inkStatus.innerText(), /字体骨架/)
      console.log('PASS Nebbia fallback without WebGPU')
      return
    }
    // The already-open preview should use the newly loaded models without saving.
    await inspector.getByText(/已缓存 13 个字形/).waitFor()
    await w.locator('.fx-close').click()
    await w.locator('.fx-workspace').waitFor({ state: 'detached' })
  }
  if (ink) {
    await w.evaluate(() => {
      window.inkProbe = { messages: 0, paths: 0, enabled: false }
      const glyphs = new Set()
      const work = Worker.prototype.postMessage
      Worker.prototype.postMessage = function(data, ...args) {
        if (data?.glyphs) window.inkProbe.batch = data.glyphs.length
        return work.call(this, data, ...args)
      }
      const post = MessagePort.prototype.postMessage
      MessagePort.prototype.postMessage = function (data, ...args) {
        if (data?.strokeMode) {
          window.inkProbe.enabled = true
          this.addEventListener('message', e => { if (e.data?.strokeChar) {
            window.inkProbe.messages++
            window.inkProbe.spec = [e.data.strokeChar[0].length, e.data.strokeChar[1].length, e.data.strokeChar[2]]
          } })
        }
        if (data?.strokes) {
          // A late preview batch and the playback cache may answer the same glyph.
          for (const glyph of data.strokes) if (glyph.paths.length) glyphs.add(JSON.parse(glyph.key)[0])
          window.inkProbe.paths = glyphs.size
        }
        return post.call(this, data, ...args)
      }
    })
  }
  await button('打开播放页').click()
  if (ink) {
    await w.locator('iframe.folia').waitFor()
    await w.waitForFunction(() => window.inkProbe.paths > 0, null, { timeout: 10000 })
    await w.waitForFunction(() => window.inkProbe.paths === 12)
    console.log('Stage', (await state()).prefs.style, (await state()).lines.length,
      await w.evaluate(() => window.inkProbe), await w.locator('iframe.folia').first().getAttribute('data-content'), errors)
    await w.keyboard.press('Escape')
    await patch({ language: 'en', theme: 'day' })
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()
      .find(win => win.webContents.getURL().endsWith('#main')).setContentSize(734, 564))
    await button('Lyric options').click()
    await w.getByRole('menuitem', { name: 'Lyric style' }).click()
    await openInk('nebbia')
    await inspector.locator('[data-ink="ready"]').waitFor()
    const label = await inkStatus.innerText()
    console.log('Nebbia', label)
    assert.ok(await w.evaluate(() => window.inkProbe.paths > 0))
    assert.ok(Number(label.match(/\d+/)?.[0]) > 1)
    const unload = await checkInkLayout('Unload stroke models')
    await unload.press('Enter')
    await inspector.locator('[data-ink="off"]').waitFor()
    await checkInkLayout('Load stroke models')
    await w.keyboard.press('Escape')
    await w.locator('[data-edit="nebbia"]:focus').waitFor()
    assert.deepEqual(errors, [])
    console.log('PASS Nebbia writing controls, model lifecycle and keyboard return')
  } else {
    await w.locator('.folia-launch').click()
    await w.locator('.stem-mixer > button').click()
    const read = () => w.locator('[data-mixer]').getAttribute('data-mixer')
    console.log('Start', await read())
    assert.equal(await read(), 'off')
    const wait = async (code) => {
      await w.waitForFunction(code => [code, 'failed'].includes(document.querySelector('[data-mixer]')?.dataset.mixer), code)
      assert.equal(await read(), code)
    }
    const whole = process.argv.includes('--whole-play'), controls = process.argv.includes('--live-controls')
    if (process.env.LIGHTMUSIC_TEST_SONG && !whole) {
      await send({ type: 'seek', session, time: 40 })
      await w.waitForFunction(async () => (await window.light.initial()).time >= 39)
    }
    await w.evaluate(() => {
      const post = MessagePort.prototype.postMessage
      MessagePort.prototype.postMessage = function (message, ...args) {
        if (message?.config?.mode === 'nebbia') {
          const { frameLimit, renderScale, antialias } = message.config
          window.stageBudget = { frameLimit, renderScale, antialias }
        }
        return post.call(this, message, ...args)
      }
      const starts = window.scheduledStems = []
      const metrics = window.stemMetrics = []
      const send = Worker.prototype.postMessage
      const probes = window.mixProbe = []
      const base = performance.now()
      Worker.prototype.postMessage = function (data, ...args) {
        if (data?.pcm && Number.isInteger(data.index)) {
          probes.push(['sent', data.index, Math.round(performance.now() - base)])
          const offset = 19866 - (data.index ? 2205 : 0)
          const pcm = data.pcm.slice(offset * 2)
          this.addEventListener('message', ({ data: block }) => {
            probes.push(['received', data.index, Math.round(performance.now() - base)])
            if (!block?.channels) return
            const energy = [0, 0, 0, 0]
            const n = block.channels[0][0].length
            let error = 0
            for (let c = 0; c < 2; c++) for (let j = 0; j < n; j++) {
              let sum = 0
              for (let k = 0; k < 4; k++) {
                const v = block.channels[k][c][j]
                energy[k] += v * v
                sum += v
              }
              error = Math.max(error, Math.abs(sum - pcm[2 * j + c] / 32768))
            }
            metrics.push({ rms: energy.map(e => Math.sqrt(e / (2 * n))), error })
          }, { once: true })
        }
        return send.call(this, data, ...args)
      }
      const start = AudioBufferSourceNode.prototype.start
      AudioBufferSourceNode.prototype.start = function (time, ...rest) {
        const b = this.buffer
        if (b?.sampleRate === 44100 && b.numberOfChannels === 2 && b.duration > 0 && b.duration <= 3.051) {
          let max = 0
          for (const x of b.getChannelData(0)) max = Math.max(max, Math.abs(x))
          starts.push({ time, max, length: b.duration, offset: rest[0] || 0 })
        }
        return start.call(this, time, ...rest)
      }
    })
    const forced = process.argv.includes('--gpu-fault')
    const native = (forced || fallback) && (await state()).mixFiles.length > 5 && !process.argv.includes('--corrupt-models')
    const decoderFault = process.argv.includes('--decoder-fault')
    if (decoderFault) assert.ok(native && process.platform === 'win32' && process.env.LIGHTMUSIC_TEST_SONG)
    if (native) {
      await app.evaluate(({ utilityProcess }, decoderFault) => {
        const fork = utilityProcess.fork
        const probe = globalThis.nativeProbe = { open: 0, runs: 0, metrics: [], events: [] }
        const { ChildProcess } = process.getBuiltinModule('node:child_process')
        const spawn = ChildProcess.prototype.spawn
        probe.decodes = []
        probe.indices = []
        ChildProcess.prototype.spawn = function (options) {
          if (!options.file.includes('gst-launch')) return spawn.call(this, options)
          const event = { fast: options.args.includes('--gst-disable-registry-update') }
          if (decoderFault && event.fast) {
            // Omit the required core plugin in this test process only.
            options.args = options.args.map(arg => arg.startsWith('--gst-plugin-load=')
              ? arg.replace('../lib/gstreamer-1.0/gstcoreelements.dll,', '') : arg)
          }
          probe.decodes.push(event)
          const start = Date.now()
          const rc = spawn.call(this, options)
          event.launch = Date.now() - start
          this.stdout?.once('data', () => { event.first = Date.now() - start })
          this.once('close', code => { event.code = code; event.done = Date.now() - start })
          return rc
        }
        utilityProcess.fork = function (...args) {
          const child = fork.apply(this, args)
          if (args[2]?.serviceName !== 'LightMusic MNN mixer') return child
          probe.open++
          probe.runs++
          if (process.platform === 'win32') {
            const { getPriority } = process.getBuiltinModule('node:os')
            const levels = probe.priorities = []
            const idle = probe.afterInference = []
            child.on('message', () => {
              if (child.pid) idle.push(getPriority(child.pid))
            })
            const timer = setInterval(() => {
              if (!child.pid) return
              try {
                const level = getPriority(child.pid)
                if (level !== levels.at(-1)) levels.push(level)
              } catch { /* child may already have exited */ }
            }, 100)
            child.once('exit', () => clearInterval(timer))
          }
          child.on('message', block => probe.events.push([block?.offset ?? String(block), Date.now()]))
          child.on('exit', code => probe.events.push(['exit', code]))
          child.once('exit', () => { probe.open-- })
          const send = child.postMessage.bind(child)
          child.postMessage = message => {
            probe.events.push([message?.index ?? 'load', Date.now()])
            if (!message?.part) return send(message)
            probe.indices.push(message.index)
            const offset = 19866 - (message.index ? 2205 : 0)
            const pcm = message.part.pcm
            const start = Date.now()
            child.once('message', block => {
              if (!block?.channels) return
              let error = 0
              const energy = [0, 0, 0, 0], n = block.channels[0][0].length
              for (let c = 0; c < 2; c++) for (let j = 0; j < n; j++) {
                let sum = 0
                for (let k = 0; k < 4; k++) {
                  const value = block.channels[k][c][j]
                  sum += value
                  energy[k] += value * value
                }
                error = Math.max(error, Math.abs(sum - pcm[2 * (offset + j) + c] / 32768))
              }
              probe.metrics.push({ rms: energy.map(e => Math.sqrt(e / (2 * n))), error, ms: Date.now() - start })
            })
            if (probe.delay) {
              const delay = probe.delay
              delete probe.delay
              setTimeout(() => { probe.delayed = true; send(message) }, delay)
              return
            }
            if (!probe.hold) return send(message)
            probe.hold = false
            probe.resume = () => { delete probe.resume; send(message) }
          }
          return child
        }
      }, decoderFault)
      if (forced) await w.evaluate(() => {
        const send = Worker.prototype.postMessage
        Worker.prototype.postMessage = function (message, ...args) {
          if (!message?.pcm || !Number.isInteger(message.index)) return send.call(this, message, ...args)
          Worker.prototype.postMessage = send
          window.gpuFailed = true
          this.dispatchEvent(new MessageEvent('message', { data: null }))
        }
      })
    }
    const journey = whole || controls ? await import('./folia-live-playback.mjs') : null
    if (whole) await journey.begin(w, session)
    const liveStart = Date.now()
    await button('伴奏').click()
    await wait(fallback && !native ? 'failed' : 'ready').catch(async e => {
      if (native) console.log('Probe', await app.evaluate(() => [globalThis.nativeProbe.events, globalThis.nativeProbe.decodes]), await w.locator('[data-mixer]').getAttribute('data-backend'))
      console.log('Unexpected mixer state', await read(), (await state()).playing, errors, await w.evaluate(() => window.mixProbe))
      throw e
    })
    console.log('After request', await read(), 'elapsed', Date.now() - liveStart)
    if (fallback && !native) {
      assert.equal(await button('原曲').getAttribute('aria-pressed'), 'true')
      assert.equal(await w.evaluate(() => window.scheduledStems.length), 0)
      assert.equal((await state()).playing, true)
      assert.deepEqual(errors, [])
      console.log('PASS unavailable backend keeps original playback')
      return
    }
    if (forced) assert.equal(await w.evaluate(() => window.gpuFailed), true)
    assert.equal(await w.locator('[data-mixer]').getAttribute('data-backend'), native ? 'mnn' : 'webgpu')
    assert.equal(await button('伴奏').getAttribute('aria-pressed'), 'true')
    if (native && fallback) {
      assert.equal((await state()).softwareGraphics, true)
      assert.deepEqual(await w.evaluate(() => window.stageBudget), { frameLimit: 24, renderScale: 0.5, antialias: 'off' })
    }
    if (journey) {
      if (whole) await journey.complete(w, app)
      else await journey.controls(w, app, { session, state, send, button, wait })
      assert.deepEqual(errors, [])
      return
    }
    await w.waitForTimeout(3400)
    if (native && await read() !== 'ready') console.log('Startup events', await app.evaluate(() =>
      [globalThis.nativeProbe.events, globalThis.nativeProbe.priorities, globalThis.nativeProbe.afterInference]))
    assert.equal(await read(), 'ready')
    const sources = await w.evaluate(() => window.scheduledStems)
    console.log('Scheduled channels', sources.length, 'peak', sources.slice(0, 4).map(s => +s.max.toFixed(5)))
    assert.ok(sources.length >= 8)
    assert.ok(sources.slice(0, 4).every(x => x.time === sources[0].time && Number.isFinite(x.max) && x.max > 0))
    const overlap = sources[0].time + sources[0].length - sources[0].offset - sources[4].time
    assert.ok(Math.abs(overlap - 0.05) < 0.001)
    const metrics = native ? await app.evaluate(() => globalThis.nativeProbe.metrics) : await w.evaluate(() => window.stemMetrics)
    if (native) {
      const decodes = await app.evaluate(() => globalThis.nativeProbe.decodes)
      console.log('Decode', decodes)
      if (decoderFault) {
        assert.deepEqual(decodes.map(event => event.fast), [true, false])
        assert.ok(decodes[0].code > 0 && decodes[1].code === 0)
      }
      const events = await app.evaluate(() => globalThis.nativeProbe.events)
      console.log('MNN ready / first request since click (ms)', events[1][1] - liveStart, events[2][1] - liveStart)
      console.log('MNN windows (ms)', metrics.map(m => m.ms))
      assert.equal(await app.evaluate(() => globalThis.nativeProbe.runs), 1)
    }
    assert.ok(metrics.length >= 2 && metrics.every(m => m.error < 1e-6))
    const rms = metrics[0].rms
    assert.ok(rms.every(x => Number.isFinite(x) && x > 0))
    console.log('Stereo RMS', rms.map(v => +v.toFixed(6)), 'max reconstruction error', Math.max(...metrics.map(m => m.error)))
    if (process.argv.includes('--continuity')) {
      assert.ok(native && process.env.LIGHTMUSIC_TEST_SONG)
      const begin = (await state()).time
      await w.evaluate(() => {
        const meter = window.busMeter
        const samples = new Float32Array(meter.fftSize)
        const results = window.continuity = { stalls: 0, dry: 0, states: [], silent: 0, samples: 0, maxGap: 0, peak: 0 }
        const status = document.querySelector('[data-mixer]')
        window.watchMix = new MutationObserver(() => {
          if (status.dataset.mixer !== 'ready') {
            results.dry++
            results.states.push([status.dataset.mixer, Math.round(meter.context.currentTime * 1000)])
          }
        })
        window.watchMix.observe(status, { attributes: true, attributeFilter: ['data-mixer'] })
        let clock = meter.context.currentTime
        window.tickMix = setInterval(() => {
          const now = meter.context.currentTime
          if (now <= clock) results.stalls++
          results.maxGap = Math.max(results.maxGap, now - clock)
          clock = now
          meter.getFloatTimeDomainData(samples)
          let peak = 0
          for (const sample of samples) peak = Math.max(peak, Math.abs(sample))
          if (peak === 0) results.silent++
          results.peak = Math.max(results.peak, peak)
          results.samples++
        }, 50)
      })
      // Model one delayed inference after the normal prefetch buffer has filled.
      await w.waitForTimeout(5500)
      await app.evaluate(() => { globalThis.nativeProbe.delay = 4200 })
      await w.waitForTimeout(15500)
      const report = await w.evaluate(() => {
        clearInterval(window.tickMix)
        window.watchMix.disconnect()
        const list = window.scheduledStems
        const gaps = []
        for (let i = 4; i < list.length; i += 4) {
          const a = list[i - 4]
          gaps.push(list[i].time - (a.time + a.length - a.offset - 0.05))
        }
        return { ...window.continuity, windows: list.length / 4, worst: Math.max(...gaps.map(Math.abs)) }
      })
      const elapsed = (await state()).time - begin
      const delayed = await app.evaluate(() => globalThis.nativeProbe.delayed)
      const priorities = await app.evaluate(() => globalThis.nativeProbe.priorities)
      if (priorities?.length) {
        console.log('Live utility priority changes', priorities)
        const idle = await app.evaluate(() => globalThis.nativeProbe.afterInference)
        assert.ok(idle.length > 1 && idle.every(level => level === idle[0]))
      }
      const timing = await app.evaluate(() => globalThis.nativeProbe.metrics.map(m => m.ms))
      console.log('Continuity', JSON.stringify({ ...report, elapsed, delayed, timing }))
      assert.equal(delayed, true)
      assert.ok(elapsed > 20 && elapsed < 22.5)
      assert.ok(report.samples > 250 && report.peak > 0 && Number.isFinite(report.peak))
      assert.equal(report.stalls, 0)
      assert.equal(report.dry, 0)
      assert.equal(report.silent, 0)
      assert.ok(report.windows >= 8 && report.worst < 0.001)
      await button('原曲').click()
      await wait('off')
      assert.deepEqual(errors, [])
      console.log('PASS continuous playback with delayed inference')
      return
    }
    for (const label of ['鼓组', '贝斯', '其他伴奏', '人声']) {
      const slider = w.getByRole('slider', { name: label, exact: true })
      await slider.press('Home')
      assert.equal(await slider.inputValue(), '0')
      await slider.press('End')
      assert.equal(await slider.inputValue(), '100')
    }
    await button('伴奏').click()
    await wait('ready')
    assert.equal(await w.locator('[data-mixer]').getAttribute('data-backend'), native ? 'mnn' : 'webgpu')
    // Hold a future block in the test host to exercise the actual underrun path.
    if (native) await app.evaluate(() => { globalThis.nativeProbe.hold = true })
    else await w.evaluate(() => {
      const post = Worker.prototype.postMessage
      Worker.prototype.postMessage = function (data, ...args) {
        if (data?.pcm && Number.isInteger(data.index)) {
          window.resumeBlock = () => post.call(this, data, ...args)
          Worker.prototype.postMessage = post
          return
        }
        return post.call(this, data, ...args)
      }
    })
    // A naturally late block can also produce 'dry'. Release only the request
    // actually held by this test, within the same 12 s deadline.
    const until = Date.now() + timeout
    for (;;) {
      const held = native ? await app.evaluate(() => typeof globalThis.nativeProbe.resume === 'function')
        : await w.evaluate(() => typeof window.resumeBlock === 'function')
      const status = await read()
      if (held && status === 'dry') break
      assert.notEqual(status, 'failed')
      assert.ok(Date.now() < until, 'Expected a held block and dry bypass')
      await w.waitForTimeout(50)
    }
    if (native) await app.evaluate(() => globalThis.nativeProbe.resume())
    else await w.evaluate(() => window.resumeBlock())
    await wait('ready')
    await button('人声独听').click()
    await send({ type: 'seek', session, time: 9.25 })
    await w.waitForTimeout(200)
    await wait('ready')
    await send({ type: 'toggle' })
    await wait('waiting')
    await send({ type: 'toggle' })
    await wait('ready')
    assert.equal(await w.locator('[data-mixer]').getAttribute('data-backend'), native ? 'mnn' : 'webgpu')
    await button('原曲').click()
    await wait('off')
    if (native && fallback) {
      const { prefs } = await state()
      await w.waitForFunction(scale => window.stageBudget?.renderScale === scale, prefs.lyricRenderScale)
      assert.deepEqual(await w.evaluate(() => window.stageBudget), {
        frameLimit: prefs.visualizerFps, renderScale: prefs.lyricRenderScale, antialias: prefs.lyricAntialias
      })
    }
    await patch({ speed: 1.25 })
    await wait('route')
    assert.ok(await button('伴奏').isDisabled())
    await patch({ speed: 1 })
    await wait('off')
    await patch({ languageSystem: false, language: 'en' })
    await button('Vocals only').waitFor()
    if (native) {
      for (let i = 0; i < 20 && await app.evaluate(() => globalThis.nativeProbe.open); i++) await w.waitForTimeout(50)
      assert.equal(await app.evaluate(() => globalThis.nativeProbe.open), 0)
    }
    await w.locator('.stem-mixer > button').focus()
    await w.keyboard.press('Space')
    await w.locator('.stem-deck').waitFor({ state: 'hidden' })
    await w.keyboard.press('Escape')
    await w.locator('.folia-tools').waitFor({ state: 'detached' })
  }
  assert.deepEqual(errors, [])
  console.log('PASS', ink ? 'stroke verification and stage' : 'stem controls, seeking and bypass')
}
