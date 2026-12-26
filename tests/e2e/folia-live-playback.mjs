import assert from 'node:assert/strict'

// No audio leaves the isolated renderer. A silent ending in the source is valid.
export async function begin(w, session) {
  await w.waitForFunction(() => window.mixInputs.some(({ el }) => !el.paused && el.duration > 12))
  await w.evaluate(async session => {
    const { el, meter } = window.mixInputs.find(({ el }) => !el.paused && el.duration > 12)
    await window.light.send({ type: 'seek', session, time: 0 })
    window.playProbe = { el, meter }
  }, session)
  await w.waitForFunction(() => {
    const { el } = window.playProbe
    return !el.seeking && !el.paused && el.currentTime < 1
  })
  await w.evaluate(() => {
    const { el, meter } = window.playProbe
    const output = window.busMeter
    const samples = new Float32Array(meter.fftSize)
    const peak = analyser => {
      analyser.getFloatTimeDomainData(samples)
      let level = 0
      for (const x of samples) level = Math.max(level, Math.abs(x))
      return level
    }
    const stats = window.wholeStats = {
      duration: el.duration, from: el.currentTime, last: 0, ready: null, changes: [],
      ticks: 0, signal: 0, muted: 0, stalls: 0, regressions: 0, maxDelta: 0, done: false
    }
    const host = document.querySelector('[data-mixer]')
    const watch = new MutationObserver(() => {
      const status = host.dataset.mixer
      if (status === 'ready' && stats.ready == null) stats.ready = el.currentTime
      if (stats.ready != null && status !== 'ready' && el.currentTime < stats.duration - 0.12)
        stats.changes.push([status, +el.currentTime.toFixed(3)])
    })
    watch.observe(host, { attributes: true, attributeFilter: ['data-mixer'] })
    let clock = performance.now()
    const poll = setInterval(() => {
      const time = el.currentTime, now = performance.now()
      if (time < stats.last - 0.01) stats.regressions++
      if (time > stats.last) clock = now
      else if (now - clock > 200) stats.stalls++
      stats.maxDelta = Math.max(stats.maxDelta, time - stats.last)
      stats.last = time
      stats.ticks++
      const input = peak(meter), result = peak(output)
      if (result > 0) stats.signal++
      if (input > 0.01 && result === 0) stats.muted++
    }, 50)
    const finish = e => {
      if (stats.done) return
      clearInterval(poll)
      watch.disconnect()
      stats.done = e.type
    }
    for (const event of ['ended', 'error', 'emptied']) el.addEventListener(event, finish, { once: true })
  })
}

export async function complete(w, app) {
  const duration = await w.evaluate(() => window.wholeStats.duration)
  const heartbeat = setInterval(async () => {
    const progress = await w.evaluate(() => {
      const { last, ticks, changes, muted, regressions, stalls } = window.wholeStats
      return { last, ticks, changes: changes.length, muted, regressions, stalls }
    }).catch(() => null)
    if (progress) console.log('Monitoring', JSON.stringify(progress))
  }, 30000)
  try {
    await w.waitForFunction(() => window.wholeStats.done, null, { timeout: (duration + 5) * 1000 })
  } finally { clearInterval(heartbeat) }
  const { stats, starts } = await w.evaluate(() => ({ stats: window.wholeStats, starts: window.scheduledStems }))
  const native = await app.evaluate(() => {
    const p = globalThis.nativeProbe
    const indices = p.indices
    return { runs: p.runs, indices, maxMs: Math.max(...p.metrics.map(x => x.ms)),
      error: Math.max(...p.metrics.map(x => x.error)), blocks: p.metrics.length }
  })
  let worst = 0
  for (let i = 4; i < starts.length; i += 4) {
    const a = starts[i - 4]
    worst = Math.max(worst, Math.abs(starts[i].time - (a.time + a.length - a.offset - 0.05)))
  }
  console.log('Whole playback', JSON.stringify({ ...stats, ...native, windows: starts.length / 4, worst }))
  assert.equal(stats.done, 'ended')
  assert.ok(stats.from < 1 && stats.ready > 0 && stats.last > duration - 0.35)
  assert.ok(stats.ticks > duration * 15 && stats.signal > 0)
  assert.equal(stats.muted + stats.stalls + stats.regressions, 0)
  assert.deepEqual(stats.changes, [])
  assert.equal(native.runs, 1)
  assert.ok(native.error < 1e-6)
  assert.ok(native.indices.length > 0 && native.indices.every((index, i) => index === native.indices[0] + i))
  assert.equal(native.blocks, native.indices.length)
  assert.equal(starts.length, native.blocks * 4)
  assert.ok(worst < 0.001)
  console.log('PASS whole-track native playback')
}

