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
  console.log(
    output,
    'PASS detach / reconnect, event burst, no session reset, paused restore, pause on loss, opt out',
    [start.time, lost.time, back.time],
    native ? 'WASAPI fallback + resume' : ''
  )
}
