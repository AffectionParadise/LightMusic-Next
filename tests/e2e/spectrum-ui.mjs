import assert from 'node:assert/strict'

// A repeating chord, bass pulse and detuned upper partials exercise the
// full frequency range without relying on music files or network access.
export function spectrumTrack(pcm, rate) {
  const tones = [
    110, 165, 220, 330, 440, 659, 880, 990, 1320, 1760, 1980, 2640, 3520, 3950, 5280, 7040, 7900
  ]
  for (let i = 0; i < rate * 2; i++) {
    const phase = (Math.PI * 2 * i) / rate
    let sample = 0
    for (let j = 0; j < tones.length; j++) {
      const amplitude = (0.54 + 0.44 * Math.cos(phase * (1 + (j % 5)) * 0.5 + j * 1.91)) / (3 + j * 0.9)
      sample += amplitude * Math.sin(phase * tones[j])
    }
    pcm.writeInt16LE(Math.round(28000 * Math.tanh(sample)), i * 2)
  }
  for (let offset = rate * 4; offset < pcm.length; offset += rate * 4) pcm.copy(pcm, offset, 0, rate * 4)
}

export async function testSpectrum({ app, w, send, read, snap, click }) {
  const set = (patch) => send({ type: 'settings', patch })
  const bars = w.locator('.bars')
  const preview = w.locator('.spectrum-preview')
  const modes = w.getByRole('radio')
  const fps = w.locator('.spectrum select')
  const selectMode = async (i) => {
    await modes.nth(i).click()
    await w.waitForFunction((i) => document.querySelectorAll('.spectrum-modes input')[i].checked, i)
  }
  const capture = async (name) => {
    await w.mouse.move(30, 32)
    await w.waitForTimeout(350)
    await snap('spectrum-' + name)
  }
  // Count actual canvas paints, display callbacks and both analysers independently.
  const measure = (canvas, ms = 1000, limit = 0) =>
    canvas.evaluate(
      async (el, [ms, limit]) => {
        const ctx = el.getContext('2d')
        const clear = ctx.clearRect
        const read = AnalyserNode.prototype.getByteFrequencyData
        let renders = 0,
          frames = 0,
          clock = 0,
          samples = 0
        ctx.clearRect = function (...args) {
          renders++
          return clear.apply(this, args)
        }
        AnalyserNode.prototype.getByteFrequencyData = function (data) {
          if (this.fftSize === 1024) clock++
          else samples++
          return read.call(this, data)
        }
        const start = performance.now()
        const slots = new Set()
        try {
          while (performance.now() - start < ms) {
            const stamp = await new Promise(requestAnimationFrame)
            if (limit) slots.add(Math.floor((stamp * limit) / 1000))
            frames++
          }
          const elapsed = performance.now() - start
          return {
            renders,
            samples,
            frames,
            clock,
            available: limit ? slots.size : frames,
            fps: Math.round((1000 * renders) / elapsed)
          }
        } finally {
          delete ctx.clearRect
          AnalyserNode.prototype.getByteFrequencyData = read
        }
      },
      [ms, limit]
    )

  await set({
    followOS: false,
    theme: 'default',
    powerSave: false,
    reduce: false,
    spectrum: true,
    spectrumFps: 0
  })
  await w.getByRole('button', { name: /^(打开播放页|Now playing)$/ }).click()
  await bars.waitFor()
  await capture('player')
  // Observe the actual canvas fill after the preference is consumed.
  await bars.evaluate(el => {
    const ctx = el.getContext('2d')
    const fill = ctx.fill
    ctx.fill = function (...args) {
      el.dataset.testAlpha = String(this.globalAlpha)
      return fill.apply(this, args)
    }
  })
  try {
    for (const spectrumAlpha of [25, 90, 60]) {
      await set({ spectrumAlpha })
      await w.waitForFunction(n => Math.abs(Number(document.querySelector('.bars').dataset.testAlpha) - n / 100) < 0.002, spectrumAlpha)
    }
  } finally {
    await bars.evaluate(el => {
      delete el.getContext('2d').fill
      delete el.dataset.testAlpha
    })
  }
  const full = await measure(bars)
  console.log('Display sync', full)
  assert.ok(full.frames > 5 && full.renders >= full.frames - 2)
  assert.ok(Math.abs(full.samples - full.renders) <= 1 && full.clock > 0)
  const show = (visible) =>
    app.evaluate(({ BrowserWindow }, visible) => {
      const main = BrowserWindow.getAllWindows().find((x) => x.webContents.getURL().endsWith('#main'))
      if (visible) main.show()
      else main.hide()
    }, visible)
  await show(false)
  await w.waitForTimeout(250)
  const hidden = await bars.evaluate(async (el) => {
    const ctx = el.getContext('2d')
    const orig = ctx.clearRect
    let count = 0
    ctx.clearRect = function (...args) {
      count++
      return orig.apply(this, args)
    }
    await new Promise((resolve) => setTimeout(resolve, 400))
    delete ctx.clearRect
    return { count, hidden: document.hidden }
  })
  await show(true)
  assert.equal(hidden.count, 0, 'Hidden window should suspend canvas painting')
  await w.waitForTimeout(250)
  await checkThumb(app, w)
  await bars.click()
  await w.locator('.spectrum-modes [data-icon]').first().waitFor()
  const glyphs = await w.locator('.spectrum-modes [data-icon]').evaluateAll((icons) => icons.map((el) => el.dataset.icon))
  assert.deepEqual(glyphs, ['spectrumGround','spectrumAbove','spectrumLine','spectrumCurve','spectrumHill','spectrumWave','spectrumMirrorHill','spectrumMirrorWave'])
  await preview.waitFor()
  await capture('settings')
  assert.equal(await modes.count(), 8)
  const hashes = new Set()
  for (let i = 0; i < 8; i++) {
    await selectMode(i)
    await w.waitForTimeout(140)
    const result = await preview.evaluate((el) => {
      const data = el.getContext('2d').getImageData(0, 0, el.width, el.height).data
      let sum = 0,
        hash = 0
      for (let i = 3; i < data.length; i += 4) {
        sum += data[i]
        hash = (Math.imul(hash, 31) + data[i]) | 0
      }
      return { sum, hash }
    })
    assert.ok(result.sum > 0, 'Empty spectrum ' + i)
    hashes.add(result.hash)
  }
  assert.equal(hashes.size, 8)
  await w
    .locator('[data-pref="spectrumResponse"]')
    .getByRole('button', { name: '敏捷', exact: true })
    .click()
  assert.equal((await read()).prefs.spectrumResponse, 'fast')
  await w.locator('[data-pref="spectrumGradient"] input').uncheck()
  assert.equal((await read()).prefs.spectrumGradient, false)
  await fps.selectOption('144')
  await w.getByRole('checkbox', { name: '保留峰值', exact: true }).click()
  await w.waitForFunction(async () => (await window.light.initial()).prefs.spectrumPeak)
  await capture('mirror')
  assert.equal((await read()).prefs.spectrumFps, 144)
  const fast = await measure(preview, 1500, 144)
  console.log('144 FPS cap', fast)
  assert.ok(fast.fps <= 146 && fast.renders >= fast.available * 0.92)
  await fps.selectOption('240')
  await w.waitForTimeout(220)
  const high = await measure(preview, 1000, 240)
  console.log('240 FPS cap', high)
  assert.ok(high.fps <= 242 && high.renders >= high.available * 0.92)
  await fps.selectOption('30')
  await w.waitForTimeout(220)
  const capped = await measure(preview)
  console.log('30 FPS cap', capped)
  assert.ok(capped.fps <= 32 && capped.renders > 0)
  assert.ok(Math.abs(capped.samples - capped.renders) <= 1, 'Only the visible preview should sample')
  assert.equal(await w.locator('.spectrum [data-pref="powerSave"]').count(), 0)
  await set({ powerSave: true })
  await w.waitForFunction(() => document.querySelector('.spectrum select').disabled)
  await w.waitForTimeout(220)
  const save = await measure(preview)
  console.log('Power saving', save)
  assert.ok(save.fps <= 14 && save.renders > 0)
  assert.equal(await fps.isDisabled(), true)
  await click('恢复默认')
  await w.waitForFunction(async () => (await window.light.initial()).prefs.spectrumFps === 0)
  assert.equal((await read()).prefs.powerSave, true)
  assert.equal(await fps.isDisabled(), true)
  await set({ powerSave: false })
  await w.waitForFunction(() => document.querySelector('.spectrum select').value === '0')
  assert.equal((await read()).prefs.spectrumResponse, 'balanced')
  assert.equal((await read()).prefs.spectrumGradient, true)
  await click('完成')
  await click('暂停')
  await w.waitForTimeout(1150)
  assert.equal((await measure(bars, 240)).renders, 0)
  await bars.press('Enter')
  await w.getByText('静态示例').waitFor()
  await set({ theme: 'day' })
  await selectMode(5)
  await capture('light')
  // Sample before paint. A screenshot after the transition misses a cleared canvas.
  const background = await w.locator('.spectrum .dialog > .ambient[data-art]').evaluateHandle((el) => {
    const alpha = []
    const observer = new ResizeObserver(() => {
      alpha.push(el.getContext('2d').getImageData(el.width / 2, el.height / 2, 1, 1).data[3])
    })
    observer.observe(el)
    return () => {
      observer.disconnect()
      return alpha
    }
  })
  for (const pref of ['spectrum', 'spectrumType']) {
    const row = w.locator('.spectrum [data-pref="' + pref + '"]')
    const info = row.locator('.setting-info')
    const help = row.locator('.setting-description')
    await info.scrollIntoViewIfNeeded()
    const start = await info.boundingBox()
    for (const expanded of [true, false]) {
      if (expanded) await info.click()
      else await info.press('Enter')
      await help.evaluate((el) => Promise.allSettled(el.getAnimations().map((a) => a.finished)))
      assert.equal(await info.getAttribute('aria-expanded'), String(expanded))
      assert.equal(await help.isVisible(), expanded)
      const end = await info.boundingBox()
      assert.ok(Math.abs(end.y - start.y) <= 1 && Math.abs(end.x - start.x) <= 1, pref + ' help moved')
    }
  }
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()
      .find((x) => x.webContents.getURL().endsWith('#main'))
      .setContentSize(740, 560)
  )
  await capture('small')
  const alpha = await background.evaluate((finish) => finish())
  await background.dispose()
  assert.ok(alpha.length >= 2 && alpha.every((a) => a > 0), 'Spectrum backdrop during resize: ' + alpha)
  assert.ok(await w.locator('.spectrum .body').evaluate((el) => el.scrollWidth <= el.clientWidth))
  await w.keyboard.press('Escape')
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()
      .find((x) => x.webContents.getURL().endsWith('#main'))
      .setContentSize(1030, 620)
  )
  await click('播放')
  await bars.waitFor()
  await capture('short')
  console.log('PASS eight styles, frame limits, pause, preview, resize and reset')
}

