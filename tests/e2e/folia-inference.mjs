import assert from 'node:assert/strict'
import { join } from 'node:path'

export async function verify(app, w, state, patch, fallback) {
  w.setDefaultTimeout(12000)
  const errors = []
  w.on('pageerror', e => errors.push(e.message.slice(0, 140)))
  const send = action => w.evaluate(action => window.light.send(action), action)
  const button = name => w.getByRole('button', { name, exact: true }).first()
  const ink = process.argv.includes('--ink')
  await patch({ style: 'nebbia', foliaAutoHide: false, output: 'browser', speed: 1, transition: 'normal' })
  const session = (await state()).session
  if (ink) {
    const dir = process.env.LIGHTMUSIC_TEST_INK_DIR
    assert.ok(dir)
    const pick = paths => app.evaluate(({ dialog }, paths) => {
      dialog.showOpenDialog = async () => ({ canceled: !paths, filePaths: paths ?? [] })
    }, paths)
    await send({ type: 'toggle' })
    await button('设置').click()
    await w.locator('.pref-side [data-page="lyrics"]').click()
    const load = button('载入笔顺模型')
    await pick(null)
    await load.click()
    await w.locator('[data-ink="off"]').waitFor()
    await pick([join(dir, 'own2-folia.bin'), join(dir, 'own2-folia.bin')])
    await load.click()
    await w.locator('[data-ink="invalid"]').waitFor()
    await pick(['own2', 'full6'].map(m => join(dir, m + '-folia.bin')))
    await load.click()
    await w.locator('[data-ink]:not([data-ink="loading"]):not([data-ink="invalid"])').waitFor({ timeout: 47000 })
    const code = await w.locator('[data-ink]').getAttribute('data-ink')
    console.log('Stroke test', code)
    assert.equal(code, fallback ? 'failed' : 'ready')
    if (fallback) return
    await w.keyboard.press('Escape')
    await w.locator('.pref-grid').waitFor({ state: 'detached' })
  }
  if (ink) {
    await w.evaluate(() => {
      window.inkProbe = { messages: 0, paths: 0, enabled: false }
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
        if (data?.strokes) window.inkProbe.paths += data.strokes.filter(g => g.paths.length).length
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
    await button('设置').click()
    await w.locator('.pref-side [data-page="lyrics"]').click()
    const label = await w.locator('[data-ink]').innerText()
    console.log('Nebbia', label)
    assert.ok(await w.evaluate(() => window.inkProbe.paths > 0))
    assert.ok(Number(label.match(/\d+/)?.[0]) > 1)
    await button('卸载笔顺模型').click()
    await w.locator('[data-ink="off"]').waitFor()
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
    if (process.env.LIGHTMUSIC_TEST_SONG) {
      await send({ type: 'seek', session, time: 40 })
      await w.waitForFunction(async () => (await window.light.initial()).time >= 39)
    }
    await w.evaluate(() => {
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
        if (b?.sampleRate === 44100 && b.numberOfChannels === 2 && b.duration >= 3 && b.duration <= 3.051) {
          let max = 0
          for (const x of b.getChannelData(0)) max = Math.max(max, Math.abs(x))
          starts.push({ time, max, length: b.duration, offset: rest[0] || 0 })
        }
        return start.call(this, time, ...rest)
      }
    })
    const liveStart = Date.now()
    await button('伴奏').click()
    await wait(fallback ? 'failed' : 'ready').catch(async e => {
      console.log('Unexpected mixer state', await read(), (await state()).playing, errors, await w.evaluate(() => window.mixProbe))
      throw e
    })
    console.log('After request', await read(), 'elapsed', Date.now() - liveStart)
    if (fallback) return
    assert.equal(await button('伴奏').getAttribute('aria-pressed'), 'true')
    await w.waitForTimeout(3400)
    assert.equal(await read(), 'ready')
    const sources = await w.evaluate(() => window.scheduledStems)
    console.log('Scheduled channels', sources.length, 'peak', sources.slice(0, 4).map(s => +s.max.toFixed(5)))
    assert.ok(sources.length >= 8)
    assert.ok(sources.slice(0, 4).every(x => x.time === sources[0].time && Number.isFinite(x.max) && x.max > 0))
    const overlap = sources[0].time + sources[0].length - sources[0].offset - sources[4].time
    assert.ok(Math.abs(overlap - 0.05) < 0.001)
    const metrics = await w.evaluate(() => window.stemMetrics)
    assert.ok(metrics.length >= 2 && metrics.every(m => m.error < 1e-6))
    const rms = metrics[0].rms
    assert.ok(rms.every(x => Number.isFinite(x) && x > 0))
    console.log('Stereo RMS', rms.map(v => +v.toFixed(6)), 'max reconstruction error', Math.max(...metrics.map(m => m.error)))
    for (const label of ['鼓组', '贝斯', '其他伴奏', '人声']) {
      const slider = w.getByRole('slider', { name: label, exact: true })
      await slider.press('Home')
      assert.equal(await slider.inputValue(), '0')
      await slider.press('End')
      assert.equal(await slider.inputValue(), '100')
    }
    await button('伴奏').click()
    await wait('ready')
    // Hold a future block in the test host to exercise the actual underrun path.
    await w.evaluate(() => {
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
    await wait('dry')
    await w.evaluate(() => window.resumeBlock())
    await wait('ready')
    await button('人声独听').click()
    await send({ type: 'seek', session, time: 9.25 })
    await w.waitForTimeout(200)
    await wait('ready')
    await send({ type: 'toggle' })
    await wait('waiting')
    await send({ type: 'toggle' })
    await wait('ready')
    await button('原曲').click()
    await wait('off')
    await patch({ speed: 1.25 })
    await wait('route')
    assert.ok(await button('伴奏').isDisabled())
    await patch({ speed: 1 })
    await wait('off')
    await patch({ languageSystem: false, language: 'en' })
    await button('Vocals only').waitFor()
    await w.locator('.stem-mixer > button').focus()
    await w.keyboard.press('Space')
    await w.locator('.stem-deck').waitFor({ state: 'hidden' })
    await w.keyboard.press('Escape')
    await w.locator('.folia-tools').waitFor({ state: 'detached' })
  }
  assert.deepEqual(errors, [])
  console.log('PASS', ink ? 'stroke verification and stage' : 'stem controls, seeking and bypass')
}
