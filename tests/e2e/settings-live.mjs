import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { _electron as electron } from 'playwright'
import { guideWave } from '../helpers/guide-wave.mjs'

// 每个会话使用独立临时曲库。通过真实控件操作设置，再从主进程和二次启动读取。
const id = 'b'.repeat(64)
const report = {}
let w, app, env, profile
const errors = []
const read = () => w.evaluate(() => window.light.initial())
const prefs = async () => (await read()).prefs
const send = (cmd) => w.evaluate((c) => window.light.send(c), cmd)
const el = (s) => w.locator(s)
const click = (name, scope = w) => scope.getByRole('button', { name, exact: true }).first().click()
const row = (key, scope = w) => scope.locator('[data-pref="' + key + '"]:visible').first()
const box = (key, scope) => row(key, scope).locator('input[type=checkbox]').first()
const slider = (key, scope) => row(key, scope).locator('input[type=range]').first()
const tab = (name) => el('.studio-tabs [data-page=' + name + ']').click()
const group = (i) => el('.viper-nav .segments button').nth(i).click()
const section = async (page) => {
  await el('.pref-grid nav [data-page="' + page + '"]').click()
  await el('.pref-page[data-page="' + page + '"]').waitFor()
}
async function open() {
  app = await electron.launch({ env, args: [resolve('.'), '--mute-audio'] })
  w = await app.firstWindow()
  w.setDefaultTimeout(5000)
  w.on('pageerror', (e) => errors.push(e.message))
  await el('main').waitFor()
}
async function change(key, act, expected, checkDSP = false) {
  const before = (await prefs())[key]
  assert.notEqual(before, undefined, key)
  const dsp = checkDSP ? await w.evaluate(() => window.lastPlan) : null
  await act()
  await w.waitForFunction(
    async ({ key, before }) =>
      JSON.stringify((await window.light.initial()).prefs[key]) !== JSON.stringify(before),
    { key, before }
  )
  const value = (await prefs())[key]
  assert.notDeepEqual(value, before, key)
  if (expected !== undefined) assert.deepEqual(value, expected, key)
  if (checkDSP) {
    await w.waitForFunction((old) => window.lastPlan !== old, dsp)
  }
  report[key] = { value, graph: checkDSP || report[key]?.graph || false }
  console.log('changed', key)
  return value
}
async function toggle(key, scope, graph = false) {
  const input = box(key, scope)
  const before = await input.isChecked()
  assert.equal(before, (await prefs())[key], key)
  await change(key, () => input.click(), !before, graph)
  await w.waitForFunction(
    ([input, target]) => input.checked === target,
    [await input.elementHandle(), !before]
  )
}
async function slide(key, scope, graph = false, direction) {
  const s = slider(key, scope)
  const old = Number(await s.inputValue())
  const [min, max] = await s.evaluate((n) => [Number(n.min), Number(n.max)])
  const target = direction ?? (old >= max ? 'ArrowLeft' : 'ArrowRight')
  const value = await change(key, () => s.press(target), undefined, graph)
  const shown = key === 'miniPosition' ? value / 10 : value
  assert.ok(shown >= min && shown <= max, key)
  await w.waitForFunction(
    ([input, target]) => Number(input.value) === target,
    [await s.elementHandle(), shown]
  )
}
async function choose(key, scope, graph = false) {
  const r = row(key, scope)
  const to = r.locator('button[aria-pressed=false]:enabled').first()
  const title = (await to.innerText()).trim()
  await change(key, () => to.click(), undefined, graph)
  await r.getByRole('button', { name: title, exact: true, pressed: true }).waitFor()
}
async function restart(name, keys) {
  const prior = await prefs()
  for (const key of keys) assert.deepEqual(prior[key], report[key].value, 'changed later: ' + key)
  await app.close()
  await open()
  const after = await prefs()
  const lost = keys.filter((k) => JSON.stringify(after[k]) !== JSON.stringify(prior[k]))
  for (const key of keys) if (!lost.includes(key)) report[key].restart = true
  assert.deepEqual(lost, [], name + ' restart')
  console.log('PASS restart', name, keys.length, keys.join(' '))
}
async function run(name, task, initial = {}) {
  const keys = Object.keys(report)
  profile = mkdtempDisposableSync(join(tmpdir(), 'lightmusic-live-'))
  env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
  if (name === 'desktop') env.LIGHTMUSIC_TEST_TRAY = 'native'
  delete env.ELECTRON_RUN_AS_NODE
  const path = join(profile.path, id + '.wav')
  const duration = name === 'player' ? 610 : 140
  const data = guideWave(duration)
  writeFileSync(path, data)
  writeFileSync(
    join(profile.path, id + '.lrc'),
    '[00:00.00]晚风吹过山岗\n[00:10.00]天际流云\n[00:36.00]星光'
  )
  writeFileSync(
    join(profile.path, 'library.json'),
    JSON.stringify({
      version: 1,
      data: {
        [id]: {
          id,
          path,
          filename: id + '.wav',
          format: 'WAV',
          title: 'Studio',
          artist: 'LightMusic',
          duration,
          qualityChecked: true
        }
      },
      lists: [{ id: 'local', kind: 'local', title: '本地音乐', ids: [id] }],
      queue: [{ key: 'test', id }],
      current: 'test',
      prefs: {
        autoCheckUpdates: false,
        hotSearch: false,
        suggest: false,
        onlineLyrics: false,
        autoResume: false,
        followOS: false,
        reduce: true,
        ...initial
      }
    })
  )
  console.log('RUN', name)
  try {
    await open()
    await task(data)
    const changed = Object.keys(report).filter((k) => !keys.includes(k))
    if (name !== 'connections') await restart(name, changed)
    if (name === 'macUI') await macControlsAfterRestart()
    if (name === 'startup') await verifyStartup()
    if (name === 'player') await verifyPlayer()
    if (name === 'effects') {
      await send({ type: 'play', ids: [id] })
      await click('音效')
      await tab('viper')
      await group(2)
      await el('.viper-ir[data-status=ready]').waitFor()
    }
    if (name === 'lyrics') {
      await send({ type: 'play', ids: [id] })
      await click('打开播放页')
      await w.frameLocator('main > .folia').locator('#stage canvas').first().waitFor()
      await click('播放选项')
      await click('调整分词')
      assert.equal(
        await el('.folia-segmentation-dialog').getByLabel('分词结果，用 / 分隔').inputValue(),
        '晚风/吹过/山岗'
      )
    }
    if (name === 'style') {
      await settings('lyrics')
      await click('样式与参数')
      await el('[data-edit=tune]').click()
      const frame = w.frameLocator('.fx-parameters iframe')
      const button = frame.getByRole('switch', { name: /关键字着色/ })
      assert.equal(await button.isChecked(), false)
      await button.click()
      assert.equal(await frame.getByLabel('着色词语', { exact: true }).inputValue(), '夜空，海，光')
    }
    if (name === 'studio') {
      await send({ type: 'play', ids: [id] })
      await click('音效')
      await tab('viper')
      await group(3)
      await w.getByText('校正已生效').waitFor()
    }
    if (name === 'remote') assert.equal(JSON.parse(await send({ type: 'foliaAiStatus' })).hasKey, false)
    assert.deepEqual(errors, [])
  } finally {
    await app?.close()
    profile.remove()
  }
}
async function effects(data) {
  await w.evaluate(() => {
    // 观察真实音频图连接，不改变音频路径。
    const connect = AudioNode.prototype.connect
    AudioNode.prototype.connect = function (destination, ...args) {
      const result = connect.call(this, destination, ...args)
      if (this instanceof ConvolverNode && destination instanceof GainNode)
        window.irReturn = { convolver: this, wet: destination }
      return result
    }
    const send = MessagePort.prototype.postMessage
    MessagePort.prototype.postMessage = function (value, ...args) {
      if (value && Object.hasOwn(value, 'viper')) window.lastPlan = JSON.stringify(value.viper)
      return send.call(this, value, ...args)
    }
  })
  await send({ type: 'play', ids: [id] })
  await w.waitForFunction(() => window.light.initial().then((s) => s.playing))
  await click('音效')
  await tab('viper')
  const fx = el('.viper-panel')
  const on = (k) => toggle('viper' + k, fx, true)
  const drag = (k, key) => slide('viper' + k, fx, true, key)
  const pick = (k) => choose('viper' + k, fx, true)
  await on('Enabled')
  await group(6)
  await on('Latency')
  await on('Reference')
  await on('Reference')
  await group(0)
  await pick('BassMode')
  await pick('ClarityMode')
  for (const k of ['BassHz', 'Bass', 'Clarity', 'Tube', 'Analog', 'Exciter', 'Trim']) await drag(k)
  await group(1)
  await on('Fet')
  for (const k of [
    'Agc',
    'MaxGain',
    'Target',
    'Dynamic',
    'Ceiling',
    'Threshold',
    'Ratio',
    'Attack',
    'Release'
  ])
    await drag(k)
  await pick('Monitor')
  await group(6)
  for (const k of ['Knee', 'KneeGain', 'Makeup', 'Crest', 'Adapt']) await drag(k)
  for (const k of ['AutoGain', 'AutoKnee', 'AutoAttack', 'AutoRelease']) await on(k)
  await group(2)
  for (const k of ['Field', 'Center', 'MonoBass', 'Surround', 'Delay', 'Crossfeed'])
    await drag(k, k === 'Surround' ? 'End' : undefined)
  await pick('Room')
  const ir = Buffer.from(data.subarray(0, 44 + 192))
  ir.fill(0, 44)
  ir.writeUInt32LE(ir.length - 8, 4)
  ir.writeUInt32LE(ir.length - 44, 40)
  ir.writeInt16LE(15000, 44)
  ir.writeInt16LE(8000, 92)
  await el('.ir-action button:enabled').first().waitFor()
  await change(
    'viperImpulse',
    async () => {
      await el('.viper-ir input[type=file]').setInputFiles({
        name: 'Audit.irs',
        mimeType: 'audio/wav',
        buffer: ir
      })
      await el('.viper-ir[data-status=ready]').waitFor()
    },
    createHash('sha256').update(ir).digest('hex')
  )
  await slide('viperWet', fx)
  await w.waitForFunction(
    (v) =>
      window.irReturn?.convolver.buffer?.length > 0 && Math.abs(window.irReturn.wet.gain.value - v) < 0.001,
    report.viperWet.value / 100
  )
  await group(4)
  await on('Eq')
  await change('viperBands', () => el('.viper-bands input').first().press('End'), undefined, true)
  await group(5)
  await on('Verb')
  for (const k of ['Area', 'RoomWidth', 'Damping', 'Dry', 'ReverbWet', 'Balance']) await drag(k)
  // 打开窗口时跨声道增益可能已存在。
  await w.evaluate(() => {
    window.crossRamps = []
    const ramp = AudioParam.prototype.linearRampToValueAtTime
    AudioParam.prototype.linearRampToValueAtTime = function (value, time) {
      window.crossRamps.push({ param: this, value })
      return ramp.call(this, value, time)
    }
  })
  await slide('viperIrCross', fx)
  await w.waitForFunction(
    (v) => window.crossRamps.some((r) => r.value === v && Math.abs(r.param.value - v) < 0.001),
    report.viperIrCross.value / 100
  )
  await on('Speaker')
  await drag('SpeakerLow')
  await drag('SpeakerHigh')
  assert.equal(Object.keys(report).filter((k) => k.startsWith('viper')).length, 54)
}
async function studio() {
  await w.evaluate(() => {
    const send = MessagePort.prototype.postMessage
    MessagePort.prototype.postMessage = function (value, ...args) {
      if (value && Object.hasOwn(value, 'protectedOutput')) window.lastPlan = JSON.stringify(value.settings)
      if (value?.type === 'ddc') window.lastPlan = JSON.stringify(value.plan)
      return send.call(this, value, ...args)
    }
  })
  await send({ type: 'play', ids: [id] })
  await click('音效')
  await tab('scenes')
  await change('soundScene', () => el('.scene-page [data-scene=cinema]').click(), 'cinema', true)
  for (const k of ['fidelity', 'subBass', 'surround', 'punch']) await slide(k, w, true)
  await tab('acoustics')
  await change('deviceVoice', () => click('入耳式'), 'buds', true)
  await click('创建耳纹')
  const bar = el('.ear-editor input[type=range]')
  await bar.press('End')
  await el('.ear-row button').nth(6).click()
  await bar.press('Home')
  await change('earCurve', () => click('保存耳纹'), [4, 0, 0, 0, 0, 0, -4, 0, 0, 0, 0, 0], true)
  await toggle('earEnabled', w, true)
  await toggle('earEnabled', w, true)
  await tab('space')
  await choose('seatMode', w, true)
  await change('seatPosition', () => el('.seat-grid button').first().click(), 0, true)
  await tab('viper')
  await group(3)
  await el('.ddc-actions button:enabled').first().waitFor()
  await change(
    'ddcId',
    () =>
      el('.ddc-actions input').setInputFiles({
        name: 'Test.vdc',
        mimeType: 'text/plain',
        buffer: Buffer.from('SR_44100:0.07,0,0,0.95,0\nSR_48000:0.07,0,0,0.95,0')
      }),
    undefined,
    true
  )
  await w.getByText('校正已生效').waitFor()
  await toggle('ddcHeadroom', w, true)
  await toggle('ddcEnabled', w, true)
  await toggle('ddcEnabled', w, true)
}
const initialValues = {}

