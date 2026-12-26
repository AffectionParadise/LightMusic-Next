import { _electron as electron } from 'playwright'
import assert from 'node:assert/strict'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { guideWave } from '../helpers/guide-wave.mjs'
import { reserveAudioOutput } from '../helpers/audio-output.mjs'

using profile = mkdtempDisposableSync(join(tmpdir(), 'lightmusic-sync-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const id = 'c'.repeat(64)
const path = join(profile.path, id + '.wav')
writeFileSync(path, guideWave(130))
const other = 'd'.repeat(64),
  otherPath = join(profile.path, other + '.wav')
const scenario = process.argv.find((s) => s.startsWith('--effects='))?.slice(10)
const media = ['network', 'videoQuality', 'downloads', 'toast', 'preload', 'transfer', 'folder'].includes(scenario)
  ? (await import('./settings-effects.mjs')).mediaTracks
  : {}
writeFileSync(otherPath, guideWave(140))
writeFileSync(
  join(profile.path, 'library.json'),
  JSON.stringify({
    version: 1,
    ...(['downloads', 'toast', 'transfer', 'folder'].includes(scenario) && { folder: profile.path }),
    data: {
      ...media,
      [other]: {
        id: other,
        path: otherPath,
        filename: other + '.wav',
        format: 'WAV',
        title: 'Other',
        artist: 'Test',
        duration: 140,
        qualityChecked: true
      },
      [id]: {
        id,
        path,
        filename: id + '.wav',
        format: 'WAV',
        title: 'Sync',
        artist: 'Test',
        duration: 130,
        qualityChecked: true
      }
    },
    lists: [{ id: 'local', kind: 'local', title: '本地音乐', ids: [id, other] }],
    queue: [{ id, key: 'test' }],
    current: 'test',
    prefs: {
      coverAccent: false,
      blendCover: false,
      reduce: true,
      hotSearch: false,
      suggest: false,
      autoCheckUpdates: false,
      onlineLyrics: false,
      autoResume: false,
      playQuality: 999000,
      preferLossless: true
    }
  })
)
let w, app
const errors = []
const read = () => w.evaluate(() => window.light.initial())
const send = (c) => w.evaluate((c) => window.light.send(c), c)
const set = (patch) => send({ type: 'settings', patch })
const el = (s) => w.locator(s)
const press = (key) => w.keyboard.press(key)
const button = (name) => w.getByRole('button', { name, exact: true }).first()
const row = (k) => el('.pref-page [data-pref="' + k + '"]').first()
async function open() {
  app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
  w = await app.firstWindow()
  w.setDefaultTimeout(6500)
  w.on('pageerror', (err) => errors.push(err.message))
  await el('main').waitFor()
}
async function page(name) {
  if (!(await el('.pref-grid nav').isVisible())) await button('设置').click()
  await el('.pref-grid nav [data-page="' + name + '"]').click()
  await el('.pref-page[data-page="' + name + '"]').waitFor()
}
async function close() {
  await press('Escape')
  await el('.pref-grid').waitFor({ state: 'hidden' })
}
async function command(id, search, confirm = true) {
  await press('Control+k')
  const dialog = el('dialog.command-palette')
  await dialog.getByRole('combobox').fill(search)
  const item = dialog.locator('[data-command="' + id + '"]')
  await item.waitFor()
  const text = await item.innerText()
  if (confirm) await item.click()
  else await press('Escape')
  await dialog.waitFor({ state: 'detached' })
  return text
}
function check(p, values) {
  for (const [k, v] of Object.entries(values)) assert.deepEqual(p[k], v, k)
}
const checkPrefs = async (values) => check((await read()).prefs, values)
async function colorState(expected) {
  await page('themes')
  const value = await row('coverAccent').locator('[aria-pressed=true]').first().innerText()
  assert.equal(value.trim(), expected)
  await close()
}
async function graph() {
  await send({ type: 'play', ids: [id] })
  await waitFor((s) => s.playing && s.duration > 120, 'sound')
  await w.evaluate(() => {
    const port = MessagePort.prototype.postMessage
    const ramp = AudioParam.prototype.linearRampToValueAtTime
    const connect = AudioNode.prototype.connect
    const results = (window.observedSound = { ramps: [], lines: [] })
    MessagePort.prototype.postMessage = function (message, ...rest) {
      if (message && typeof message.karaoke === 'number') results.signal = message
      return port.call(this, message, ...rest)
    }
    AudioParam.prototype.linearRampToValueAtTime = function (value, ...rest) {
      results.ramps.push(value)
      return ramp.call(this, value, ...rest)
    }
    AudioNode.prototype.connect = function (node, ...rest) {
      if (this instanceof DelayNode && node instanceof GainNode)
        results.lines.push({ delay: this, returnGain: node })
      return connect.call(this, node, ...rest)
    }
    results.restore = () => {
      MessagePort.prototype.postMessage = port
      AudioParam.prototype.linearRampToValueAtTime = ramp
      AudioNode.prototype.connect = connect
      delete window.observedSound
    }
  })
  try {
    const fx = {
      effectsOn: true,
      stereo: 34,
      karaoke: 24,
      echo: 0.27,
      echoDelay: 470,
      echoFeedback: 39,
      reverb: 21,
      room: 60,
      reverbFeedback: 48,
      threshold: -23,
      ratio: 3.5,
      limiter: true,
      compress: true,
      pan: -0.42,
      high: 340,
      low: 11700,
      parametric: true,
      peaks: [3.25, 0, 0, 0, 0],
      centers: [132, 250, 1000, 4000, 12000],
      widths: [40, 200, 800, 2500, 6000]
    }
    await set(fx)
    await checkPrefs(fx)
    await w.waitForFunction(
      () => window.observedSound.signal?.karaoke === 24 && window.observedSound.lines.length >= 10
    )
    await w.waitForFunction(() =>
      window.observedSound.lines.some((l) => Math.abs(l.returnGain.gain.value - 0.27) < 0.0001)
    )
    const { signal, ramps, lines } = await w.evaluate(() => {
      const { signal, ramps, lines } = window.observedSound
      return { signal, ramps, lines: lines.map((l) => [l.delay.delayTime.value, l.returnGain.gain.value]) }
    })
    check(signal, { karaoke: 24, stereo: 34, threshold: -23, ratio: 3.5, limiter: true })
    for (const value of [340, 11700, -0.42, 132, 3.25, 132 / 40])
      assert.ok(ramps.includes(value), 'missing ramp ' + value)
    for (const [seconds, gain] of [
      [0.47, 0.39],
      [0.47, 0.27],
      [(0.023 * 60) / 45, 0.48],
      [(0.023 * 60) / 45, 21 / 300]
    ]) {
      assert.ok(
        lines.some(([d, g]) => Math.abs(d - seconds) < 1e-5 && Math.abs(g - gain) < 1e-5),
        JSON.stringify({ seconds, gain, lines })
      )
    }
    await w.evaluate(() => {
      window.observedSound.ramps.length = 0
    })
    await set({ mono: true, compress: false })
    await w.waitForFunction(
      () =>
        window.observedSound.signal.ratio === 1 &&
        [0, 1].every((n) => window.observedSound.ramps.includes(n))
    )
    await set({ effectsOn: false })
    await w.waitForFunction(
      () => window.observedSound.signal.karaoke === 0 && !window.observedSound.signal.limiter
    )
    await set({ effectsOn: true })
    await w.waitForFunction(
      () => window.observedSound.signal.karaoke === 24 && window.observedSound.signal.limiter
    )
    console.log('PASS worklet, EQ, mono, pan, filters, delay and reflection gains and master bypass')
  } finally {
    await w.evaluate(() => window.observedSound.restore())
  }
}
async function visual() {
  const prefs = {
    cardMode: 'always',
    cardOnHome: true,
    cardInPlayer: false,
    coverTilt: true,
    coverBounce: true,
    reduce: false,
    followSystemMotion: false,
    immersiveCover: false,
    glassTint: 180,
    barGlass: 2,
    spectrumColor: 'mono',
    corners: 'large',
    fontSize: 31,
    desktopIndependent: true,
    desktopText: '#ffddee',
    desktopAccent: '#aabbcc',
    deskAlign: 'right',
    deskShade: 42,
    deskSize: 36,
    opacity: 76,
    deskBackground: 'clear'
  }
  await set(prefs)
  await checkPrefs(prefs)
  await app.close()
  await open()
  await checkPrefs(prefs)
  await el('main.corners-large:not(.reduce)').waitFor()
  const css = await el('main').evaluate((el) => {
    const s = getComputedStyle(el)
    return ['--size', '--material-tint', '--bar-strength', '--spectrum-mode', '--spectrum', '--fg'].map(
      (k) => s.getPropertyValue(k).trim()
    )
  })
  assert.deepEqual(css.slice(0, 4), ['31px', '18%', '18%', 'mono'])
  assert.equal(css[4], css[5])
  const card = el('.song-card-bounds .song-card')
  await card.waitFor()
  await set({ cardOnHome: false })
  await card.waitFor({ state: 'detached' })
  await set({ cardOnHome: true })
  await card.waitFor()
  await el('.open-cover').first().click()
  const cover = el('.album img.cover').first()
  await cover.waitFor()
  await card.waitFor({ state: 'detached' })
  await set({ cardInPlayer: true })
  await card.waitFor()
  await w.waitForFunction(() => document.querySelector('.album img.cover')?.style.scale === '0.8')
  await set({ coverBounce: false })
  await w.waitForFunction(() => document.querySelector('.album img.cover')?.style.scale === '1')
  const tilt = () =>
    cover.evaluate((el) => {
      const rect = el.getBoundingClientRect()
      el.dispatchEvent(
        new PointerEvent('pointermove', {
          bubbles: true,
          clientX: rect.left + rect.width / 3,
          clientY: rect.top + rect.height / 3
        })
      )
      return el.style.transform
    })
  assert.match(await tilt(), /rotateX/)
  await set({ coverTilt: false })
  await w.waitForFunction(() => !document.querySelector('.album img.cover').style.transform)
  assert.equal(await tilt(), '')
  console.log('PASS restored CSS, independent home and player cards, cover scale and pointer tilt')
  const opened = app.windows().find((win) => win.url().endsWith('#desktop')) || app.waitForEvent('window')
  await send({ type: 'desktop' })
  const desk = await opened
  await desk.waitForURL(/#desktop$/)
  const view = desk.locator('.desk-view[data-align=right]')
  await view.waitFor()
  const style = await view.evaluate((el) =>
    ['--desk-ink', '--desk-accent', '--desk-backing', '--desk-opacity', '--desk-size'].map((k) =>
      el.style.getPropertyValue(k).trim()
    )
  )
  assert.deepEqual(style, ['#ffddee', '#aabbcc', '42%', '0.76', '36px'])
  await set({ desktopIndependent: false, deskAlign: 'left', deskBackground: 'contrast' })
  await desk.locator('.desk-view.contrast[data-align=left]').waitFor()
  assert.equal(
    await desk.locator('.desk-view').evaluate((el) => el.style.getPropertyValue('--desk-ink')),
    ''
  )
  await send({ type: 'desktop' })
  console.log('PASS restored and live desktop colors, backing, opacity, font size and alignment')
}
async function frame() {
  const inspect = () =>
    app.evaluate(({ BrowserWindow }) =>
      Object.fromEntries(
        BrowserWindow.getAllWindows().map((win) => [
          win.webContents.getURL().split('#').at(-1),
          { ...win.getNormalBounds(), shadow: win.hasShadow() }
        ])
      )
    )
  await set({ windowSize: '1040', rememberWindow: true, shadow: false })
  const desktop = app.windows().find((win) => win.url().endsWith('#desktop')) || app.waitForEvent('window')
  await send({ type: 'desktop' })
  await (await desktop).waitForURL(/#desktop$/)
  const first = await inspect()

  await set({ shadow: true })
  const next = await inspect()

  await send({ type: 'desktop' })
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()
      .find((win) => win.webContents.getURL().endsWith('#main'))
      .setSize(965, 590)
  )
  await w.waitForFunction(() => Math.abs(window.innerWidth - 965) <= 1)
  // Programmatic setSize does not deliver the end-of-drag event on Windows.
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()
      .find((win) => win.webContents.getURL().endsWith('#main'))
      .emit('resized')
  )
  const resized = await inspect()

  await app.close()
  await open()
  const restored = await inspect()

  await app.close()
  await open()
  const again = await inspect()
  for (const k of ['width', 'height', 'x', 'y']) {
    assert.ok(Math.abs(restored.main[k] - resized.main[k]) <= 2, k)
    assert.equal(again.main[k], restored.main[k], k)
  }
  await set({ rememberWindow: false })
  await app.close()
  await open()
  const reset = await inspect()

  assert.ok(Math.abs(first.main.width - 1040) <= 1)
  // Electron rounds both window edges independently at fractional DPI.
  assert.ok(Math.abs(resized.main.width - 965) <= 2)
  assert.equal(first.desktop.shadow, false)
  assert.ok(Math.abs(reset.main.width - 1040) <= 2)
  assert.equal(first.main.shadow, false)
  assert.equal(next.main.shadow, true)
  assert.equal(next.desktop.shadow, false)
  console.log('PASS window size, remembered geometry, restoring the preset and desktop shadow exclusion')
}
async function flow() {
  await set({ doubleClick: 'next', autoResume: true, savePosition: true, rememberLongMedia: false })
  await checkPrefs({ doubleClick: 'next' })
  const play = { type: 'play', ids: [other, id], index: 0, doubleClick: true }
  await send(play)
  const sequence = async () => (await read()).queue.map((item) => item.id)
  await waitFor((s) => s.playing && s.duration > 135, 'insert next')
  assert.deepEqual(await sequence(), [id, other])
  await set({ doubleClick: 'source' })
  await send(play)
  assert.deepEqual(await sequence(), [other, id])
  await send({ type: 'seek', session: (await read()).session, time: 47 })
  await waitFor((s) => s.time >= 47 && s.time < 51, 'seek 47')
  await app.close()
  await open()
  await checkPrefs({ doubleClick: 'source', autoResume: true, savePosition: true })
  await waitFor((s) => s.playing && s.time > 47 && s.time < 58, 'auto resume near 47')
  await set({ autoResume: false, savePosition: false })
  await send({ type: 'toggle' })
  await waitFor((s) => !s.playing && s.time > 47, 'pause')
  await app.close()
  await open()
  await checkPrefs({ autoResume: false, savePosition: false })
  const state = await read()
  assert.equal(state.playing, false)
  assert.equal(state.time, 0)
  console.log('PASS double-click queue, startup restore and clearing saved playback position')
}
async function track() {
  await set({ style: 'sonnet', foliaRandom: true, keepEffects: false, effectsOn: true, pan: 0.26 })
  await checkPrefs({ style: 'sonnet', foliaRandom: true, keepEffects: false, pan: 0.26 })
  await send({ type: 'play', ids: [other] })
  await waitFor((s) => s.playing && s.duration > 135, 'second track')
  const next = (await read()).prefs.style
  assert.notEqual(next, 'sonnet')
  await checkPrefs({ pan: 0 })
  await set({ foliaRandom: false, keepEffects: true, pan: -0.28 })
  await send({ type: 'play', ids: [id] })
  await waitFor((s) => s.playing && s.duration === 130, 'first track')
  await checkPrefs({ style: next, pan: -0.28 })
  console.log('PASS random style and per-track effects reset and retention')
}
async function sync() {
  await page('playback')
  const quality = row('playQuality').locator('select')
  await quality.selectOption('128000')
  const selected = (await read()).prefs
  console.log('choice', selected.playQuality, selected.preferLossless)
  await close()
  await command('blendCover', '封面背景混色')
  const color = (await read()).prefs
  console.log('blend', color.coverAccent, color.blendCover)
  check(selected, { playQuality: 128000, preferLossless: false })
  check(color, { coverAccent: true, blendCover: true })
  await colorState('融合')
  await command('coverAccent', '封面取色')
  await checkPrefs({ coverAccent: false, blendCover: false })
  await colorState('主题')
  await command('coverAccent', '封面取色')
  await colorState('封面')
  await command('blendCover', '封面背景混色')
  await command('blendCover', '封面背景混色')
  await colorState('封面')
  await command('preferLossless', '优先无损')
  await command('quality-super', '播放音质偏好')
  await checkPrefs({ playQuality: 320000, preferLossless: false })
  await page('playback')
  assert.equal(await quality.inputValue(), '320000')
  assert.equal(await row('preferLossless').locator('input').isChecked(), false)
  await close()
  await command('resumeVideo', '关闭视频后恢复原曲')
  await page('playback')
  assert.equal(await row('resumeVideo').locator('input').isChecked(), false)
  await close()
  console.log('PASS command and settings consistency')
}

// Exercise in both directions. The menu detail is evaluated on each reopen,
// so a stale captured value or a toggle wired to another field fails here.
const commands = {
  queueKeepOpen: '选歌后保留命令面板',
  keepEffects: '切歌时保留音效',
  mono: '单声道混音',
  limiter: '限幅器',
  compress: '动态压缩',
  fadeStop: '停止时淡出',
  mixRing: '混音过渡圆环',
  mixCard: '混音过渡卡片',
  restoreOutput: '恢复音频输出设备',
  pauseOnDisconnect: '设备断开时暂停',
  resumeVideo: '关闭视频后恢复原曲',
  highContrastCaptions: '高对比度字幕',
  deskCountdown: '桌面歌词倒计时',
  deskTitle: '桌面歌词显示曲名',
  coverBounce: '封面播放缩放',
  coverTilt: '封面指针倾斜',
  showSeekButtons: '显示快进与快退',
  showSongSections: '显示歌曲段落',
  showChorus: '显示副歌',
  showSheetButton: '显示曲谱入口',
  translation: '翻译歌词',
  romaji: '罗马音',
  furigana: '日语注音',
  traditionalLyric: '繁体歌词',
  wordByWord: '逐字高亮',
  simulateLyrics: '模拟逐字',
  onlineLyrics: '在线歌词',
  effectsOn: '启用音效',
  spectrum: '显示频谱',
  spectrumPeak: '显示频谱峰值',
  spectrumGradient: '频谱渐变色',
  adaptiveMix: '按节奏衔接',
  preload: '预读下一首',
  smoothPause: '平滑暂停',
  autoSwitch: '自动换源',
  autoUpgrade: '自动升级音质',
  preferLossless: '优先无损',
  skipFailed: '跳过播放失败曲目',
  shuffleRoundNoRepeat: '随机播放整轮不重复',
  separateVideoVolume: '独立视频音量',
  voiceInputPause: '语音输入时暂停',
  preventDisplaySleep: '播放时防止屏幕休眠',
  immersiveCover: '沉浸式封面',
  reduce: '减少动态效果',
  compact: '紧凑列表',
  powerSave: '省电模式',
  remaining: '显示剩余时间',
  miniTop: '迷你窗口置顶',
  deskTop: '桌面歌词置顶'
}
async function toggles() {
  const prefs = (await read()).prefs
  for (const [key, title] of Object.entries(commands)) {
    const id = key === 'spectrum' ? 'spectrumOn' : key
    const old = prefs[key]
    assert.equal(typeof old, 'boolean', key)
    const first = await command(id, title)
    assert.ok(first.includes(old ? '开 → 关' : '关 → 开'), key + ' initial ' + first)
    await checkPrefs({ [key]: !old })
    const second = await command(id, title)
    assert.ok(second.includes(old ? '关 → 开' : '开 → 关'), key + ' changed ' + second)
    await checkPrefs({ [key]: old })
    console.log('PASS command', key)
  }
}
async function waitFor(test, label) {
  for (let i = 0; i < 90; i++) {
    if (test(await read())) return
    await w.waitForTimeout(45)
  }
  const s = await read()
  console.log(label, s.prefs.volume, s.prefs.mute, s.time, s.playing, s.mini, s.desktop)
  assert.fail(label)
}
async function keys() {
  const bindings = {
    keyToggle: 'Ctrl+Shift+F1',
    keyPrev: 'Ctrl+Shift+F2',
    keyNext: 'Ctrl+Shift+F3',
    keyRewind: 'Ctrl+Shift+F4',
    keyForward: 'Ctrl+Shift+F5',
    keyUp: 'Ctrl+Shift+F6',
    keyDown: 'Ctrl+Shift+F7',
    keyMute: 'Ctrl+Shift+F8',
    keyFull: 'Ctrl+Shift+F9',
    keyDesktop: 'Ctrl+Shift+F10',
    keyMini: 'Ctrl+Shift+F11',
    keyHome: 'Ctrl+Shift+F12'
  }
  const use = async (key, window = w) => window.keyboard.press(bindings[key].replace('Ctrl', 'Control'))
  await set({
    ...bindings,
    volume: 0.45,
    seekStep: 13,
    shortcutsOn: true,
    autoResume: false,
    mode: 102,
    smoothPause: false,
    transition: 'normal'
  })
  await app.close()
  await open()
  await checkPrefs(bindings)
  await use('keyToggle')
  await waitFor((s) => s.playing && s.duration > 120, 'toggle')
  await use('keyToggle')
  await waitFor((s) => !s.playing, 'pause')
  await use('keyForward')
  await waitFor((s) => s.time >= 13 && s.time < 17, 'seek forward')
  await use('keyRewind')
  await waitFor((s) => s.time < 4, 'seek back')
  await use('keyUp')
  await waitFor((s) => s.prefs.volume === 0.5, 'up')
  await use('keyDown')
  await waitFor((s) => s.prefs.volume === 0.45, 'down')
  await use('keyMute')
  await waitFor((s) => s.prefs.mute, 'mute')
  await set({ shortcutsOn: false })
  await use('keyUp')
  await checkPrefs({ volume: 0.45, mute: true })
  await set({ shortcutsOn: true })
  console.log('PASS restored keyboard transport, seek, mute, volume and disabling shortcuts')
  const second = 'd'.repeat(64)
  await send({ type: 'play', ids: [id, second] })
  await waitFor((s) => s.playing && s.queue.length === 2, 'play two')
  const current = (s) => s.queue.find((item) => item.key === s.current)?.id
  await use('keyNext')
  await waitFor((s) => current(s) === second, 'next')
  await use('keyPrev')
  await waitFor((s) => current(s) === id, 'previous')
  await use('keyToggle')
  await waitFor((s) => !s.playing, 'pause again')
  await use('keyDesktop')
  await waitFor((s) => s.desktop, 'desktop')
  await use('keyDesktop')
  await waitFor((s) => !s.desktop, 'desktop close')
  const fullscreen = () =>
    app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()
        .find((w) => w.webContents.getURL().endsWith('#main'))
        .isFullScreen()
    )
  await use('keyFull')
  for (let i = 0; i < 40 && !(await fullscreen()); i++) await w.waitForTimeout(45)
  assert.equal(await fullscreen(), true)
  await use('keyFull')
  for (let i = 0; i < 40 && (await fullscreen()); i++) await w.waitForTimeout(45)
  assert.equal(await fullscreen(), false)
  console.log('PASS restored keyboard queue, desktop lyrics and fullscreen')
  await use('keyMini')
  await waitFor((s) => s.mini, 'mini open')
  for (let i = 0; i < 60 && !app.windows().some((win) => win.url().endsWith('#mini')); i++)
    await w.waitForTimeout(45)
  const mini = app.windows().find((win) => win.url().endsWith('#mini'))
  assert.ok(mini, 'mini window')
  await mini.locator('.mini-strip').waitFor()
  await waitFor((s) => s.mini, 'mini')
  await use('keyHome', mini)
  await waitFor((s) => !s.mini, 'main')
  console.log('PASS restored keyboard mini and main')
}
async function burst() {
  await set({ volume: 0.45, mute: true })
  const bar = el('footer .volume input[type=range]').first()
  await w.waitForFunction(
    () => document.querySelector('footer .volume input[type=range]')?.value === '0.45'
  )
  // Deliver repeated inputs in one renderer turn, before the first IPC reply.
  await bar.evaluate((input) => {
    for (let i = 0; i < 4; i++)
      input.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'PageUp', bubbles: true, cancelable: true, repeat: i > 0 })
      )
  })
  await waitFor((s) => s.prefs.volume === 0.65 && !s.prefs.mute, 'keyboard burst')
  await bar.evaluate((input) => {
    for (let i = 0; i < 3; i++) input.dispatchEvent(new WheelEvent('wheel', { deltaY: 90, bubbles: true }))
  })
  await waitFor((s) => s.prefs.volume === 0.5, 'wheel burst')
  await app.close()
  await open()
  await checkPrefs({ volume: 0.5, mute: false })
  console.log('PASS rapid steps and restart')
}
async function video() {
  const { sample } = await import('../helpers/hls-sample.mjs')
  sample(profile.path)
  const choose = (path) =>
    app.evaluate(({ dialog }, file) => {
      dialog.showOpenDialog = async () => ({ filePaths: [file], canceled: false })
    }, path)
  const subtitles = join(profile.path, 'timing.srt')
  writeFileSync(
    subtitles,
    '1\n00:00:00,000 --> 00:00:02,000\nFirst\n\n2\n00:00:02,000 --> 00:00:06,000\nSecond\n'
  )
  await choose(join(profile.path, 'sample.mp4'))
  await send({ type: 'files' })
  await el('[data-track="sample"]').first().waitFor()
  await set({
    videoHideMs: 0,
    videoMode: 'repeat',
    videoFocus: false,
    videoOnly: false,
    videoRemaining: false,
    remaining: false,
    videoSpeed: 1.25,
    speed: 1,
    subtitleSize: 31,
    subtitleOffset: 0,
    videoSeek: 2,
    seekStep: 13,
    smoothPause: false
  })
  let clip
  for (const resumeVideo of [false, true]) {
    await set({ resumeVideo })
    await send({ type: 'play', ids: [id] })
    await waitFor((s) => s.playing && s.duration > 120, 'music')
    await send({ type: 'seek', session: (await read()).session, time: 37 })
    await waitFor((s) => s.time >= 37 && s.time < 43, 'music seek')
    if (clip) await send({ type: 'play', ids: [clip] })
    else await el('[data-track="sample"]').first().dblclick()
    await w.waitForFunction(() => document.querySelector('.video video')?.currentTime > 0.1)
    await el('.video [data-tip="暂停"]').first().click()
    await waitFor((s) => !s.playing, 'pause video')
    const movie = await read()
    clip = movie.queue.find((entry) => entry.key === movie.current).id
    assert.notEqual(clip, id)
    if (!resumeVideo) {
      assert.equal(await el('.video video').evaluate((v) => v.playbackRate), 1.25)
      const title = el('.video .video-title')
      await title.waitFor()
      await set({ videoOnly: true })
      await title.waitFor({ state: 'hidden' })
      await el('.video [data-icon=videoFocus]').first().click()
      await checkPrefs({ videoFocus: true })
      await el('.video button.time').first().click()
      await checkPrefs({ videoRemaining: true, remaining: false })
      await w.waitForFunction(() => document.querySelector('.video button.time').innerText.startsWith('−'))
      await send({ type: 'seek', session: (await read()).session, time: 0.5 })
      await choose(subtitles)
      await el('[data-tip*="加载字幕"]').first().click()
      await el('.subtitle').filter({ hasText: 'First' }).first().waitFor()
      await w.waitForFunction(() =>
        [...document.querySelectorAll('.subtitle,.subtitle *')].some(
          (e) => getComputedStyle(e).fontSize === '31px'
        )
      )
      await set({ subtitleOffset: 2 })
      await el('.subtitle').filter({ hasText: 'Second' }).first().waitFor()
      await set({ subtitleOffset: 0 })
      await el('.subtitle').filter({ hasText: 'First' }).first().waitFor()
      await press('Control+Alt+ArrowRight')
      await waitFor((s) => Math.abs(s.time - 2.5) < 0.2, 'video seek')
      await el('.subtitle').filter({ hasText: 'Second' }).first().waitFor()
      console.log('PASS independent video rate, metadata, focus, time label, seek and timed captions')
    }
    await send({ type: 'closeVideo' })
    await waitFor(
      (s) =>
        s.queue.find((e) => e.key === s.current)?.id === id &&
        s.time >= 37 &&
        s.time < 50 &&
        s.playing === resumeVideo,
      'close video ' + resumeVideo
    )
  }
  console.log('PASS resume interrupted music and preserve position when disabled')
}
async function layout() {
  const tabs = {
    annualTabEnabled: 'annual',
    recommendTabEnabled: 'hall',
    rankTabEnabled: 'charts',
    playlistTabEnabled: 'playlists',
    albumTabEnabled: 'albums',
    artistTabEnabled: 'artists',
    radioTabEnabled: 'radios',
    mvTabEnabled: 'mvTop',
    userTabEnabled: 'users'
  }
  const nav = (icon) => el('.library aside button.nav [data-icon="' + icon + '"]')
  const flags = Object.fromEntries(
    [...Object.keys(tabs), 'showMotto', 'showTabText', 'showSeekButtons'].map((k) => [k, true])
  )
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()
      .find((b) => b.webContents.getURL().endsWith('#main'))
      .setContentSize(1180, 780)
  )
  await set({ ...flags, compact: false, rememberWindow: true })
  await el('.sidebar-motto').waitFor()
  await page('appearance')
  const turnOff = async (key) => {
    const input = row(key).locator('input[type=checkbox]').first()
    await input.uncheck()
    await checkPrefs({ [key]: false })
  }
  for (const [key, icon] of Object.entries(tabs)) {
    await nav(icon).waitFor({ state: 'attached' })
    await turnOff(key)
    await nav(icon).waitFor({ state: 'detached' })
    console.log('PASS navigation', key)
  }
  await turnOff('showMotto')
  await el('.sidebar-motto').waitFor({ state: 'detached' })
  await turnOff('showTabText')
  await el('.library aside.icons-only').waitFor({ state: 'attached' })
  await turnOff('showSeekButtons')
  await el('footer [data-icon="skipAhead"]').waitFor({ state: 'detached' })
  await row('compact').locator('input[type=checkbox]').first().check()
  await el('[data-density=tight]').first().waitFor({ state: 'attached' })
  await close()
  await app.close()
  await open()
  await el('.library aside.icons-only').waitFor()
  await el('[data-density=tight]').first().waitFor({ state: 'attached' })
  for (const icon of Object.values(tabs)) assert.equal(await nav(icon).count(), 0, icon)
  assert.equal(await el('footer [data-icon="skipAhead"]').count(), 0)
  await set(flags)
  await el('.sidebar-motto').waitFor()
  await el('footer [data-icon="skipAhead"]').first().waitFor()
  for (const icon of Object.values(tabs)) await nav(icon).first().waitFor({ state: 'attached' })
  console.log(
    'PASS sidebar, captions, motto, compact density and seek buttons after restart and re-enabling'
  )
}
const releaseOutput = ['network', 'preload', 'device', 'videoQuality', 'audio', 'curves', 'scenes'].includes(scenario)
  ? await reserveAudioOutput()
  : undefined
