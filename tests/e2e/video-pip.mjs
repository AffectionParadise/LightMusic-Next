import assert from 'node:assert/strict'
import { checkControls } from '../helpers/browser-ui.mjs'
import { mkdtempDisposableSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve, join } from 'node:path'
import { _electron as electron } from 'playwright'
import { sample } from '../helpers/hls-sample.mjs'

using temp = mkdtempDisposableSync(join(tmpdir(), 'lm-pip-'))
const shots = resolve('.scratch/runs/video-pip')
mkdirSync(shots, { recursive: true })
sample(temp.path)
const title = '流动的光 · 画中画播放测试'.repeat(3)
const film = join(temp.path, title + '.mp4')
renameSync(join(temp.path, 'sample.mp4'), film)
const captions = join(temp.path, 'sample.srt')
writeFileSync(captions, '1\n00:00:00,000 --> 00:00:06,000\n光在移动，音乐仍在继续。帆船越过河流，灯光照进夜晚。\nThe boat glides across the river as the lights come on along the shore.\n')
const env = { ...process.env, LIGHTMUSIC_TEST_WINDOWS: 'hidden', LIGHTMUSIC_PROFILE: temp.path }
delete env.ELECTRON_RUN_AS_NODE
const scaleArg = process.argv.find(value => /^--force-device-scale-factor=(1|1\.25|1\.5|2)$/.test(value))
let app, w, pipButton
const errors = []
async function launch() {
  app = await electron.launch({ args: [resolve('.'), '--mute-audio', ...(scaleArg ? [scaleArg] : [])], env })
  w = await app.firstWindow()
  w.setDefaultTimeout(8000)
  w.on('pageerror', e => errors.push(e.message))
  pipButton = w.locator('.video-pip-trigger')
}
await launch()
const send = command => w.evaluate(c => window.light.send(c), command)
const state = () => w.evaluate(() => window.light.initial())
const choose = path => app.evaluate(({ dialog }, file) => {
  dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] })
}, path)
const button = (page, name) => page.getByRole('button', { name, exact: true }).first()
let pip
async function open() {
  const next = app.waitForEvent('window', { timeout: 8000 })
  await pipButton.click()
  pip = await next
  pip.setDefaultTimeout(6000)
  pip.on('pageerror', e => errors.push(e.message))
  await pip.locator('.pip-player').waitFor()
  await checkControls(pip, 'picture in picture')
  await pip.waitForFunction(() => document.querySelector('.pip-player > canvas')?.width > 300)
  assert.equal(await pip.evaluate(() => !!window.light || !!window.require), false)
  assert.equal(await pip.locator('audio,video').count(), 0)
}
const resize = (size) => app.evaluate(({ BrowserWindow }, size) => {
  BrowserWindow.getAllWindows().find(win => win.webContents.getURL() === 'about:blank').setContentSize(...size)
}, size)
const geometry = () => app.evaluate(({ BrowserWindow, screen }) => {
  const win = BrowserWindow.getAllWindows().find(win => win.webContents.getURL() === 'about:blank')
  const box = win.getBounds()
  const display = screen.getDisplayMatching(box)
  return { box, area: display.workArea, scale: display.scaleFactor }
})
const move = (x, y) => app.evaluate(({ BrowserWindow }, [x, y]) => {
  BrowserWindow.getAllWindows().find(win => win.webContents.getURL() === 'about:blank').setPosition(x, y)
}, [x, y])
const near = (actual, expected) => assert(Math.abs(actual - expected) <= 2, actual + ' ≠ ' + expected)
// Chromium 的 screenX 含 Windows 隐形调宽边框，改用同屏 Electron 的 DIP 边界与工作区比较。
async function at(x, y) {
  const start = Date.now()
  let box
  do {
    box = (await geometry()).box
    if (Math.abs(box.x - x) <= 1 && Math.abs(box.y - y) <= 1) return box
    await pip.waitForTimeout(30)
  } while (Date.now() - start < 2000)
  assert.fail('Window at ' + box.x + ',' + box.y + ' instead of ' + x + ',' + y)
}
async function aspect(ratio) {
  await pip.waitForFunction(value => Math.abs(innerWidth / value - innerHeight) <= 2, ratio)
  const density = await pip.evaluate(() => {
    const canvas = document.querySelector('.pip-player > canvas')
    return [canvas.width, Math.round(innerWidth * Math.min(2, devicePixelRatio))]
  })
  near(...density)
}
async function titleSettled() {
  await pip.waitForFunction(() => {
    const title = document.querySelector('.pip-heading strong')
    const label = document.querySelector('.pip-metrics')
    return !label.classList.contains('visible') && getComputedStyle(title).opacity === '1' && getComputedStyle(label).opacity === '0'
  })
}
async function checkLayout() {
  const clipped = await pip.locator('.pip-chrome :is(button,input):visible').evaluateAll(nodes =>
    nodes.filter(el => {
      const box = el.getBoundingClientRect()
      return box.left < 0 || box.right > innerWidth + 1 || box.top < 0 || box.bottom > innerHeight + 1
    }).map(el => el.outerHTML.slice(0, 80)))
  assert.deepEqual(clipped, [])
  assert(await pip.locator('.seek-rail').evaluate(rail => rail.clientWidth >= innerWidth * 0.56))
}
async function movingPicture() {
  await pip.waitForFunction(() => {
    const canvas = document.querySelector('.pip-player > canvas')
    const image = canvas.toDataURL()
    if (!window.lastFrame) window.lastFrame = image
    if (window.lastFrame === image) return false
    window.lastFrame = null
    return true
  })
}
try {
  await w.locator('main').waitFor()
  await send({ type: 'settings', patch: { autoCheckUpdates: false, videoHideMs: 0, videoMode: 'repeat', backgroundThrottling: true } })
  await choose(film)
  assert.match(await send({ type: 'files' }), /已添加/)
  await w.locator('[data-track="' + title + '"]').dblclick()
  await w.waitForFunction(() => document.querySelector('.video video')?.currentTime > 0.15)
  await button(w, '暂停').click()
  await w.waitForFunction(() => document.querySelector('.video video').paused)
  await choose(captions)
  await button(w, '加载字幕').click()
  await w.locator('.subtitle').waitFor()
  const start = await state()
  await w.evaluate(() => { window.original = document.querySelector('.video video') })
  const position = () => w.evaluate(() => window.original.currentTime)
  const before = await position()
  assert(await send({ type: 'videoPip', action: 'prepare', id: '61044893-fd46-4fb1-b180-361f7582993e',
    session: start.session + 1, aspect: 1 }))
  assert(await w.evaluate(() => !window.open('about:blank', 'unrequested')))
  await open()
  await aspect(320 / 192)
  const { area, scale } = await geometry()
  console.log('PiP work area', area.width, area.height, 'scale', scale)
  if (scaleArg) assert.equal(await pip.evaluate(() => devicePixelRatio), Number(scaleArg.split('=')[1]))
  assert((await state()).prefs.pipSnap && (await state()).prefs.rememberPip)
  assert.equal(await button(pip, '切换为自由缩放').getAttribute('aria-pressed'), 'true')
  await resize([540, 295])
  await pip.waitForFunction(() => innerWidth >= 538)
  await aspect(320 / 192)
  await move(area.x + 12, area.y + 13)
  await at(area.x, area.y)
  await titleSettled()
  await send({ type: 'settings', patch: { pipSnap: false } })
  await move(area.x + 15, area.y + 10)
  await pip.waitForTimeout(450)
  const unsnapped = (await geometry()).box
  near(unsnapped.x, area.x + 15)
  near(unsnapped.y, area.y + 10)
  await send({ type: 'settings', patch: { pipSnap: true } })
  console.log('PASS video aspect, screen edge and corner snap, opt-out and backing resolution')
  await pip.locator('.subtitle').waitFor()
  await button(pip, '隐藏小窗字幕').click()
  await pip.locator('.subtitle').waitFor({ state: 'detached' })
  await button(pip, '显示小窗字幕').click()
  await pip.locator('.subtitle').waitFor()
  assert(await pip.evaluate(() => !window.open('about:blank', 'denied')))
  assert.equal(await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows().find(win => win.webContents.getURL().endsWith('#main')).webContents.getBackgroundThrottling()), false)
  assert.equal((await state()).session, start.session)
  assert.equal(await position(), before)
  await pip.screenshot({ path: join(shots, 'floating.png') })
  await w.screenshot({ path: join(shots, 'main.png') })
  await checkLayout()
  await button(pip, '静音').hover()
  await pip.getByRole('tooltip').waitFor()
  assert.equal(await pip.getByRole('tooltip').innerText(), '静音')
  await button(pip, '静音').click()
  await pip.getByRole('button', { name: '取消静音' }).waitFor()
  assert((await state()).prefs.mute)
  await button(pip, '取消静音').click()
  const level = pip.getByRole('slider', { name: '音量', exact: true })
  const musicLevel = (await state()).prefs.volume
  assert.equal(await level.inputValue(), '0.6')
  // 聚焦的滑杆保持原生 1% 精度，非范围控件聚焦时窗口快捷键步进五个百分点。
  await level.press('ArrowDown')
  await pip.waitForFunction(() => document.querySelector('.pip-volume input').value === '0.59')
  assert.equal((await state()).prefs.videoVolume, 0.59)
  await level.press('ArrowUp')
  await pip.waitForFunction(() => document.querySelector('.pip-volume input').value === '0.6')
  await button(pip, '静音').press('ArrowDown')
  await pip.waitForFunction(() => document.querySelector('.pip-volume input').value === '0.55')
  assert.equal((await state()).prefs.videoVolume, 0.55)
  await level.dispatchEvent('wheel', { deltaY: -100, bubbles: true })
  await pip.waitForFunction(() => document.querySelector('.pip-volume input').value === '0.6')
  assert.equal((await state()).prefs.videoVolume, 0.6)
  assert.equal((await state()).prefs.volume, musicLevel)
  await button(pip, '裁剪填满').click()
  assert.equal(await button(pip, '完整显示').getAttribute('aria-pressed'), 'true')
  assert.equal(await button(w, '完整显示').count(), 1)
  const rail = pip.getByRole('slider', { name: '播放进度' })
  const bounds = await rail.boundingBox()
  await rail.click({ position: { x: Math.round(bounds.width * 0.49), y: bounds.height / 2 } })
  await w.waitForFunction(() => window.original.currentTime > 2 && window.original.currentTime < 4)
  await button(pip, '播放').click()
  await w.waitForFunction(() => !window.original.paused)
  const moving = await position()
  await w.waitForFunction(x => window.original.currentTime > x + 0.25, moving)
  await movingPicture()
  // 复现 Chromium 暂停隐藏来源，同时保持播放器控制状态不变。下方真实暂停命令仍须生效。
  await w.evaluate(() => window.original.pause())
  await w.waitForFunction(() => !window.original.paused)
  await movingPicture()
  await button(pip, '暂停').click()
  await w.waitForFunction(() => window.original.paused)
  assert.equal((await state()).playing, false)
  console.log('PASS same decoder, session, time, subtitle, mute, fit, seek and transport')
  await button(pip, '切换为自由缩放').click()
  await button(pip, '按视频比例缩放').waitFor()
  // 宽矮窗口中字幕字号随宽度增长，须在标题与进度条之间容纳多行内容。
  await resize([640, 180])
  await pip.waitForFunction(() => Math.abs(innerWidth - 640) <= 2 && innerHeight <= 182)
  await titleSettled()
  const cue = pip.locator('.subtitle[tabindex="0"]')
  await cue.waitFor()
  assert(await cue.evaluate(el => {
    const r = el.getBoundingClientRect()
    return r.top >= document.querySelector('.pip-head button').getBoundingClientRect().bottom &&
      r.bottom < document.querySelector('.pip-foot .progress').getBoundingClientRect().top
  }))
  const previousLevel = (await state()).prefs.videoVolume
  await cue.press('ArrowDown')
  await pip.waitForFunction(() => document.querySelector('.subtitle').scrollTop > 0)
  await cue.press('End')
  await pip.waitForFunction(() => {
    const el = document.querySelector('.subtitle')
    return el.scrollTop + el.clientHeight >= el.scrollHeight - 1
  })
  assert.equal((await state()).prefs.videoVolume, previousLevel)
  await pip.screenshot({path: join(shots, 'caption-end.png')})
  // 阅读期间触发自动隐藏计时，末行和播放控件仍保持原位。
  await send({ type: 'settings', patch: { videoHideMs: 650 } })
  await cue.hover()
  await cue.press('Space')
  await w.waitForFunction(() => !window.original.paused)
  await pip.locator('.pip-player.is-idle').waitFor()
  assert(await cue.evaluate(el => el.scrollTop > 0 && el.scrollTop + el.clientHeight >= el.scrollHeight - 1 &&
    getComputedStyle(document.querySelector('.pip-foot')).pointerEvents !== 'none'))
  await cue.press('Space')
  await w.waitForFunction(() => window.original.paused)
  await send({ type: 'settings', patch: { videoHideMs: 0 } })
  // 中段定位已经验证。交接前回到片头，避免六秒样本在两次窗口切换和自动隐藏期间自然循环。
  await rail.press('Home')
  await w.waitForFunction(() => window.original.paused && !window.original.seeking && window.original.currentTime < 0.2)
  await resize([320, 180])
  await pip.waitForFunction(() => innerWidth < 330)
  await titleSettled()
  await pip.screenshot({ path: join(shots, 'compact.png') })
  await checkLayout()
  assert(await pip.locator('.pip-controls').evaluate(el => el.scrollWidth <= el.clientWidth + 1))
  const heading = pip.locator('.pip-heading strong')
  await heading.hover()
  await pip.getByRole('tooltip').filter({ hasText: title }).waitFor()
  assert.equal(await heading.evaluate(el => el.tabIndex), 0)
  await button(pip, '播放').click()
  await w.waitForFunction(() => !window.original.paused)
  await button(w, '收起播放页').click()
  await w.locator('.video').waitFor({ state: 'detached' })
  await button(w, '退出画中画').waitFor()
  await movingPicture()
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()
    .find(win => win.webContents.getURL().endsWith('#main')).hide())
  await movingPicture()
  await pip.locator('.pip-heading').hover()
  await send({type: 'settings', patch: {videoHideMs: 650}})
  await pip.locator('.pip-player.is-idle').waitFor()
  await pip.waitForFunction(() => getComputedStyle(document.querySelector('.pip-foot')).opacity === '0')
  await pip.mouse.move(165, 90)
  await pip.locator('.pip-player:not(.is-idle)').waitFor()
  await pip.keyboard.press('m')
  await w.waitForFunction(() => window.light.initial().then(s => s.prefs.mute))
  await pip.keyboard.press('m')
  await button(pip, '暂停').click()
  await w.waitForFunction(() => window.original.paused)
  await button(pip, '返回播放器').click()
  await w.locator('.video:not(.pip-away)').waitFor()
  assert(await w.evaluate(() => window.original === document.querySelector('.video video')))
  assert.equal((await state()).session, start.session)
  assert.equal(await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows().find(win => win.webContents.getURL().endsWith('#main')).webContents.getBackgroundThrottling()), true)
  await send({ type: 'settings', patch: { language: 'en', theme: 'day', reduce: true } })
  await w.locator('.video').getByRole('button', { name: 'Fullscreen', exact: true }).click()
  await w.waitForFunction(() => document.fullscreenElement?.matches('.video'))
  await open()
  assert(await w.evaluate(() => !document.fullscreenElement))
  assert.equal(await button(pip, 'Match video aspect ratio').getAttribute('aria-pressed'), 'false')
  assert.equal(await pip.locator('.pip-head').evaluate(el => getComputedStyle(el).transitionDuration), '0s')
  await checkLayout()
  await resize([332, 560])
  await pip.waitForFunction(() => innerHeight >= 550)
  await titleSettled()
  await checkLayout()
  await pip.screenshot({path: join(shots, 'portrait.png')})
  await button(pip, 'Close picture in picture').click()
  await w.locator('.video:not(.pip-away)').waitFor()
  await open()
  await pip.waitForFunction(() => innerHeight >= 550)
  await button(pip, 'Match video aspect ratio').click()
  await aspect(320 / 192)
  // 减少动效时按下 Esc 就会同步关窗。先监听关闭，再检查主窗口焦点，避免向已销毁的窗口发送松键事件。
  const closed = pip.waitForEvent('close')
  await pip.keyboard.down('Escape')
  await closed
  await w.locator('.video:not(.pip-away)').waitFor()
  await w.waitForFunction(() => document.activeElement?.matches('.video-pip-trigger'))
  await open()
  await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows().find(win =>
    win.webContents.getURL() === 'about:blank').close())
  await w.locator('.video:not(.pip-away)').waitFor()
  await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows()
    .find(win => win.webContents.getURL().endsWith('#main')).setContentSize(690, 490))
  await open()
  await button(w, 'Collapse player').click()
  await button(w, 'Exit picture in picture').click()
  await w.locator('.video:not(.pip-away)').waitFor()
  console.log('PASS fullscreen handoff and compact library return')

  // 用项目夜景图验证第二个真实视频会话。
  const bytes = await w.evaluate(async image => {
    const cover = new Image()
    cover.src = 'data:image/jpeg;base64,' + image
    await cover.decode()
    const canvas = document.createElement('canvas')
    canvas.width = 960
    canvas.height = 540
    const context = canvas.getContext('2d')
    const stream = canvas.captureStream(20)
    const recorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp8' })
    const pieces = []
    recorder.ondataavailable = event => pieces.push(event.data)
    const end = new Promise(resolve => { recorder.onstop = resolve })
    recorder.start()
    for (let i = 0; i < 42; i++) {
      context.drawImage(cover, 0, 0, canvas.width, canvas.height)
      context.fillStyle = '#ffffffcc'
      context.fillRect(60 + 20 * i, 160, 2, 2)
      await new Promise(resolve => setTimeout(resolve, 50))
    }
    recorder.stop()
    await end
    stream.getTracks().forEach(t => t.stop())
    return Array.from(new Uint8Array(await new Blob(pieces).arrayBuffer()))
  }, readFileSync('resources/theme/images/night.jpg').toString('base64'))
  const second = join(temp.path, '星河入梦.webm')
  writeFileSync(second, Buffer.from(bytes))
  await choose(second)
  assert.match(await send({ type: 'files' }), /Added|added|已添加/)
  await send({ type: 'settings', patch: { language: 'zh', videoHideMs: 0 } })
  await open()
  await resize([512, 307])
  await pip.waitForFunction(() => innerWidth >= 510)
  await aspect(320 / 192)
  const next = Object.values((await state()).tracks).find(t => t.title === '星河入梦')
  await send({ type: 'play', ids: [next.id], index: 0 })
  await pip.locator('.pip-heading strong').filter({ hasText: '星河入梦' }).waitFor()
  await w.waitForFunction(() => window.original.videoWidth === 960 && window.original.currentTime > 0.1)
  await button(pip, '暂停').click()
  await w.waitForFunction(() => window.original.paused)
  assert.notEqual((await state()).session, start.session)
  await aspect(16 / 9)
  await titleSettled()
  await checkLayout()
  await pip.screenshot({path: join(shots, 'night.png')})
  await move(area.x + 64, area.y + 80)
  const saved = await at(area.x + 64, area.y + 80)
  console.log('Window before restart', saved, await pip.evaluate(() => [innerWidth, innerHeight]))
  await send({ type: 'closeVideo' })
  await w.waitForFunction(() => !document.querySelector('.video'))
  assert.equal(pip.isClosed(), true)
  assert.deepEqual(errors, [])
  console.log('PASS compact layout, browsing, return, repeat opening, closing and cleanup')
  await app.close()
  const onDisk = JSON.parse(readFileSync(join(temp.path, 'library.json'), 'utf8')).bounds.pip
  for (const key of ['x', 'y', 'width', 'height']) near(onDisk.bounds[key], saved[key])
  await launch()
  await w.locator('main').waitFor()
  await send({ type: 'play', ids: [next.id], index: 0 })
  await w.waitForFunction(() => document.querySelector('.video video')?.videoWidth === 960)
  await open()
  await aspect(16 / 9)
  const restored = (await geometry()).box
  for (const key of ['x', 'y', 'width', 'height']) near(restored[key], saved[key])
  // 显示配置事件后可能紧跟系统的短暂位置调整。
  await app.evaluate(({ screen, BrowserWindow }) => {
    const child = BrowserWindow.getAllWindows().find(win => win.webContents.getURL() === 'about:blank')
    screen.emit('display-metrics-changed', {}, screen.getDisplayMatching(child.getBounds()), ['workArea'])
    child.setPosition(200, 210)
  })
  await at(restored.x, restored.y)
  await pip.waitForTimeout(1000)
  const stable = (await geometry()).box
  for (const key of ['x', 'y', 'width', 'height']) near(stable[key], restored[key])
  await send({ type: 'settings', patch: { rememberPip: false } })
  await button(pip, '关闭画中画').click()
  await w.locator('.video:not(.pip-away)').waitFor()
  await open()
  const reset = (await geometry()).box
  near(reset.width, 480)
  assert(reset.x > saved.x && reset.y > saved.y)
  assert.deepEqual(errors, [])
  console.log('PASS restart with saved display, size and position, clearing remembered geometry')
} catch (e) {
  console.error(errors)
  if (!w.isClosed()) console.error(await w.evaluate(() => {
    const source = window.original || document.querySelector('.video video')
    if (!source) return
    const { paused, ended, seeking, readyState, currentTime, duration, videoWidth, videoHeight, isConnected } = source
    return { paused, ended, seeking, readyState, currentTime, duration, videoWidth, videoHeight, isConnected }
  }))
  if (pip && !pip.isClosed()) console.error(await geometry(), await pip.evaluate(() => ({ screenX, screenY, innerWidth, innerHeight })))
  await w.screenshot({ path: join(shots, 'failure-main.png') }).catch(() => {})
  if (pip && !pip.isClosed()) await pip.screenshot({ path: join(shots, 'failure-pip.png') }).catch(() => {})
  throw e
} finally {
  await app.close()
}