initialValues.startup = { volume: 0.45, mute: true, separateVideoVolume: true, videoVolume: 0.35 }
async function startup() {
  await settings('general')
  await change('volumeMode', () => click('固定', row('volumeMode')), 'fixed')
  await slide('fixedVolume')
}
async function verifyStartup() {
  const p = await prefs()
  assert.deepEqual([p.volume, p.mute, p.videoVolume], [report.fixedVolume.value, false, 0.35])
  await settings('general')
  await change('volumeMode', () => click('静音', row('volumeMode')), 'muted')
  await restart('muted', ['volumeMode'])
  const after = await prefs()
  assert.deepEqual([after.volume, after.mute, after.videoVolume], [p.volume, true, 0.35])
}
initialValues.player = { nativeSmtc: false, savePosition: false, rememberLongMedia: false }
initialValues.video = { videoHideMs: 0, videoMode: 'repeat', separateVideoVolume: true }
async function player() {
  await send({ type: 'play', ids: [id] })
  await w.waitForFunction(() => navigator.mediaSession.metadata?.title === 'Studio')
  const volume = el('footer .volume input[type=range]').first()
  for (let i = 50; i >= 0; i -= 5) {
    await change('volume', () => volume.press('PageDown'), i / 100)
    await w.waitForFunction(
      (v) => Number(document.querySelector('footer .volume input[type=range]').value) === v,
      i / 100
    )
  }
  await change('volume', () => volume.press('PageUp'), 0.05)
  await change('mute', () => click('静音', el('footer')), true)
  await el('footer [aria-label="取消静音"]').first().waitFor()
  await click('列表循环', el('footer'))
  await change('mode', () => el('.popup-menu').getByText('单曲循环', { exact: true }).click(), 101)
  await el('footer [aria-label="单曲循环"]').first().waitFor()
  await el('.dock-card .track-more').click()
  await w.getByRole('menuitem', { name: '播放工具' }).click()
  const tools = el('.playback-tools')
  await tools.locator('nav').getByText('播放偏好', { exact: true }).click()
  await toggle('rememberLongMedia', tools)
  await toggle('privateControls', tools)
  await w.waitForFunction(() => navigator.mediaSession.metadata === null)
  await w.keyboard.press('Escape')
  await send({ type: 'seek', session: (await read()).session, time: 180 })
  await w.waitForFunction(async () => (await window.light.initial()).tools?.notes.position >= 179)
}
async function verifyPlayer() {
  assert.equal(await el('footer .volume input[type=range]').first().inputValue(), '0.05')
  await el('footer [aria-label="取消静音"]').first().waitFor()
  await el('footer [aria-label="单曲循环"]').first().waitFor()
  const state = await read()
  assert.equal(state.prefs.savePosition, false)
  assert.ok(state.time >= 179 && state.time < 190, 'resume long media at 180s, got ' + state.time)
}
async function video() {
  const { sample } = await import('../helpers/hls-sample.mjs')
  sample(profile.path)
  const chooseFile = (path) =>
    app.evaluate(({ dialog }, file) => {
      dialog.showOpenDialog = async () => ({ filePaths: [file], canceled: false })
    }, path)
  await chooseFile(join(profile.path, 'sample.mp4'))
  await send({ type: 'files' })
  await el('[data-track="sample"]').dblclick()
  await w.waitForFunction(() => document.querySelector('.video video')?.currentTime > 0.15)
  await el('.video [data-tip="暂停"]').first().click()
  const prior = (await prefs()).volume
  const v = el('.video .volume input[type=range]').first()
  const n = await change('videoVolume', () => v.press('PageDown'), 0.55)
  assert.equal((await prefs()).volume, prior)
  assert.equal(Number(await v.inputValue()), n)
  const cap = join(profile.path, 'test.srt')
  writeFileSync(cap, '1\n00:00:00,000 --> 00:00:06,000\n字幕测试\n')
  await chooseFile(cap)
  await el('[data-tip*="加载字幕"]').first().click()
  await el('.subtitle').waitFor()
  await el('.movie-settings [data-tip*="播放工具"]').click()
  await toggle('highContrastCaptions')
  await el('.subtitle.strong-captions').waitFor()
}