async function checkThumb(app, w) {
  const rail = w.locator('.progress input:visible').first()
  const clip = await rail.boundingBox()
  const frames = []
  // Give the actual native thumb a unique ink for pixel counting.
  await rail.evaluate((el) => el.style.setProperty('--thumb-color', '#00ff00'))
  await w.waitForTimeout(210)
  for (let i = 0; i < 12; i++) {
    const image = await w.screenshot({ clip })
    const bounds = await app.evaluate(({ nativeImage }, png) => {
      const frame = nativeImage.createFromBuffer(Buffer.from(png, 'base64'))
      const { width } = frame.getSize()
      const pixels = frame.toBitmap()
      let left = width,
        right = -1,
        top = Infinity,
        bottom = -1
      for (let k = 0; k < pixels.length; k += 4)
        if (pixels[k + 1] > 218 && pixels[k] < 90 && pixels[k + 2] < 90) {
          const x = (k / 4) % width,
            y = Math.floor(k / 4 / width)
          left = Math.min(left, x)
          right = Math.max(right, x)
          top = Math.min(top, y)
          bottom = Math.max(bottom, y)
        }
      return [left, right - left + 1, bottom - top + 1]
    }, image.toString('base64'))
    frames.push(bounds)
    await w.waitForTimeout(37)
  }
  await rail.evaluate((el) => el.style.removeProperty('--thumb-color'))
  const [x, diameter] = frames[0]
  assert.ok(diameter > 0 && frames.at(-1)[0] > x, 'Thumb should advance')
  assert.ok(
    frames.every(([, w, h]) => w === diameter && h === diameter),
    JSON.stringify(frames)
  )
  console.log('PASS progress thumb stays at', diameter, 'device pixels as playback advances')
}
