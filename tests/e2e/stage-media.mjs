// Windows 桌面冒烟测试，使用独立资料、静音输出和生成的样本。
import { _electron as electron } from 'playwright'
import { resolve, join } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'

const dir = mkdtempSync(join(tmpdir(), 'light-stage-'))
const gst = resolve('resources/gstreamer')
const run = (args) =>
  execFileSync(join(gst, 'bin/gst-launch-1.0.exe'), ['-q', ...args], {
    cwd: dir,
    windowsHide: true,
    env: {
      ...process.env,
      PATH: join(gst, 'bin') + ';' + process.env.PATH,
      GST_PLUGIN_SYSTEM_PATH: join(gst, 'lib/gstreamer-1.0'),
      GST_PLUGIN_PATH: '',
      GST_REGISTRY_FORK: 'no',
      GST_REGISTRY: join(dir, 'gst.bin')
    }
  })
const id = 'a'.repeat(64)
const movie = join(dir, 'lyrics.mov')
const clip = join(dir, 'video.webm')
const track = join(dir, 'demo.wav')
let app
try {
  run([
    'videotestsrc',
    'num-buffers=48',
    '!',
    'video/x-raw,width=320,height=180,framerate=24/1',
    '!',
    'vp8enc',
    'deadline=1',
    '!',
    'webmmux',
    '!',
    'filesink',
    'location=video.webm'
  ])
  run([
    'audiotestsrc',
    'num-buffers=96',
    'samplesperbuffer=1000',
    '!',
    'audio/x-raw,rate=48000,format=S16LE,channels=1',
    '!',
    'wavenc',
    '!',
    'filesink',
    'location=demo.wav'
  ])
  writeFileSync(join(dir, 'demo.lrc'), '[00:00.00]云影随风\n[00:01.00]晚霞浮光\n')
  writeFileSync(
    join(dir, 'library.json'),
    JSON.stringify({
      version: 1,
      data: {
        [id]: {
          id,
          path: track,
          filename: 'demo.wav',
          format: 'WAV',
          title: 'Demo',
          artist: 'Test',
          duration: 2,
          qualityChecked: true
        }
      },
      lists: [{ id: 'local', kind: 'local', title: '本地音乐', ids: [id] }],
      queue: [{ id, key: 'current' }],
      current: 'current',
      prefs: {
        onlineLyrics: false,
        autoCheckUpdates: false,
        autoResume: false,
        output: 'browser',
        effectsOn: true,
        style: 'normal',
        followSystemMotion: false,
        followOS: false,
        theme: 'default'
      }
    })
  )
  const env = { ...process.env, LIGHTMUSIC_PROFILE: dir }
  delete env.ELECTRON_RUN_AS_NODE
  app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
  const w = await app.firstWindow()
  const errors = []
  w.on('pageerror', (error) => errors.push(error.message))
  const click = (name) => w.getByRole('button', { name, exact: true }).first().click()
  await app.evaluate(
    ({ dialog }, { clip, movie }) => {
      dialog.showSaveDialog = async () => ({ canceled: false, filePath: movie })
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [clip] })
    },
    { clip, movie }
  )
  await w.waitForFunction(async () =>
    (await window.light.initial()).lines.some((line) => line.text === '云影随风')
  )
  const comparison = await w.evaluate(async () => {
    const token = crypto.randomUUID()
    const ok = await window.light.stageProbe(token, true)
    if (!ok) return
    return window.light.stageProbe(token, false)
  })
  assert.ok(comparison && !comparison.failed && comparison.passes > 0)
  console.log('PASS AutoMix analysis worker under benchmark control', comparison)
  await click('音效')
  await w.locator('.studio-tabs [data-page=space]').click()
  await w.locator('[data-pref=seatMode]').getByText('耳机', { exact: true }).click()
  await w.locator('.seat-grid button').nth(7).click()
  await w.keyboard.press('ArrowRight')
  await w.waitForFunction(async () => (await window.light.initial()).prefs.seatPosition === 8)
  await w.locator('[data-pref=seatMode]').getByText('音箱', { exact: true }).click()
  await w.waitForFunction(async () => (await window.light.initial()).prefs.seatMode === 'speakers')
  await w.keyboard.press('Escape')
  await w.locator('.studio').waitFor({ state: 'hidden' })
  console.log('PASS seat map, keyboard focus and monitor selection')
  const reader = w.locator('.playpage .words[data-regular-reader]')
  const veil = () => reader.evaluate(node => getComputedStyle(node, '::before').backgroundImage)
  assert.equal(await w.evaluate(() => window.light.chooseVideoBackdrop(false)), 'ok')
  await click('打开播放页')
  await w.waitForFunction(() => {
    const v = document.querySelector('video.video-backdrop')
    return v?.muted && v.volume === 0 && v.readyState >= 2 && v.videoWidth === 320 && v.paused
  })
  assert.match(await veil(), /^radial-gradient\(/)
  assert.equal(await reader.evaluate(node => getComputedStyle(node, '::before').pointerEvents), 'none')
  await w.evaluate(async () =>
    window.light.send({ type: 'seek', session: (await window.light.initial()).session, time: 0.75 })
  )
  await w.waitForFunction(
    () => Math.abs(document.querySelector('video.video-backdrop')?.currentTime - 0.75) < 0.04
  )
  assert.equal(await w.evaluate(() => window.light.chooseVideoBackdrop(true)), 'ok')
  await w.locator('video.video-backdrop').waitFor({ state: 'detached' })
  assert.equal(await veil(), 'none')
  await w.keyboard.press('Escape')
  await w.locator('header .collapse').waitFor({ state: 'detached' })
  console.log('PASS muted local video, paused seek and removal')
  await click('设置')
  await w.locator('.pref-grid nav [data-page=lyrics]').click()
  await w.locator('.lyric-movie canvas').waitFor()
  await click('从首句开始')
  await click('导出透明视频')
  await w.locator('.movie-actions [role=status]').filter({ hasText: '已保存' }).waitFor()
  run([
    'filesrc',
    'location=lyrics.mov',
    '!',
    'qtdemux',
    '!',
    'avdec_qtrle',
    '!',
    'videoconvert',
    '!',
    'video/x-raw,format=RGBA',
    '!',
    'filesink',
    'location=lyrics.rgba'
  ])
  const data = readFileSync(join(dir, 'lyrics.rgba'))
  const frame = 1280 * 720 * 4
  assert.equal(data.length, frame * 48)
  const partial = (i) =>
    data.subarray(i * frame, (i + 1) * frame).some((v, j) => j % 4 === 3 && v > 0 && v < 255)
  assert.equal(partial(0), false)
  assert.equal(partial(12), true)
  assert.equal(partial(36), true)
  assert.equal(data[frame * 12 + 3], 0)
  assert.equal(data.subarray(frame * 12, frame * 13).equals(data.subarray(frame * 36, frame * 37)), false)
  assert.deepEqual(errors, [])
  console.log('PASS silent lyric movie, 48 frames, changing subtitles and translucent edges')
  if (process.argv.includes('--benchmark')) {
    await w.locator('.pref-grid nav [data-page=graphics]').click()
    const section = w.locator('.graphics-compare')
    await section.getByText('对照混音分析', { exact: true }).click()
    await click('开始对比')
    await section.locator('iframe').waitFor()
    const results = section.locator('.graphics-results')
    await results.waitFor({ timeout: 70000 })
    const text = await results.innerText()
    assert.match(text, /完成分析 [1-9]/)
    const rows = results.locator('.graphics-result')
    const count = await rows.count()
    assert.ok(count > 0)
    assert.equal(await rows.locator('.stage-readings').count(), count)
    assert.equal(await rows.locator('.stage-readings dd').count(), count * 2)
    assert.equal(await results.locator('[data-best=true]').count(), 1)
    assert.deepEqual(errors, [])
    console.log('PASS paired Folia benchmark', text)
  }
} finally {
  await app?.close()
  rmSync(dir, { recursive: true, force: true, maxRetries: 3 })
}