async function pickOption(key, value) {
  const select = row(key).locator('select').first()
  const target =
    value ??
    (await select.evaluate((s) => [...s.options].find((o) => !o.disabled && o.value !== s.value)?.value))
  assert.ok(target !== undefined, key + ' has no other option')
  await change(key, () => select.selectOption(target))
  assert.equal(await select.inputValue(), target, key)
}
async function settings(page) {
  await click('设置')
  await section(page)
}
async function reorder(key) {
  const container = row(key).locator('..').locator('.action-order')
  const buttons = container.locator('button[data-order]')
  const first = await buttons.first().getAttribute('data-order')
  await change(key, () => buttons.first().press('ArrowRight'))
  assert.equal(await buttons.nth(1).getAttribute('data-order'), first)
}
initialValues.appearance = { wallShortcut: true, cardMode: 'timed', scratchHandle: 'dot' }
async function appearance() {
  const main = await app.browserWindow(w)
  await main.evaluate(win => win.setContentSize(1160, 741))
  const grip = el('.playback-grip')
  const max = await w.evaluate(() => Math.floor(innerHeight / 2))
  assert.ok(max > 100)
  await change('barLift', () => grip.press('End'), max)
  // 越过乐观更新的回退时限，核对显示位置和主进程值。
  await w.waitForTimeout(700)
  assert.equal(await grip.evaluate(b => b.closest('footer').parentElement.style.getPropertyValue('--bar-lift')), max + 'px')
  await settings('appearance')
  await reorder('barLayout')
  for (const k of ['cardSeconds', 'cardX', 'cardY', 'scratchPosition']) await slide(k)
  await toggle('cardInObs')
  await pickOption('wallShortcutKey')
  await choose('wallAction')
  await change('uiFont', () => el('.font-choices button').nth(2).click(), 'mi')
  await w.waitForFunction(() => getComputedStyle(document.body).fontFamily.includes('LM MiSans'))
}
initialValues.rules = { crossLyrics: 'best' }
async function rules() {
  await settings('lyrics')
  for (const [name, value] of [['实时分析', true], ['关闭', false], ['只读缓存', 'cached']]) {
    const analysis = row('foliaAnalysis')
    await change('foliaAnalysis', () => click(name, analysis), value)
    await analysis.getByRole('button', { name, exact: true, pressed: true }).waitFor()
  }
  await reorder('lyricPreference')
  await change('excludedLyrics', () =>
    w
      .getByRole('button', { name: /^允许补查/ })
      .first()
      .click()
  )
  for (const [key, value] of [
    ['lyricKeywords', '星光'],
    ['lyricPattern', '^天际']
  ]) {
    await row(key).locator('input').fill(value)
    await change(key, () => click('应用规则'), value)
  }
  await change('lyricRulesPaused', () => click('显示原文'), true)
  await w.getByRole('button', { name: '显示原文', exact: true, pressed: true }).waitFor()
}
initialValues.mini = { miniNext: true, miniEdge: 'left', islandLyricOnly: true }
async function mini() {
  await settings('mini')
  for (const k of ['miniNextRow', 'miniNextExtra', 'islandLyricAlign']) await choose(k)
  await slide('miniPosition')
  await slide('islandLyricSize')
}
initialValues.mix = { smoothPause: true, fadeStop: true, transition: 'automix', mixSuspend: false }
async function mix() {
  await settings('playback')
  for (const k of ['pauseFadeMs', 'resumeFadeMs', 'stopFadeMs']) await slide(k)
  await change('smartGain', () => click('智能', row('replay')), true)
  await slide('smartTarget')
  await choose('mixStyle')
  for (const k of ['mixMax', 'mixDeviation']) await slide(k)
  await toggle('mixStems')
  await toggle('mixNeural')
  await toggle('mixNeural')
  await toggle('mixNeuralAuto')
  for (const k of ['mixBeatModel', 'mixKeyModel', 'mixVocalModel']) await toggle(k)
  await slide('mixThreads')
  await pickOption('mixMirror', 'https://huggingface.co')
  const adapter = row('mixAdapter').locator('select')
  assert.ok((await adapter.locator('option:enabled').count()) > 1, 'mixAdapter needs a selectable GPU')
  await pickOption('mixAdapter')
  await toggle('mixGpu')
  await toggle('mixSuspend')
}
async function desktop() {
  await settings('desktop')
  for (const k of [
    'nativeSmtc',
    'minimizeToTray',
    'mainCornerCompatibility',
    'hideTaskbarIcon',
    'hideFullscreenButton'
  ])
    await toggle(k)
  for (const k of ['systemMediaCover', 'titlebarSide', 'wallpaperStyle', 'wallpaperIdle', 'close'])
    await choose(k)
  await slide('wallpaperShade')
  await change('wallpaperDisplay', () => el('.pref-page button[aria-label^="使用 "]').first().click())
  await toggle('uiZoomEnabled')
  await change('uiZoomStep', () => click('125%', el('.desk-steps')), 125)
  const zoom = await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()
      .find((b) => b.webContents.getURL().endsWith('#main'))
      .webContents.getZoomFactor()
  )
  assert.ok(Math.abs(zoom - 1.25) < 0.01, String(zoom))
}
initialValues.preferences = { streamCacheLimit: 0, historyDays: 7 }
async function preferences() {
  await settings('storage')
  await el('.storage-memory-status').filter({ hasText: '容量为 0' }).waitFor()
  const stream = el('.storage-memory-limit input')
  await stream.fill('33')
  await change('streamCacheLimit', () => stream.press('Enter'), 33)
  await el('.storage-memory-status').filter({ hasText: '33 MiB' }).waitFor()
  assert.equal((await prefs()).diskCache, false)
  await toggle('memoryReplay')
  await stream.waitFor({ state: 'hidden' })
  const field = row('cacheLimit').locator('input[type=number]')
  await change('cacheLimit', () => field.press('ArrowUp'))
  await section('local')
  const retention = row('historyDays')
  await retention.getByRole('button', { name: '7 天', exact: true, pressed: true }).waitFor()
  await change('historyDays', () => click('30 天', retention), 30)
  await retention.getByRole('button', { name: '30 天', exact: true, pressed: true }).waitFor()
  await section('network')
  const proxy = el('.proxy-address')
  await proxy.fill('http://127.0.0.1:1/path')
  assert.equal(await proxy.getAttribute('aria-invalid'), 'true')
  assert.equal(await proxy.getAttribute('aria-describedby'), await el('.pref-page [role=alert]').getAttribute('id'))
  assert.ok(await w.getByRole('button', { name: '应用代理', exact: true }).isDisabled())
  assert.equal((await prefs()).proxy, '')
  await proxy.fill('http://127.0.0.1:1')
  await el('.pref-page [role=alert]').waitFor({ state: 'hidden' })
  await change('proxy', () => click('应用代理'), 'http://127.0.0.1:1')
  await section('about')
  await choose('updateChannel')
  await section('general')
  await click('固定页面', row('rememberLibraryPage'))
  await pickOption('fixedPage', 'discover')
  await pickOption('fixedSource', 'KG')
  await pickOption('fixedSection')
  await change('language', () => click('English', row('language')), 'en')
  await w.getByRole('navigation', { name: 'Settings categories' }).waitFor()
}
async function developer() {
  await settings('developer')
  await toggle('consoleCapture')
  await toggle('consoleCapture')
  for (const k of ['runtimeLogEnabled', 'memoryMonitor', 'memoryLogEnabled']) await toggle(k)
  for (const k of ['runtimeLogMode', 'memoryLogMode', 'memoryInterval']) await choose(k)
}
async function background() {
  const { sample } = await import('../helpers/hls-sample.mjs')
  sample(profile.path)
  await settings('themes')
  await change('cardMaterial', () => el('.card-choices input:not(:checked)').first().click())
  await choose('cardTint')
  await change('barStyle', () => el('.bar-choices input:not(:checked)').first().click())
  await choose('material')
  await change('coverAccent', () => click('封面', row('coverAccent')), true)
  await change('blendCover', () => click('融合', row('coverAccent')), true)
  await change('appearanceMode', () => click('浅色', row('appearanceMode')))
  await change('followOS', () => click('跟随系统', row('appearanceMode')), true)
  await app.evaluate(
    ({ dialog }, file) => {
      dialog.showOpenDialog = async () => ({ filePaths: [file], canceled: false })
    },
    join(profile.path, 'sample.mp4')
  )
  await click('选择视频', el('.backdrop-file'))
  await el('.backdrop-file').getByText('更换', { exact: true }).waitFor()
  await toggle('videoBackdrop')
  if (!(await prefs()).videoBackdrop) await toggle('videoBackdrop')
  await choose('backdropFit')
  await slide('backdropOpacity')
}

