import assert from 'node:assert/strict'

export async function testHiddenTimerExit({ app, w, read, send }) {
  const child = app.process()
  const main = await app.browserWindow(w)
  if ((await read()).playing) await send({ type: 'toggle' })
  assert.equal((await read()).playing, false)
  await send({ type: 'settings', patch: { close: 'hide' } })
  const exit = app.waitForEvent('close', { timeout: 10000 })
  const deadline = Date.now() + 2500
  assert.equal(await send({
    type: 'playbackTools', session: (await read()).session, action: 'sleep', label: 'at-end',
    value: deadline, sleep: { quitAfter: true }
  }), '')
  await send({ type: 'close' })
  assert.equal(await main.evaluate(win => win.isVisible()), false)
  assert.equal(child.exitCode, null)
  await exit
  assert.ok(Date.now() >= deadline)
  assert.equal(child.exitCode, 0)
  console.log('PASS paused and hidden in tray, process exited at the deadline')
}

// Tap the actual master output before Electron's mute switch. Both synthetic
// sources have constant amplitude, so a second deck is observable by frequency.
export function observeTimerOutput() {
  const connect = AudioNode.prototype.connect
  window.timerAudio = []
  AudioNode.prototype.connect = function (dest, ...args) {
    if (this instanceof GainNode && dest instanceof AudioDestinationNode) {
      const context = this.context
      const probe = context.createScriptProcessor(1024, 1, 1)
      probe.onaudioprocess = (e) => {
        const samples = e.inputBuffer.getChannelData(0)
        function tone(hz) {
          let x = 0,
            y = 0
          for (let i = 0; i < samples.length; ++i) {
            const phase = (i * 2 * Math.PI * hz) / context.sampleRate
            const value = samples[i] * (1 - Math.cos((i * 2 * Math.PI) / (samples.length - 1)))
            x += value * Math.sin(phase)
            y += value * Math.cos(phase)
          }
          return Math.hypot(x, y) / samples.length
        }
        window.timerAudio.push([tone(440), tone(3520)])
      }
      connect.call(this, probe)
      connect.call(probe, dest)
    }
    return connect.call(this, dest, ...args)
  }
}