export async function controls(w, app, { session, state, send, button, wait }) {
  const timing = async label => {
    const metrics = await app.evaluate(() => {
      const { events, decodes } = globalThis.nativeProbe
      const start = events.findLastIndex(([action]) => action === 'load')
      const [load, ready, sent, done] = events.slice(start)
      if (start < 0 || ready?.[0] !== 'ready' || !done) return null
      return { decode: decodes.at(-1)?.done, model: ready[1] - load[1],
        prepare: sent[1] - load[1], first: done[1] - sent[1] }
    })
    assert.ok(metrics && metrics.prepare >= metrics.model && metrics.first > 0)
    console.log(label, 'timing ms', JSON.stringify(metrics))
  }
  await timing('start')
  const drain = async () => {
    for (let i = 0; i < 40; i++) {
      if (!await app.evaluate(() => globalThis.nativeProbe.open)) return
      await w.waitForTimeout(50)
    }
    assert.fail('Native process did not exit')
  }
  const rail = w.locator('.seek-rail input:visible').first()
  const show = async () => {
    if (!await w.locator('.folia-tools').count()) await w.locator('.folia-launch').click()
    const toggle = w.locator('.stem-mixer > button')
    if (await toggle.getAttribute('aria-expanded') !== 'true') await toggle.click()
  }
  const drag = async fraction => {
    if (await w.locator('.folia-tools').count()) {
      await w.keyboard.press('Escape')
      await w.locator('.folia-tools').waitFor({ state: 'detached' })
    }
    await rail.waitFor()
    const rect = await rail.boundingBox()
    assert.ok(rect?.width > 50, 'Progress slider is not visible')
    const y = rect.y + rect.height / 2
    await w.mouse.move(rect.x + rect.width / 2, y)
    await w.mouse.down()
    const knob = await rail.evaluate(el => parseFloat(getComputedStyle(el).getPropertyValue('--knob')))
    assert.ok(knob > 0 && knob < rect.width)
    await w.mouse.move(rect.x + knob / 2 + (rect.width - knob) * fraction, y, { steps: 8 })
    const target = Number(await rail.inputValue())
    const expected = Number(await rail.getAttribute('max')) * fraction
    console.log('Drag target', expected, target)
    assert.ok(Math.abs(target - expected) < 2)
    const before = await w.evaluate(() => window.scheduledStems.length)
    await w.mouse.up()
    await w.waitForFunction(async target => Math.abs((await window.light.initial()).time - target) < 1, target)
    return { target, before, at: Date.now() }
  }
  const resumed = async ({ target, before, at }, label) => {
    await show()
    await w.waitForFunction(before => {
      const first = window.scheduledStems[before]
      return first && first.time <= window.busMeter.context.currentTime &&
        document.querySelector('[data-mixer]')?.dataset.mixer === 'ready'
    }, before).catch(async error => {
      console.log('Seek diagnostics', { before, target, session, current: (await state()).session,
        stats: await w.evaluate(() => [document.querySelector('[data-mixer]')?.dataset.mixer,
          window.scheduledStems.length, window.busMeter?.context.currentTime,
          window.mixInputs.map(({ el }) => [el.paused, el.currentTime])]),
        events: await app.evaluate(() => globalThis.nativeProbe.events.slice(-8)) })
      throw error
    })
    const elapsed = (Date.now() - at) / 1000
    const s = await state()
    console.log(label, JSON.stringify({ target, elapsed, position: s.time }))
    assert.equal(s.session, session)
    assert.ok(Math.abs(s.time - target - elapsed) < 1)
    assert.equal(await w.locator('[data-mixer]').getAttribute('data-backend'), 'mnn')
    await w.waitForTimeout(3200)
    await wait('ready')
    assert.ok((await state()).time > s.time + 2.5)
  }
  await resumed(await drag(0.58), 'Forward')
  await resumed(await drag(0.2), 'Backward')
  await drag(0.68)
  await drag(0.31)
  await resumed(await drag(0.48), 'Rapid seek')
  await send({ type: 'toggle' })
  await wait('waiting')
  await w.waitForTimeout(450)
  const paused = (await state()).time
  await w.waitForTimeout(1500)
  const delta = Math.abs((await state()).time - paused)
  console.log('Paused clock delta', delta)
  assert.ok(delta < 0.05)
  const before = await w.evaluate(() => window.scheduledStems.length)
  const at = Date.now()
  await send({ type: 'toggle' })
  await resumed({ target: paused, before, at }, 'Resume')
  const first = (await state()).current
  // Change track while a new position is being inferred, then exercise the reverse direction.
  await drag(0.71)
  for (const type of ['next', 'previous']) {
    const old = (await state()).session
    await send({ type })
    await w.waitForFunction(async old => {
      const s = await window.light.initial()
      return s.session !== old && s.playing && s.time > 0
    }, old)
    await show()
    await wait('off')
    await drain()
    const s = await state()
    assert.equal(s.current === first, type === 'previous')
    assert.ok(s.time < 5)
    assert.equal(await button('原曲').getAttribute('aria-pressed'), 'true')
    const n = await w.evaluate(() => window.scheduledStems.length)
    await w.waitForTimeout(1200)
    assert.equal(await w.evaluate(() => window.scheduledStems.length), n)
    const began = Date.now()
    await button('伴奏').click()
    await wait('ready')
    console.log(type, 'ready ms', Date.now() - began)
    await timing(type)
    assert.equal(await app.evaluate(() => globalThis.nativeProbe.open), 1)
    await w.waitForTimeout(3300)
    await wait('ready')
    assert.ok(await w.evaluate(n => window.scheduledStems.length >= n + 8, n))
  }
  await button('原曲').click()
  await wait('off')
  await drain()
  console.log('PASS forward/backward and rapid dragging, pause/resume, next/previous')
}