initialValues.downloads = { updateReminder: 'stable:1.2.3:0' }
async function downloads() {
  await settings('downloads')
  for (const [key, maximum, exact] of [['downloadLimit', 1048576, 17003], ['downloadReserve', 102400, 5101]]) {
    const amount = row(key).locator('input[type=number]')
    await amount.fill(String(maximum))
    await change(key, () => amount.press('Enter'), maximum)
    await amount.fill(String(maximum + 1))
    await amount.press('Enter')
    assert.equal(await amount.inputValue(), String(maximum))
    assert.equal((await prefs())[key], maximum)
    await amount.fill(String(exact))
    await change(key, () => amount.press('Enter'), exact)
    assert.equal(await amount.inputValue(), String(exact))
  }
  await click('自定义', row('customTemplate'))
  const field = row('downloadPattern').locator('input')
  await row('customTemplate').getByRole('button', { name: '自定义', exact: true, pressed: true }).waitFor()
  const saved = await field.inputValue()
  assert.ok(saved)
  await field.fill('')
  await field.press('Escape')
  assert.equal(await field.inputValue(), saved)
  assert.ok(await field.evaluate(node => node === document.activeElement))
  for (const invalid of ['{artist}', '{title}/demo']) {
    await field.fill(invalid)
    await field.press('Enter')
    assert.equal(await field.getAttribute('aria-invalid'), 'true')
    assert.equal(await field.getAttribute('aria-describedby'),
      await row('downloadPattern').getByRole('alert').getAttribute('id'))
    assert.equal((await prefs()).downloadPattern, saved)
    await field.press('Escape')
    assert.equal(await field.inputValue(), saved)
    assert.ok(await field.evaluate(node => node === document.activeElement))
    await row('downloadPattern').getByRole('alert').waitFor({ state: 'hidden' })
  }
  const pattern = '{title} · {id}'
  await field.fill(pattern)
  await change('customTemplate', () => field.press('Enter'), pattern)
  await click('标题在前', row('customTemplate'))
  await change('downloadPattern', () => click('自定义', row('customTemplate')), pattern)
  await section('about')
  await change('updateReminder', () => el('.update-tools button').first().click(), '')
  await section('general')
  await change('languageSystem', () => row('language').locator('.segments button').first().click(), true)
}
initialValues.output = { nativeDevice: '{0.0.0.00000000}.{00000001-1000-0001-0001-000000000001}' }
async function output() {
  await settings('output')
  await change('output', () => click('WASAPI 共享', row('output')), 'shared')
  const devices = row('nativeDevice').locator('select')
  await devices.waitFor({ state: 'attached' })
  await pickOption('nativeDevice', '')
  console.log('PASS missing device to system default', await devices.locator('option').count())
}
async function remote() {
  await settings('connections')
  const panel = el('.folia-ai-connection')
  await panel.locator('.folia-ai-heading').click()
  await click('Gemini', panel)
  await panel.getByLabel('兼容服务地址', { exact: true }).fill('https://example.com/v1')
  await panel.getByLabel('模型', { exact: true }).fill('test-model')
  const limit = panel.locator('.folia-ai-limit input')
  await limit.fill('999')
  await limit.press('Tab')
  for (const name of ['启用远程请求', '播放时自动分词', '播放时自动主题'])
    await panel.getByLabel(name).click()
  const expected = {
    foliaAiEnabled: true,
    foliaAiAutoSegmentation: true,
    foliaAiAutoTheme: true,
    foliaAiEndpoint: 'https://example.com/v1',
    foliaAiProvider: 'gemini',
    foliaAiModel: 'test-model',
    foliaAiDailyLimit: 999
  }
  await batch(expected, () => click('保存配置', panel))
  assert.equal(JSON.parse(await send({ type: 'foliaAiStatus' })).hasKey, false)
}
async function batch(expected, act) {
  const before = await prefs()
  await act()
  await w.waitForFunction(async (values) => {
    const p = (await window.light.initial()).prefs
    return Object.entries(values).every(([k, v]) => p[k] === v)
  }, expected)
  for (const [key, value] of Object.entries(expected)) {
    assert.notEqual(before[key], value, key)
    report[key] = { value }
  }
}
async function style() {
  await click('主题与配色')
  await change('theme', () => el('.themes button').nth(1).click(), 'day')
  await w.keyboard.press('Escape')
  await settings('lyrics')
  await click('样式与参数')
  await el('[data-edit=tune]').click()
  const frame = w.frameLocator('.fx-parameters iframe')
  await frame.getByText('雪地', { exact: true }).click()
  await frame.getByText('Folia', { exact: true }).click()
  const words = frame.getByLabel('着色词语', { exact: true })
  await words.fill('夜空，海，光')
  await frame.getByRole('switch', { name: /关键字着色/ }).click()
  await words.waitFor({ state: 'hidden' })
  await batch(
    { tuneCharacter: 'folia', tuneScene: 'snow', tuneKeywords: '夜空，海，光', tuneKeywordColors: false },
    () => click('仅保存')
  )
  await el('[data-edit=sonnet]').click()
  await frame.locator('.exact-readout').first().click()
  const edit = frame.locator('.exact-editor input')
  await edit.fill('73')
  await edit.press('Enter')
  await change('foliaProfiles', () => click('仅保存'))
  assert.equal((await prefs()).foliaProfiles.sonnet.opacity, 0.73)
  await change('style', () => el('[data-style=sonnet]').click(), 'sonnet')
}
initialValues.lyrics = { style: 'sonnet', foliaAutoHide: false }
async function lyrics() {
  await send({ type: 'play', ids: [id] })
  await click('打开播放页')
  await w.frameLocator('main > .folia').locator('#stage canvas').first().waitFor()
  await click('播放选项')
  await click('调整分词')
  const words = el('.folia-segmentation-dialog').getByLabel('分词结果，用 / 分隔')
  await words.fill('晚风/吹过/山岗')
  await change('lyricSegments', () => click('保存分词'))
  assert.deepEqual(Object.values((await prefs()).lyricSegments)[0][0].cuts, [2, 4])
  await el('.folia-segmentation-dialog').waitFor({ state: 'hidden' })
  // 关闭子面板后自动回到播放选项，底栏仍由弹层遮挡。
  await el('.folia-launch[aria-expanded=true]').waitFor({ state: 'attached' })
  await click('生成歌曲主题')
  await change('songThemes', () => click('保存并绑定'))
  assert.ok(Object.hasOwn((await prefs()).songThemes, id))
}