try {
  await open()
  if (scenario) {
    const { checkEffects } = await import('./settings-effects.mjs')
    await checkEffects(scenario, {
      get w() { return w },
      get app() { return app },
      restart: async () => {
        await app.close()
        await open()
      },
      id, other, path, profile: profile.path, el, button, read, set, send, waitFor, checkPrefs, page, close, command
    })
  } else if (process.argv.includes('--keys')) await keys()
  else if (process.argv.includes('--burst')) await burst()
  else if (process.argv.includes('--video')) await video()
  else if (process.argv.includes('--graph')) await graph()
  else if (process.argv.includes('--visual')) await visual()
  else if (process.argv.includes('--frame')) await frame()
  else if (process.argv.includes('--flow')) await flow()
  else if (process.argv.includes('--track')) await track()
  else if (process.argv.includes('--layout')) await layout()
  else if (process.argv.includes('--toggles')) await toggles()
  else {
    await sync()
    await app.close()
    await open()
    await checkPrefs({
      coverAccent: true,
      blendCover: false,
      playQuality: 320000,
      preferLossless: false,
      resumeVideo: false
    })
    await colorState('封面')
    await page('playback')
    assert.equal(await row('resumeVideo').locator('input').isChecked(), false)
    await close()

    console.log('PASS cross-entry restart')
  }
  assert.deepEqual(errors, [])
} finally {
  await app?.close()
  releaseOutput?.()
}