export async function testSleepTimer({ app, w, snap, read, send }) {
  const wait = async (fn, label) => {
    for (let i = 0; i < 90; ++i) {
      const s = await read()
      if (fn(s)) return s
      await w.waitForTimeout(75)
    }
    throw Error('Timer state missing · ' + label)
  }
  const started = (s) => s.playing && s.startedSession === s.session && s.duration > 20
  const tool = async (action, value, label, sleep) =>
    send({ type: 'playbackTools', session: (await read()).session, action, value, label, sleep })
  const set = (value, mode, options) => tool('sleep', value, mode, options)
  const card = w.locator('.sleep-card')
  const click = (name) => card.getByRole('button', { name, exact: true }).click()
  const open = () => w.locator('.dock-card .sleep-badge').click()
  const close = async () => {
    await w.keyboard.press('Escape')
    await card.waitFor({ state: 'hidden' })
  }
  const seek = async (time) => send({ type: 'seek', session: (await read()).session, time })
  const first = await wait(started, 'first track')
  await set(10, undefined, { quitAfter: true })
  const initial = (await read()).tools.timer
  const miniReady = app.waitForEvent('window', { timeout: 7000 })
  await send({ type: 'mini' })
  const mini = await miniReady
  await mini.locator('.mini-strip .sleep-badge').click({ timeout: 7000 })
  await card.waitFor()
  await wait((s) => !s.mini && s.tools.timer === initial, 'same timer from mini')
  if (process.platform === 'win32') {
    await app.evaluate(({ Tray }) => {
      const original = Tray.prototype.setToolTip
      Tray.prototype.setToolTip = function (tip) {
        globalThis.timerTray = this
        Tray.prototype.setToolTip = original
        return original.call(this, tip)
      }
    })
    await send({ type: 'settings', patch: { language: 'en' } })
    await send({ type: 'settings', patch: { language: 'zh' } })
    const popup = app.waitForEvent('window', { timeout: 7000 })
    await app.evaluate(() => globalThis.timerTray.emit('right-click', {}))
    const tray = await popup
    tray.setDefaultTimeout(7000)
    await tray.waitForURL(/#tray$/)
    const plus = tray.getByRole('button', { name: '+5 分钟' })
    await plus.waitFor()
    await snap('timer-tray', tray)
    await Promise.all([
      plus.click(),
      card.getByRole('button', { name: '+5 分钟' }).evaluate((el) => el.click())
    ])
    await wait((s) => s.tools.timer === initial + 600000, 'tray and main extend the same plan')
    await tray.getByRole('button', { name: '取消定时' }).click()
    await tray.keyboard.press('Escape')
  } else await click('取消定时')
  await wait((s) => !s.tools.timer && s.playing, 'cancel exit plan')
  await close()
  await set(Date.now() + 1800, 'at-end')
  await send({ type: 'next' })
  const b = await wait((s) => started(s) && s.current !== first.current, 'next before deadline')
  await wait((s) => s.tools.waitingKey === b.current && !s.nextKey, 'bound to B')
  assert.ok(await w.evaluate(() => window.timerAudio.some(([, b]) => b > 0.002)), 'probe detects B')
  await w.evaluate((session) => window.light.report(session, 'ended'), first.session)
  assert.equal((await read()).tools.waitingKey, b.current)
  await open()
  await click('再听 5 分钟')
  const delayed = await wait((s) => !!s.tools.timer && !s.tools.waitingKey, 'extend wait')
  assert.ok(Math.abs(delayed.tools.timer - Date.now() - 300000) < 3000)
  await card.getByRole('button', { name: '+5 分钟' }).dblclick()
  await wait((s) => s.tools.timer === delayed.tools.timer + 600000, 'two relative extensions')
  await click('修改')
  await click('按曲数')
  await w.keyboard.press('Escape')
  await click('修改')
  assert.equal((await read()).tools.timer, delayed.tools.timer + 600000)
  await click('按曲数')
  await click('2')
  await click('保存修改')
  await wait((s) => s.tools.remainingTracks === 2, 'edit plan')
  await click('取消定时')
  await close()
  await set(1, 'current')
  await send({ type: 'previous' })
  await wait(
    (s) => s.current === first.current && !s.playing && s.tools.sleepResult?.reason === 'skipped',
    'skip pauses'
  )
  await open()
  await card.getByRole('button', { name: /^播放 .*晚风来信/ }).click()
  await close()
  await wait(started, 'resume A')
  await set(1, 'current')
  await send({ type: 'select', id: b.current })
  await wait(
    (s) => started(s) && !s.tools.sleepId && s.tools.sleepResult?.reason === 'changed',
    'explicit playback'
  )
  await send({ type: 'select', id: first.current })
  await wait(started, 'back to A')
  await tool('a', 1)
  await tool('b', 8)
  await w.locator('.dock-card .track-more').click()
  await w.getByRole('menuitem', { name: '定时停止' }).click()
  await click('按曲数')
  await click('保留循环，改用倒计时')
  assert.equal((await read()).tools.b, 8)
  await click('按曲数')
  await click('退出循环并开始')
  await click('取消定时')
  await click('恢复循环')
  await wait((s) => s.tools.a === 1 && s.tools.b === 8, 'restore loop')
  await tool('clearLoop')
  await set(Date.now() + 1400, 'at')
  await click('修改')
  await click('开始新计时')
  await wait((s) => !s.playing && !!s.tools.timer, 'edit after expiration')
  await click('取消定时')
  await close()
  await send({ type: 'toggle' })
  await wait(started, 'resume')
  await set(2, 'tracks')
  await app.evaluate(({ powerMonitor }) => powerMonitor.emit('resume'))
  assert.equal((await read()).tools.remainingTracks, 2)
  await set(1, 'current')
  await app.evaluate(({ powerMonitor }) => powerMonitor.emit('resume'))
  await wait((s) => !s.playing && s.tools.sleepResult?.reason === 'wake', 'wake cancels waiting')
  await send({ type: 'toggle' })
  await wait(started, 'play after wake')
  await send({
    type: 'settings',
    patch: { transition: 'crossfade', crossfadeSeconds: 5, volume: 0.55, mute: false }
  })
  const energy = () => w.evaluate(() => window.timerAudio.slice(-12).reduce((m, f) => Math.max(m, f[0]), 0))
  await w.waitForTimeout(650)
  const full = await energy()
  assert.ok(full > 0.002, 'audio probe is silent')
  await set(Date.now() + 3500, 'at', { fadeSeconds: 15 })
  await w.waitForTimeout(680)
  assert.ok((await energy()) < full * 0.35, 'fade applied to master')
  await send({ type: 'settings', patch: { volume: 0.4 } })
  await set(0, 'extend', { id: (await read()).tools.sleepId })
  await w.waitForTimeout(760)
  assert.ok((await energy()) > full * 0.6, 'extension restored output')
  await set(0)
  assert.equal((await read()).prefs.volume, 0.4)
  await set(Date.now() + 3300, 'at-end', { latest: Date.now() + 11000 })
  await seek(54)
  await wait((s) => s.time >= 54 && !s.nextKey, 'seek blocks scheduled transition')
  await w.evaluate(() => {
    window.timerAudio.length = 0
  })
  await wait((s) => !!s.tools.waitingKey, 'finish current through crossfade')
  const ended = await wait((s) => !s.playing && s.tools.sleepResult?.reason === 'track', 'at natural end')
  assert.equal(ended.current, first.current)
  const audio = await w.evaluate(() => window.timerAudio)
  console.log(
    'master sample blocks',
    audio.length,
    'max',
    [0, 1].map((i) => Math.max(...audio.map((f) => f[i]))),
    '3520Hz detections',
    audio
      .map(([a, b], i) => [i, a, b])
      .filter((v) => v[2] >= 0.001)
      .slice(0, 6)
  )
  assert.ok(
    audio.some(([a]) => a > 0.002) && audio.every(([, b]) => b < 0.001),
    'no second tone before stop'
  )
  await w.evaluate((session) => window.light.report(session, 'ended'), ended.session)
  assert.equal((await read()).session, ended.session)
  await open()
  await click('按曲数')
  await click('退出轻音')
  await w.waitForTimeout(350)
  await snap('timer-quit')
  await click('开始计时')
  await wait((s) => s.tools.quitAfter && s.tools.remainingTracks === 1, 'opt-in exit')
  await close()
  const child = app.process()
  const exit = app.waitForEvent('close', { timeout: 10000 })
  await seek(58)
  await send({ type: 'toggle' })
  await exit
  assert.equal(child.exitCode, 0)
  console.log(
    'PASS timer identity, edit, skip, loop, wake, measured fade, no crossfade leak and clean exit'
  )
}