initialValues.connections = { style: 'sonnet' }
async function connections() {
  const { createServer } = await import('node:http')
  const { existsSync } = await import('node:fs')
  const services = []
  const port = async () => {
    const server = createServer((_, res) => {
      res.setHeader('Content-Type', 'application/json')
      res.end(JSON.stringify({ data: { player_support: ['demo'] } }))
    })
    services.push(server)
    await new Promise((ok, fail) => server.once('error', fail).listen(0, '127.0.0.1', ok))
    return server.address().port
  }
  const link = (action) => w.evaluate((a) => window.light.integration(a), action)
  const status = () => link({ type: 'status' })
  const config = async () => (await status()).config
  const changes = {}
  const card = (id) => el('[data-connection="' + id + '"]')
  async function set(key, act, expected) {
    const last = (await config())[key]
    await act()
    await w.waitForFunction(
      async ({ key, last }) => (await window.light.integration({ type: 'status' })).config[key] !== last,
      { key, last }
    )
    const value = (await config())[key]
    if (expected !== undefined) assert.equal(value, expected, key)
    changes[key] = value
    console.log('connection', key)
  }
  const activate = async (key) => set(key, () => card(key).locator('.cx-head input').check(), true)
  const check = async (key, label) =>
    set(key, () => w.getByRole('checkbox', { name: label, exact: true }).click())
  async function number(key, area, label, value) {
    const field = card(area).locator('.cx-number input[aria-label="' + label + '"]')
    await field.fill(String(value))
    await set(key, () => field.press('Enter'), value)
  }
  const active = async (id) =>
    w.waitForFunction(
      async (id) => (await window.light.integration({ type: 'status' })).services[id] === 'active',
      id
    )
  try {
    // 所有端点预留回环地址，禁止接触已有播放器。
    const ports = await Promise.all(Array.from({ length: 10 }, port))
    for (const s of services.slice(0, 6)) await new Promise((ok) => s.close(ok))
    await link({
      type: 'configure',
      patch: {
        obsPort: ports[0],
        lyricsPort: ports[1],
        stagePort: ports[2],
        nowPort: ports[6],
        capPort: ports[7]
      }
    })
    await settings('connections')
    for (const [i, k] of ['obs', 'lyrics', 'stage'].entries()) {
      await activate(k)
      await active(k)
      await number(k + 'Port', k, '本机端口', ports[3 + i])
      await active(k)
    }
    await set('layout', () => click('当前与下一行', card('obs')), 'pair')
    await set('alignment', () => click('左', card('obs')), 'left')
    await set('secondary', () => click('罗马音', card('obs')), 'roman')
    await number('size', 'obs', '字号（像素）', 47)
    await number('delay', 'obs', '补偿延迟（毫秒）', -90)
    await card('obs').locator('button[data-color]').click()
    const hex = w.getByLabel('HEX', { exact: true })
    await hex.fill('#11cc77')
    await set('color', () => hex.press('Enter'))
    for (const [k, label] of Object.entries({
      showSong: '显示曲名与歌手',
      transparent: '透明背景',
      hidePaused: '暂停时隐藏',
      keepMotion: '直播时保持主窗口动画',
      translations: '输出翻译和罗马音',
      words: '保留逐字时间'
    }))
      await check(k, label)
    await set('layout', () => click('Folia', card('obs')), 'folia')
    await set('obsPalette', () => click('独立', card('obs')), 'custom')
    for (const [key, value] of [['obsAccent', '#cc8833'], ['obsBackground', '#223344']]) {
      await card('obs').locator('button[data-color="' + key + '"]').click()
      await hex.fill(value)
      await set(key, () => hex.press('Enter'), value)
    }
    await set('obsPalette', () => click('封面取色', card('obs')), 'cover')
    await check('stagePlayerRead', '允许读取播放器与队列')
    await set('source', () => click('Now Playing', card('stage')), 'now')
    await number('nowPort', 'stage', 'Now Playing', ports[8])
    await set('source', () => click('PlayerCap', card('stage')), 'cap')
    await number('capPort', 'stage', 'PlayerCap', ports[9])
    await w.waitForFunction(async () =>
      (await window.light.integration({ type: 'status' })).players.includes('demo')
    )
    await set('player', () => card('stage').locator('select').selectOption('demo'), 'demo')
    await set('basis', () => click('timestamp', card('stage')), 'timestamp')
    await check('sticky', '保留最后的歌词')
    // 不可用状态无需真实账号或 Discord 客户端。
    assert.equal(process.platform, 'win32', 'Use a Windows test machine with Discord closed')
    for (let i = 0; i < 10; i++)
      assert.ok(!existsSync('\\\\.\\pipe\\discord-ipc-' + i), 'Close Discord on the test machine')
    await card('discord').locator('.cx-head input').check()
    const field = w.getByLabel('Discord 应用 ID', { exact: true })
    await field.fill('invalid')
    assert.ok(await card('discord').getByRole('button', { name: '应用并连接' }).isDisabled())
    const appId = '123456789012345678'
    await field.fill(appId)
    await set('appId', () => click('应用并连接', card('discord')), appId)
    assert.equal((await config()).discord, true)
    changes.discord = true
    await check('shareArtist', '分享歌手')
    await check('shareAlbum', '分享专辑')
    await check('sharePaused', '暂停时保留动态')
    await check('shareCover', '分享公开封面')
    await check('showTime', '显示已播放时间')
    const before = await config()
    assert.deepEqual(changes, before)
    await app.close()
    await open()
    assert.deepEqual(await config(), before, 'connections after restart')
    await active('obs')
    await active('lyrics')
    assert.equal((await fetch('http://127.0.0.1:' + ports[4] + '/v1/lyric')).status, 200)
    await settings('connections')
    assert.equal(await card('obs').locator('.cx-head input').isChecked(), true)
    assert.equal(await card('stage').locator('select').inputValue(), 'demo')
    console.log('PASS connections restart', Object.keys(before).length)
  } finally {
    for (const s of services)
      if (s.listening) {
        s.closeAllConnections()
        s.close()
      }
  }
}

