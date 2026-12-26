import assert from 'node:assert/strict'
// The endpoint and devicechange events are simulated. Windows still opens
// the real WASAPI endpoint, with the fixture's PCM silenced before the sink.
export async function verifyRouting({ w, app, send, state, id, output }) {
  const native = output !== 'browser'
  const key = native ? 'nativeDevice' : 'device'
  const selected = native ? (await w.evaluate(() => window.light.endpoints()))[0]?.id : 'fake-headphones'
  assert.ok(selected)
  if (native)
    await app.evaluate(({ ipcMain }, selected) => {
      globalThis.connected = true
      ipcMain.removeHandler('endpoints')
      ipcMain.handle('endpoints', () =>
        globalThis.connected ? [{ id: selected, label: 'test' }] : [{ id: 'different', label: 'other' }]
      )
    }, selected)
  await w.evaluate(() => {
    window.sinks = []
    window.connected = true
    const original = AudioContext.prototype.setSinkId
    AudioContext.prototype.setSinkId = async function (target) {
      window.sinks.push(target)
      if (target !== 'fake-headphones') return original.call(this, target)
    }
    navigator.mediaDevices.enumerateDevices = async () =>
      ['default', ...(window.connected ? ['fake-headphones'] : [])].map((deviceId) => ({
        kind: 'audiooutput',
        deviceId,
        groupId: 'group'
      }))
  })
  async function plug(on) {
    if (native)
      await app.evaluate((_, v) => {
        globalThis.connected = v
      }, on)
    await w.evaluate((v) => {
      window.connected = v
      for (let i = 0; i < 4; i++) navigator.mediaDevices.dispatchEvent(new Event('devicechange'))
    }, on)
  }
  const expect = async (test) => {
    const end = Date.now() + 10000
    do {
      const s = await state()
      if (s.error) throw Error(s.error)
      if (test(s)) return s
      await w.waitForTimeout(50)
    } while (Date.now() < end)
    const s = await state()
    throw Error(JSON.stringify([s.time, s.playing, s.deviceMissing, s.outputFallback, s.outputInfo]))
  }
  const settings = (patch) => send({ type: 'settings', patch })
  await settings({
    [key]: selected, restoreOutput: true, smoothPause: false,
    effectsOn: true, soundScene: 'cinema', surround: 76, viperEnabled: true, viperBass: 25
  })
  await send({ type: 'play', ids: [id] })
  const start = await expect((s) => s.time > 0.3 && s.playing && (!native || s.outputInfo))
  const current = (s) =>
    s.playing && s.session === start.session && s.prefs[key] === selected && (!native || s.outputInfo)
  const linked = (native ? 'native:' : 'browser:') + selected
  await expect((s) => s.deviceEffects?.current?.id === linked)
  await settings({ viperBassHz: 78 })
  await expect((s) => s.prefs.viperBassHz === 78)
  assert.equal(await w.evaluate((id) => window.light.deviceEffects({ action: 'bind', id }), linked), true)
  await plug(false)
  const lost = await expect(
    (s) => current(s) && s.deviceMissing && !s.deviceEffects.active && s.time > start.time + 0.55
  )
  assert.notEqual(lost.prefs.viperBassHz, 78)
  await plug(true)
  const back = await expect(
    (s) => current(s) && !s.deviceMissing && s.deviceEffects.active === linked && s.time > lost.time + 0.55
  )
  assert.equal(back.prefs.viperBassHz, 78)
  if (!native) assert.deepEqual(await w.evaluate(() => window.sinks.slice(-3)), [selected, '', selected])
  if (native) {
    await w.evaluate(
      ([id, mode]) => window.light.outputEvent('failed', mode + ':' + id),
      [selected, output]
    )
    await expect((s) => s.outputFallback && s.playing && s.time > back.time + 0.2)
    await expect((s) => current(s) && !s.outputFallback && s.time > back.time + 1)
  }
  await send({ type: 'toggle' })
  await expect((s) => !s.playing)
  await plug(false)
  const off = await expect((s) => s.deviceMissing && !s.playing)
  await plug(true)
  const on = await expect((s) => !s.deviceMissing && !s.playing)
  assert.equal(on.prefs[key], selected)
  assert.ok(Math.abs(on.time - off.time) < 0.1)
  await settings({ pauseOnDisconnect: true })
  await send({ type: 'toggle' })
  await expect((s) => s.playing && s.time > on.time + 0.15)
  await plug(false)
  await expect((s) => s.deviceMissing && !s.playing)
  await plug(true)
  await expect((s) => !s.deviceMissing && !s.playing)
  await settings({ restoreOutput: false })
  await plug(false)
  await expect((s) => !s.prefs[key] && !s.playing)
  if (native) {
    // Chromium may republish its groups when unrelated display outputs
    // disappear. Keep a real WASAPI endpoint open through those snapshots.
    await settings({ nativeDevice: '', depth: 'S16LE', pauseOnDisconnect: false })
    const publish = (physical, group, label) => w.evaluate(([deviceId, groupId, label]) => {
      navigator.mediaDevices.enumerateDevices = async () => [
        { kind: 'audiooutput', deviceId: 'default', groupId, label },
        { kind: 'audiooutput', deviceId, groupId, label }
      ]
      navigator.mediaDevices.dispatchEvent(new Event('devicechange'))
    }, [physical, group, label])
    await publish('speakers', 'first', 'Speakers')
    await send({ type: 'play', ids: [id] })
    const playing = await expect(s => s.playing && s.outputInfo && s.time > 1)
    const openings = async () => JSON.parse(await send({ type: 'streamMetrics' })).outputOpenings
    const count = await openings()
    await publish('speakers', 'regrouped', 'Speakers')
    await w.waitForTimeout(1000)
    assert.equal(await openings(), count, 'regrouping the same output reopened WASAPI')
    await publish('speakers', '', 'Speakers')
    await w.waitForTimeout(1000)
    assert.equal(await openings(), count, 'missing group reopened WASAPI')
    await publish('headset', 'other', 'Headset')
    await expect(s => s.outputInfo && s.time > playing.time + 3)
    assert.equal(await openings(), count + 1, 'default output change must restart WASAPI once')
    const metrics = JSON.parse(await send({ type: 'streamMetrics' }))
    assert.equal(metrics.outputReopens.at(-1).reason, 'default')
    assert.equal((await state()).session, playing.session)
    await settings({ language: 'zh' })
    await w.getByRole('button', { name: '设置', exact: true }).first().click()
    await w.locator('.pref-grid nav [data-page="engine"]').click()
    for (const [language, label, reason] of [
      ['zh', '诊断详情', 'WASAPI 重开请求 · 默认输出变化'],
      ['en', 'Diagnostic details', 'WASAPI reopen · Default output changed']
    ]) {
      await settings({ language })
      await w.locator('.engine-diagnostics').getByText(label, { exact: true }).click()
      await w.waitForFunction(text =>
        document.querySelector('.engine-diagnostics textarea')?.value.includes(text), reason)
      const report = await w.locator('.engine-diagnostics textarea').inputValue()
      assert.ok(!report.includes(selected) && !report.includes('Headset'))
    }
    console.log(output, 'PASS stable default, missing group, replacement and private reopen diagnostics')
  }
  console.log(
    output,
    'PASS detach / reconnect, event burst, no session reset, paused restore, pause on loss, opt out',
    [start.time, lost.time, back.time],
    native ? 'WASAPI fallback + resume' : ''
  )
}
