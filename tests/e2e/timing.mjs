import '../helpers/test-output.mjs'
import { _electron as electron } from 'playwright'
import { resolve, join } from 'node:path'
import { writeFileSync } from 'node:fs'
import { ownApplication, temporaryProfile } from '../helpers/electron-session.mjs'
import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
await using temp = await temporaryProfile('轻音 同步 ')
const dir = temp.path
const packaged = process.argv.includes('--packaged')
const app = await electron.launch({
  args: packaged ? ['--mute-audio'] : [resolve('.'), '--mute-audio'],
  executablePath: packaged
    ? resolve(process.env.PACKAGED_EXE || 'dist/win-unpacked/LightMusic.exe')
    : undefined,
  env: { ...process.env, LIGHTMUSIC_PROFILE: join(dir, 'profile'), LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
})
await using session = ownApplication(app)
{
  const w = await session.firstWindow()
  w.setDefaultTimeout(16000)
  await w.waitForSelector('#audio-system', { state: 'attached' })
  const send = (c) => w.evaluate((c) => window.light.send(c), c)
  const result = { packaged, platform: process.platform, checked: new Date().toISOString() }
  // 通过 Chromium 录制合成音调及同步红蓝变化。测量涵盖编码和界面分析，不观察扬声器。
  const bytes = await w.evaluate(async () => {
    const canvas = document.createElement('canvas')
    canvas.width = 320
    canvas.height = 180
    const ctx = canvas.getContext('2d')
    const audio = new AudioContext()
    await audio.resume()
    const dest = audio.createMediaStreamDestination()
    const osc = audio.createOscillator()
    const gain = audio.createGain()
    gain.gain.value = 0.05
    osc.connect(gain).connect(dest)
    osc.frequency.value = 440
    osc.start()
    const stream = canvas.captureStream(25)
    stream.addTrack(dest.stream.getAudioTracks()[0])
    const recorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp8,opus' })
    const chunks = []
    recorder.ondataavailable = (e) => chunks.push(e.data)
    const ready = new Promise((resolve) => (recorder.onstop = resolve))
    recorder.start()
    for (let i = 0; i < 140; i++) {
      const high = Math.floor(i / 20) % 2
      if (i % 20 === 0) osc.frequency.value = high ? 880 : 440
      ctx.fillStyle = high ? '#0000ff' : '#ff0000'
      ctx.fillRect(0, 0, 320, 180)
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(i, 0, 5, 20)
      await new Promise((resolve) => setTimeout(resolve, 40))
    }
    recorder.stop()
    await ready
    osc.stop()
    stream.getTracks().forEach((t) => t.stop())
    await audio.close()
    return Array.from(new Uint8Array(await new Blob(chunks).arrayBuffer()))
  })
  const film = join(dir, '同步.webm')
  writeFileSync(film, Buffer.from(bytes))
  const files = [film]
  for (const hz of [440, 880]) {
    const path = join(dir, hz + '.wav')
    const n = 44100 * 24,
      b = Buffer.alloc(n * 2 + 44)
    b.write('RIFF')
    b.writeUInt32LE(b.length - 8, 4)
    b.write('WAVEfmt ', 8)
    b.writeUInt32LE(16, 16)
    b.writeUInt16LE(1, 20)
    b.writeUInt16LE(1, 22)
    b.writeUInt32LE(44100, 24)
    b.writeUInt32LE(88200, 28)
    b.writeUInt16LE(2, 32)
    b.writeUInt16LE(16, 34)
    b.write('data', 36)
    b.writeUInt32LE(n * 2, 40)
    for (let i = 0; i < n; i++)
      b.writeInt16LE(Math.round(2500 * Math.sin((i * hz * 2 * Math.PI) / 44100)), 44 + 2 * i)
    writeFileSync(path, b)
    files.push(path)
  }
  await app.evaluate(({ dialog }, paths) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: paths })
  }, files)
  await send({ type: 'files' })
  await w.locator('[data-track="同步"]').dblclick()
  await w.waitForFunction(() => document.querySelector('video')?.currentTime > 0.04)
  result.sync = await w.evaluate(async () => {
    const video = document.querySelector('video')
    const meter = document.querySelector('#audio-system')
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 1
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    const frames = [],
      tones = []
    let previousFrame,
      previousTone,
      count = 0
    const start = performance.now()
    const measured = new Set()
    while (performance.now() - start < 12000 && video.isConnected && !video.ended) {
      await new Promise((resolve) => setTimeout(resolve, 25))
      if (!video.isConnected || video.readyState < 2) continue
      ctx.drawImage(video, 0, 0, 1, 1)
      const [r, , b] = ctx.getImageData(0, 0, 1, 1).data
      count++
      const clock = Math.round(performance.now() - start)
      if (Math.abs(r - b) > 80) {
        const high = b > r
        if (previousFrame !== undefined && previousFrame !== high) frames.push(clock)
        previousFrame = high
      }
      const peak = Number(meter.dataset.peak)
      measured.add(peak)
      if (Math.min(Math.abs(peak - 440), Math.abs(peak - 880)) < 40) {
        const high = peak > 650
        if (previousTone !== undefined && previousTone !== high) tones.push(clock)
        previousTone = high
      }
    }
    return {
      samples: count,
      frequencies: [...measured].slice(0, 12),
      framesMs: frames,
      tonesMs: tones,
      peakAfterFrameMs: tones.slice(0, frames.length).map((t, i) => t - frames[i])
    }
  })
  console.log(result.sync)
  assert.equal(result.sync.framesMs.length, 6)
  assert.equal(result.sync.tonesMs.length, 6)
  await send({ type: 'closeVideo' })
  const ids = await w.evaluate(async () =>
    Object.values((await window.light.initial()).tracks)
      .filter((t) => !t.video)
      .map((t) => t.id)
  )
  const stats = () =>
    app.evaluate(({ app }) => {
      const metrics = app.getAppMetrics()
      return {
        workingSetKiB: metrics.reduce((n, m) => n + m.memory.workingSetSize, 0),
        cpuPercent: Math.round(metrics.reduce((n, m) => n + m.cpu.percentCPUUsage, 0) * 100) / 100
      }
    })
  const peak = () =>
    w.waitForFunction(() => Number(document.querySelector('#audio-system').dataset.peak) > 300)
  await send({ type: 'play', ids })
  await peak()
  result.beforeSkips = await stats()
  const start = Date.now()
  for (let i = 0; i < 20; i++) {
    await send({ type: 'next' })
    await delay(100)
  }
  await peak()
  result.skip20Ms = Date.now() - start
  result.afterSkips = await stats()
  // 隐藏时界面暂停订阅，主进程仍接收同一播放会话的媒体时钟。恢复后界面应追上该时钟。
  const clock = () => w.evaluate(async () => {
    const { session, playing, time } = await window.light.initial()
    const data = document.querySelector('#audio-system').dataset
    return { session, playing, time, ui: Number(data.clock), uiSession: data.session, hidden: document.hidden }
  })
  const current = await clock()
  const samePlayback = sample => {
    assert.equal(sample.session, current.session)
    assert.equal(sample.uiSession, String(current.session))
    assert.ok(sample.playing)
    assert.ok(Number.isFinite(sample.time))
  }
  const setHidden = async (hidden) => {
    const visible = await app.evaluate(({ BrowserWindow }, hide) => {
      const main =
        BrowserWindow.getAllWindows().find((v) => v.webContents.getURL().endsWith('#main')) ||
        BrowserWindow.getAllWindows()[0]
      if (hide) main.hide()
      else main.showInactive()
      return main.isVisible()
    }, hidden)
    assert.equal(visible, !hidden)
    await delay(600)
    return visible
  }
  const observe = async (hidden) => {
    const visible = await setHidden(hidden)
    const begin = await clock()
    samePlayback(begin)
    await stats()
    const samples = []
    const start = Date.now()
    for (let i = 0; i < 4; i++) {
      await delay(750)
      samples.push(await stats())
    }
    const end = await clock()
    samePlayback(end)
    return {
      windowVisible: visible,
      documentHidden: begin.hidden,
      elapsedMs: Date.now() - start,
      uiAdvancedMs: Math.round(1000 * (end.ui - begin.ui)),
      advancedMs: Math.round(1000 * (end.time - begin.time)),
      samples
    }
  }
  result.visible = await observe(false)
  result.hidden = await observe(true)
  await setHidden(false)
  const restored = await clock()
  samePlayback(restored)
  result.restoredDeltaMs = Math.round(1000 * Math.abs(restored.ui - restored.time))
  console.log(JSON.stringify(result))
  assert.ok(result.visible.uiAdvancedMs > 1500)
  assert.ok(result.restoredDeltaMs < 250, '恢复主窗口后界面未追上播放时钟')
  assert.ok(result.visible.advancedMs > 1500 && result.hidden.advancedMs > 1500)
  writeFileSync(
    '.scratch/runs/reports/timing' + (packaged ? '-packaged' : '') + '.json',
    JSON.stringify(result, null, 2) + '\n'
  )
}