// 在隔离 Windows 测试窗口渲染 macOS 专用控件。只模拟渲染进程看到的平台属性，命令、
// 持久化与重启仍走真实流程。未验证 macOS 原生效果。
async function showMacControls() {
  await app.evaluate(({ BrowserWindow }) => {
    const contents = BrowserWindow.getAllWindows().find((win) =>
      win.webContents.getURL().endsWith('#main')
    ).webContents
    const send = contents.send.bind(contents)
    contents.send = (channel, ...args) => {
      if (channel === 'state' && args[0]?.windowing) {
        const value = args[0]
        args[0] = { ...value, windowing: { ...value.windowing, platform: 'darwin' } }
      }
      return send(channel, ...args)
    }
  })
  await send({ type: 'settings', patch: { reduce: !(await prefs()).reduce } })
  await settings('desktop')
}
async function macUI() {
  await showMacControls()
  for (const k of ['nativeMacFullscreen', 'wallpaperMacDock', 'nativeMacTrafficLights']) await toggle(k)
  await row('titlebarSide').waitFor({ state: 'hidden' })
}
async function macControlsAfterRestart() {
  await showMacControls()
  for (const k of ['nativeMacFullscreen', 'wallpaperMacDock', 'nativeMacTrafficLights'])
    assert.equal(await box(k).isChecked(), report[k].value, k)
  console.log('PASS simulated macOS control state after restart')
}
const tasks = {
  style,
  lyrics,
  studio,
  macUI,
  connections,
  downloads,
  output,
  remote,
  appearance,
  rules,
  mini,
  mix,
  desktop,
  preferences,
  developer,
  background,
  startup,
  player,
  video,
  effects
}
for (const name of process.argv.length > 2 ? process.argv.slice(2) : Object.keys(tasks)) {
  const task = tasks[name]
  assert.ok(task, name)
  await run(name, task, initialValues[name])
}
if (Object.keys(report).length)
  console.log(
    'PASS live settings',
    Object.keys(report).length,
    'DSP plans',
    Object.values(report).filter((x) => x.graph).length
  )
