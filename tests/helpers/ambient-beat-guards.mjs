import assert from 'node:assert/strict'

// 只在合成信号的隔离资料下替换分析回包。音频、画布和消息分发仍走真实播放路径。
export async function checkBeatGuards(app, w, send) {
  const page = 'main > canvas.ambient[data-scene=player]'
  const preview = '.picture-preview canvas.ambient[data-scene=player]'
  const enhanced = w.locator(page + '[data-link-beat]')
  const settings = patch => send({ type: 'settings', patch })
  // 人为推迟新纹理首帧，核对两块可见画布在截止后均保留原代，迟到任务也不能改写它。
  const original = await w.evaluate(async () => (await window.light.initial()).scenes.player)
  const both = w.locator(page + ', ' + preview)
  const generations = () => both.evaluateAll(items => items.map(el => [
    el.dataset.backgroundGeneration, el.dataset.art, el.getContext('2d').getImageData(0, 0, 1, 1).data[3]
  ]))
  const before = await generations()
  assert.equal(before.length, 2)
  assert.ok(before.every(([, art, alpha]) => art && alpha > 0))
  await w.evaluate(() => window.ambientTrace.start(1450))
  await send({ type: 'picture', key: 'player', value: { ...original, texture: 'fbm' } })
  await w.waitForFunction(() => document.querySelectorAll('canvas.ambient[data-scene=player][data-background-pending]').length === 2)
  await w.waitForTimeout(1650)
  const delayed = await w.evaluate(() => window.ambientTrace.finish())
  assert.ok(delayed.events.filter(e => e.kind === 'worker').length >= 2)
  assert.equal(await both.evaluateAll(items => items.filter(el => el.dataset.backgroundPending).length), 0)
  assert.deepEqual(await generations(), before)
  await send({ type: 'picture', key: 'player', value: original })
  await w.locator(page + '[data-texture=fluid][data-link-fps]').waitFor()
  console.log('PASS retained both canvases after first-frame timeout')
  await settings({ foliaAnalysis: true })
  assert.equal(await w.evaluate(async () => (await window.light.initial()).foliaScan?.status), 'missing')
  assert.equal(await enhanced.count(), 0)
  await app.evaluate(({ BrowserWindow }) => {
    const contents = BrowserWindow.getAllWindows().find(win => win.webContents.getURL().includes('index.html')).webContents
    const original = contents.send
    const data = { beatTimes: Array.from({ length: 160 }, (_, i) => i / 2) }
    globalThis.beatFixture = { restore() { contents.send = original } }
    contents.send = function (topic, state, ...rest) {
      const mode = globalThis.beatFixture.mode
      if (mode && topic === 'state' && state.foliaScan) {
        const session = state.session - Number(mode === 'stale')
        state = { ...state, foliaScan: {
          session, status: mode === 'failed' ? 'failed' : 'partial', timedOut: mode === 'timeout', data
        } }
      }
      return original.call(this, topic, state, ...rest)
    }
  })
  try {
    const modes = ['live', 'stale', 'live', 'timeout', 'live', 'failed', 'live']
    for (const [i, mode] of modes.entries()) {
      await app.evaluate((_, value) => { globalThis.beatFixture.mode = value }, mode)
      await settings({ foliaBeatPulse: i % 2 === 0 })
      await enhanced.waitFor({ state: mode === 'live' ? 'attached' : 'detached' })
      await w.evaluate(() => window.ambientTrace.start(0))
      await w.waitForTimeout(400)
      const trace = await w.evaluate(() => window.ambientTrace.finish())
      assert.equal(trace.nodes, 1)
      assert.ok(trace.page.length > 3 && trace.preview.length > 3, mode)
      assert.ok(trace.page.every(f => f.enhanced === (mode === 'live')), mode)
      assert.ok(trace.preview.every(f => !f.enhanced))
      assert.ok(!trace.events.some(e => e.kind === 'worker'))
    }
    await settings({ powerSave: true })
    await enhanced.waitFor({ state: 'detached' })
    await w.locator(page + '[data-link-fps="12"]').waitFor()
    await settings({ powerSave: false })
    await enhanced.waitFor({ state: 'attached' })
    await settings({ reduceBackground: true })
    await w.locator(page + '[data-linked]').waitFor({ state: 'detached' })
    await w.locator(preview + '[data-linked]').waitFor({ state: 'detached' })
    await settings({ reduceBackground: false })
    await enhanced.waitFor({ state: 'attached' })
    console.log('PASS synthetic missing, stale, timeout, failure, recovery, power saving and reduced motion')
  } finally {
    await app.evaluate(() => {
      globalThis.beatFixture.restore()
      delete globalThis.beatFixture
    })
    await settings({ foliaAnalysis: false, foliaBeatPulse: false })
  }
}
