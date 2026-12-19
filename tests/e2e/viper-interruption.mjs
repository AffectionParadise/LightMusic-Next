import assert from 'node:assert/strict'

// Exercise recovery on the real graph without changing system devices.
export async function checkInterruption({ w, read, send, capture, initial, native, results, flat }) {
  await send({ type: 'settings', patch: {
    viperEnabled: true, viperReference: true, viperRoom: 'studio', viperLatency: true,
    viperVerb: true, viperArea: 9, viperReverbWet: 22, reverb: 18
  } })
  await w.waitForTimeout(950)
  const start = await read()
  const active = await capture()
  assert.ok(active.rms > 0.02 && Math.abs(active.side / flat.side - 1) > 0.02)
  for (const kind of ['busy', 'frozen']) {
    const before = await read()
    const t = await w.evaluate(async (kind) => {
      const ctx = window.end.context
      if (kind === 'busy') {
        window.resumes = 0
        const resume = ctx.resume.bind(ctx)
        ctx.resume = () => ++window.resumes === 1
          ? Promise.reject(new DOMException('test endpoint busy', 'AbortError'))
          : resume()
      } else {
        Object.defineProperty(ctx, 'state', { value: 'running', configurable: true })
      }
      await ctx.suspend()
      return ctx.currentTime
    }, kind)
    await w.waitForFunction((t) => window.end.context.currentTime > t + 0.45, t)
    const count = await w.evaluate(() => {
      const ctx = window.end.context
      delete ctx.state
      delete ctx.resume
      return window.resumes
    })
    if (kind === 'busy') assert.ok(count >= 2, 'the first resume was rejected')
    const m = await capture()
    const state = await read()
    assert.ok(state.playing && state.time > before.time && !state.error && !state.outputFallback)
    assert.equal(state.session, initial.session)
    assert.equal(state.outputInfo, start.outputInfo)
    if (native) assert.match(state.outputInfo, /WASAPI/)
    assert.ok(m.rms > 0.02 && m.peak <= 0.841396 && state.prefs.viperRoom === 'studio')
    results.push({ name: kind, ok: true, rms: m.rms, peak: m.peak, advanced: state.time - before.time,
      route: state.outputInfo || 'Web Audio', attempts: kind === 'busy' ? count : undefined })
  }
  await send({ type: 'toggle' })
  await w.waitForFunction(async () => !(await window.light.initial()).playing)
  await w.evaluate(() => window.end.context.suspend())
  await w.waitForTimeout(1300)
  assert.equal(await w.evaluate(() => window.end.context.state), 'suspended')
  assert.equal((await read()).playing, false)
  results.push({ name: 'pause', ok: true })
  console.log('PASS busy device, frozen clock, intentional pause', results)
}
