// 文件选择只替换系统对话框的返回值。IPC、解码、编辑器和文件发布都走生产路径。
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { unzipSync } from 'fflate'
import { bundledMediaEnv } from '../../src/main/playback/mediaRuntime.ts'
import { resolve, join } from 'node:path'
import { _electron as electron } from 'playwright'
import { wav } from '../helpers/library-wave.mjs'
import { checkControls } from '../helpers/browser-ui.mjs'
import { checkEditing, exportWithShotOpen } from '../helpers/pv-interaction.mjs'
import { checkRedesign } from '../helpers/pv-redesign.mjs'
import { checkMatrix } from '../helpers/pv-matrix.mjs'
import { checkEndurance, enduranceRounds } from '../helpers/pv-endurance.mjs'
import { checkPvEntry } from '../helpers/pv-entry.mjs'
import { checkPreview, pvActionTimeout } from '../helpers/pv-preview.mjs'
import { recoverPvWindow } from '../helpers/pv-window.mjs'
import { pvTransport } from '../helpers/pv-transport.mjs'
import { diagnosePvFailure, observePvApplication, observePvHost, observePvInput, observePvWindow, preparePvEntry } from '../helpers/pv-lifetime.mjs'
import { pvShutdown } from '../helpers/pv-shutdown.mjs'
import { ownApplication, temporaryProfile } from '../helpers/electron-session.mjs'
import { checkDrop } from '../helpers/pv-drop.mjs'
import { checkClose } from '../helpers/pv-close.mjs'
import { checkLanguage } from '../helpers/pv-language.mjs'
import { checkPublish } from '../helpers/pv-publish.mjs'
import { checkProjectState } from '../helpers/pv-project-state.mjs'
import { checkAppearance, checkWorkspace, settleSurface } from '../helpers/pv-workspace.mjs'
import { checkColorPicker } from '../helpers/color-picker.mjs'

// 先取得资料，按声明的逆序先释放窗口句柄、等共享会话退出，最后再回收临时目录。
await using profile = await temporaryProfile('lightmusic-pv-')
const dir = profile.path
const shots = process.env.LIGHTMUSIC_SHOTS
if (shots) mkdirSync(shots, { recursive: true })
const en = process.argv.includes('--english')
const day = process.argv.includes('--day')
const reduce = process.argv.includes('--reduce') || (day && !process.argv.includes('--animated'))
const t = (zh, english) => en ? english : zh
const ids = ['a'.repeat(64), 'b'.repeat(64)]
const data = {}
for (const [index, id] of ids.entries()) {
  const path = wav(dir, id, index ? 550 : 440)
  data[id] = { id, path, title: 'PV ' + index, artist: 'LightMusic', filename: id + '.wav', duration: 18, format: 'WAV', qualityChecked: true }
}
writeFileSync(join(dir, 'library.json'), JSON.stringify({
  version: 1, data, lists: [{ id: 'local', kind: 'local', title: 'Local', ids }],
  prefs: { language: t('zh', 'en'), output: 'browser', autoResume: false, autoCheckUpdates: false, onlineLyrics: false, hotSearch: false,
    reduce, followOS: false, appearanceMode: day ? 'light' : 'dark',
    ...(day && { theme: 'day', corners: 'small' }) }
}))
const env = { ...process.env, LIGHTMUSIC_PROFILE: dir, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const rounds = enduranceRounds(process.argv.slice(2))
const trace = rounds > 0 || process.argv.includes('--trace-connection')
const wire = pvTransport(trace)
const app = await wire.launch(() => electron.launch({ args: [resolve('.') + '/.', '--mute-audio'], env }))
using shutdown = pvShutdown(wire, trace)
await using appSession = ownApplication(app, shutdown)
wire.mark('setup')
const child = app.process()
child.once('exit', (code, signal) => {
  if (!shutdown.requested || shutdown.premature || code) console.log('启动进程退出', { code, signal, requested: shutdown.requested })
})
await observePvApplication(app, wire, trace)
const w = await appSession.firstWindow()
// 截图、缩放和身份核验共用首窗句柄，退出应用前释放，不随操作轮数积累远端对象。
await using win = await app.browserWindow(w)
if (trace) await observePvWindow(win, w, wire)
w.once('crash', () => console.log('编辑器所在页面意外终止'))
w.once('close', () => {
  shutdown.pageClosed()
  if (shutdown.requested) return
  console.log('测试结束前控制端页面关闭，尚未确认原生窗口状态')
})
w.setDefaultTimeout(pvActionTimeout)
const errors = []
w.on('pageerror', e => { console.log('页面错误', e.message.slice(0, 240)); errors.push(e.message) })
w.on('console', msg => { if (['warning', 'error'].includes(msg.type())) console.log(msg.text().slice(0, 194)) })
const controls = w.frameLocator('.fx-parameters iframe[data-ready]')
const edit = controls.getByRole('button', { name: t('打开编辑器', 'Open editor'), exact: true })
const field = w.locator('.pv-editor iframe')
const status = w.locator('.pv-result')
const decision = w.locator('dialog.decision[open]')
const answer = key => decision.locator('[data-answer="' + key + '"]').click()
const shot = async name => {
  if (!shots) return
  if (name !== 'failure') {
    await settleSurface(w.locator('.pv-top'))
    await settleSurface(w.frameLocator('.pv-editor iframe').locator('#app'))
    if (await decision.count()) await settleSurface(decision)
  }
  const path = join(shots, name + t('-zh', '-en') + (day ? '-light.png' : '-dark.png'))
  if (name.startsWith('zoom-')) {
    const full = await win.evaluate(async b => (await b.webContents.capturePage()).toPNG().toString('base64'))
    writeFileSync(path, Buffer.from(full, 'base64'))
  } else await w.screenshot({ path })
}
async function pick(name) {
  const path = name && join(dir, name)
  await app.evaluate(({ dialog }, filePath) => {
    dialog.showSaveDialog = async () => ({ canceled: !filePath, filePath })
  }, path)
  return path
}
async function waitFile(path) {
  for (let n = 0; n < 300 && !existsSync(path); n++) await w.waitForTimeout(100)
  assert.ok(existsSync(path), await status.textContent())
  return readFileSync(path)
}
function verifyMovie() {
  if (process.platform !== 'win32') return
  const command = resolve('resources/gstreamer/bin/gst-launch-1.0.exe')
  execFileSync(command, [
    '-q', 'filesrc', 'location=demo.mp4', '!', 'qtdemux', 'name=demux',
    'demux.video_0', '!', 'queue', '!', 'decodebin', '!', 'videoconvert', '!', 'videoscale', '!',
    'video/x-raw,width=64,height=36,format=RGBA', '!', 'filesink', 'location=frames.rgba',
    'demux.audio_0', '!', 'queue', '!', 'decodebin', '!', 'audioconvert', '!', 'audioresample', '!',
    'audio/x-raw,format=S16LE,rate=48000,channels=1', '!', 'filesink', 'location=audio.raw'
  ], { cwd: dir, env: bundledMediaEnv(resolve('resources'), dir), windowsHide: true, timeout: 30000 })
  const frames = readFileSync(join(dir, 'frames.rgba'))
  const audio = readFileSync(join(dir, 'audio.raw'))
  const size = 64 * 36 * 4
  console.log('解码帧数与音频采样数', frames.length / size, audio.length / 2)
  assert.equal(frames.length, size * 24)
  assert.ok(!frames.subarray(0, size).equals(frames.subarray(-size)))
  assert.ok(Math.abs(audio.length / 2 - 48000) <= 2048)
  // AAC 补帧中的量化微噪声也可能过零。仅计跨过正负阈值的周期，另验已知测试频率上的能量。
  let crossings = 0, down = false, power = 0, real = 0, imaginary = 0
  for (let i = 0; i < audio.length; i += 2) {
    const sample = audio.readInt16LE(i)
    const phase = Math.PI * i * 440 / 48000
    real += sample * Math.cos(phase)
    imaginary += sample * Math.sin(phase)
    power += sample ** 2
    if (sample < -500) down = true
    if (down && sample > 500) { crossings++; down = false }
  }
  const ratio = (real ** 2 + imaginary ** 2) * 4 / audio.length / power
  console.log('440 Hz 能量占比和有效周期数', ratio, crossings)
  assert.ok(ratio > 0.9)
  assert.ok(crossings > 430 && crossings < 470, String(crossings))
}
async function open(song = 'PV 0', waitForAudio = true) {
  // 主进程换曲与参数页读取该曲的编排分别完成，只有参数页显示本曲后才能打开对应工程。
  await controls.locator('.lm-project-song').filter({ hasText: song }).waitFor()
  await preparePvEntry(edit, trace)
  wire.mark('entry-click')
  await edit.click()
  wire.mark('entry-frame')
  try {
    await field.waitFor()
  } catch (error) {
    return diagnosePvFailure(wire, error, '等待编辑器时的入口与宿主状态',
      () => edit.evaluate(el => ({ button: document.activeElement === el, focused: document.hasFocus() })),
      () => w.evaluate(() => ({
        panel: document.activeElement?.matches('.fx-parameters iframe'), focused: document.hasFocus(),
        modal: !!document.querySelector('dialog:modal'), editor: !!document.querySelector('.pv-editor iframe')
      })))
  }
  await using element = await field.elementHandle()
  const frame = await element.contentFrame()
  // 两次等待可能给出相同的超时信息。沿用各自的时限，只记录实际到达的阶段。
  wire.lifecycle('editor-frame-attached')
  await frame.waitForFunction(() => window.J?.ui?.plan)
  wire.lifecycle('editor-plan-ready')
  if (waitForAudio) {
    await frame.waitForFunction(() => window.J.ui.audio?.buffer)
    wire.lifecycle('editor-audio-ready')
  }
  if (trace) await observePvInput(frame)
  return frame
}
async function testEditor() {
  if (en) await win.evaluate(b => b.setContentSize(734, 564))
  wire.mark('startup-shell')
  try {
    await w.locator('main').waitFor()
  } catch (error) {
    return diagnosePvFailure(wire, error, '首屏超时后读取窗口和文档',
      () => win.evaluate(b => ({ loading: b.webContents.isLoadingMainFrame(), crashed: b.webContents.isCrashed() })),
      () => w.evaluate(() => {
        const main = document.querySelector('main')
        return { ready: document.readyState, mounted: !!main, visible: !!main?.getClientRects().length }
      }))
  }
  wire.mark('startup-lyrics')
  await w.keyboard.press('Escape')
  await w.evaluate(ids => window.light.send({ type: 'play', ids, index: 0 }), ids)
  await w.waitForFunction(async () => {
    const s = await window.light.initial()
    return s.playing && s.lines.length === 7
  })
  await w.evaluate(() => window.light.send({ type: 'toggle' }))
  wire.mark('open-parameters')
  await w.getByRole('button', { name: t('歌词选项', 'Lyric options'), exact: true }).first().click()
  await w.getByRole('menuitem', { name: t('歌词样式', 'Lyric style') }).click()
  if (trace) await observePvHost(w)
  await w.locator('[data-edit="mod:visualizer-kinetic:kinetic"]').click()
  if (process.argv.includes('--entry'))
    return checkPvEntry({ w, controls, edit, field, open, wire })
  if (process.argv.includes('--drop'))
    return checkDrop({ w, pick, waitFile, decision, open: () => open('PV 0', false), answer, field, shot, audio: data[ids[1]].path })
  const frame = await open()
  await appSession.rememberDocument('.pv-editor iframe, .fx-screen iframe')
  wire.mark('editor')
  const el = id => frame.locator('#' + id)
  const info = await frame.evaluate(() => {
    const { audio, project, mode, plan } = window.J.ui
    return [audio.duration, project.title, project.lyrics.split('\n').length, mode, plan.cuts.length,
      window.innerWidth, document.body.scrollWidth, typeof window.VideoEncoder, typeof window.AudioEncoder]
  })
  console.log('音轨与工程', info)
  // 44.1 kHz 单声道输入经随包 GStreamer 重采样后，末帧对应源文件最后一个有效采样点。
  assert.equal(info[0] * 48000, 18 * 48000 - 1)
  assert.deepEqual(info.slice(1, 3), ['PV 0', 7])
  assert.equal(await frame.evaluate(() => window.J.ui.project.res), 1080)
  await w.locator('.pv-top button.primary:enabled').waitFor()
  await shot('editor')
  assert.ok(info[4] > 0 && info[6] <= info[5] + 1)
  const ratio = await el('view').evaluate(c => (c.clientWidth / c.clientHeight) / (c.width / c.height))
  assert.ok(Math.abs(1 - ratio) < 0.01, String(ratio))
  if (rounds)
    return checkEndurance({ app, win, frame, w, shot, en, day, reduce, settle: settleSurface, wire, open, field, edit, status }, rounds)
  if (process.argv.includes('--appearance'))
    return checkAppearance({ frame, w, day, shot })
  if (process.argv.includes('--language'))
    return checkLanguage({ frame, w, app, en, day, shot, settle: settleSurface })
  if (process.argv.includes('--close'))
    return checkClose({ frame, w, open, field, decision, answer })
  if (process.argv.includes('--preview'))
    return checkPreview({ frame, w, field, controls, open, t, reduce, wire })
  if (process.argv.includes('--matrix'))
    return checkMatrix({ app, win, frame, w, shot, en, day, reduce, settle: settleSurface, wire })
  if (process.argv.includes('--publish'))
    return checkPublish({ frame, w, pick, waitFile })
  if (process.argv.includes('--project'))
    return checkProjectState({ frame, w, app, en, shot, pick, waitFile, status, decision, answer })
  if (process.argv.includes('--redesign'))
    return checkRedesign({ frame, w, app, win, en, shot, settle: settleSurface, wire })
  if (process.argv.includes('--editing') || process.argv.includes('--navigation'))
    return checkEditing({ frame, w, app, en, shot, pick, waitFile, status })
  await checkWorkspace({ frame, w, app, day, en, shot, reduce })
  await el('modeEasy').click()
  assert.equal(await el('modeEasy').evaluate(node => getComputedStyle(node).outlineStyle), 'none')
  await w.keyboard.press('Tab')
  assert.ok(await frame.evaluate(() => document.activeElement.matches(':focus-visible') &&
    getComputedStyle(document.activeElement).outlineStyle === 'solid'))
  assert.ok(await el('eGlobalFx').isChecked())
  await el('eExtra').check()
  await el('pRes').selectOption('1080')
  await el('pFps').selectOption('30')
  await el('modePro').click()
  await checkControls(frame, '文字 PV 详细模式')
  const color = frame.locator('#colorRowAccent .pv-swatch').first()
  const value = await color.getAttribute('aria-label')
  await color.click()
  const picker = w.locator('.color-picker')
  await checkColorPicker(picker)
  assert.equal(await color.getAttribute('aria-expanded'), 'true')
  await shot('palette')
  await picker.locator('input[aria-label=HEX]').fill('#123abc')
  await w.keyboard.press('Escape')
  await picker.waitFor({ state: 'detached' })
  await w.waitForFunction(() => document.activeElement === document.querySelector('.pv-editor iframe'))
  await frame.waitForFunction(() => document.activeElement === document.querySelector('#colorRowAccent .pv-swatch'))
  assert.equal(await color.getAttribute('aria-expanded'), 'false')
  assert.equal(await color.getAttribute('aria-label'), value)
  await color.click()
  await picker.locator('input[aria-label=HEX]').fill('#123abc')
  await picker.locator('.color-confirm').click()
  await frame.waitForFunction(() => window.J.ui.project.colors.accent === '#123ABC')
  await el('accentOn').uncheck()
  console.log('控件检查、取色取消与确认通过')
  await frame.locator('[data-tab=tech]').click()
  await frame.locator('[data-pane=tech]').waitFor()
  await checkControls(frame, '文字 PV 手法')
  await frame.locator('[data-tab=fx]').click()
  const seed = await frame.evaluate(() => window.J.ui.project.seed)
  await el('btnSeed').click()
  assert.notEqual(await frame.evaluate(() => window.J.ui.project.seed), seed)
  // 核验随机按钮后固定编排，确保每次比较相同镜头的透明通道。
  await el('seed').fill(String(seed))
  await el('seed').press('Tab')
  assert.equal(await frame.evaluate(() => window.J.ui.project.seed), seed)
  await frame.locator('[data-tab=style]').click()
  await el('btnClearLyrics').click()
  assert.equal(await el('lyrics').inputValue(), '')
  await el('btnUndoEdit').click()
  assert.ok((await el('lyrics').inputValue()).includes('海风'))
  await el('tlIn').click()
  await el('tlOut').click()
  await el('tlFit').click()
  // 播放图标先于音频时钟更新。核对实际走时、时间文字和进度条，暂停后再观察几帧。
  const position = () => frame.evaluate(() => ({
    seconds: window.J.ui.t, duration: window.J.ui.plan.duration,
    text: document.getElementById('timeNow').textContent,
    progress: document.getElementById('scrub').valueAsNumber,
    filled: parseFloat(getComputedStyle(document.getElementById('scrub')).getPropertyValue('--value')) * 100
  }))
  const before = await position()
  await el('btnPlay').click()
  await frame.waitForFunction(() => window.J.ui.playing)
  await frame.waitForFunction(start => window.J.ui.t >= start + 0.2, before.seconds)
  const moving = await position()
  assert.notEqual(moving.text, before.text)
  assert.ok(moving.progress > before.progress && moving.filled > before.filled)
  assert.equal(moving.progress, Math.round(moving.seconds / moving.duration * 10000))
  assert.ok(Math.abs(moving.filled - moving.progress / 100) < .001)
  await el('btnPlay').click()
  await frame.waitForFunction(() => !window.J.ui.playing)
  const paused = await position()
  await frame.evaluate(async () => {
    for (let i = 0; i < 4; i++) await new Promise(resolve => requestAnimationFrame(resolve))
  })
  assert.deepEqual(await position(), paused)
  console.log('预览时钟与进度条同步，暂停后保持位置', before.text, moving.text, paused.text)
  console.log('简易、详细、特效、手法、撤销、时间轴和播放暂停通过')
  const wave = await pick('song.wav')
  await el('pvWav').click()
  const pcm = await waitFile(wave)
  assert.equal(pcm.toString('ascii', 0, 4), 'RIFF')
  assert.ok(pcm.length > 1000000 && pcm.subarray(100, 1000).some(n => n > 0))
  console.log('提取 WAV 通过')
  await frame.locator('[data-tab=out]').click()
  await checkControls(frame, '文字 PV 导出')
  await el('outRes').selectOption('720')
  await el('outFps').selectOption('24')
  await frame.locator('.rngFrom:visible').first().selectOption('0')
  assert.ok(await el('pvLock').isChecked())
  await shot('export')
  const json = await pick('sample.jizura.json')
  await el('btnSave').click()
  const project = JSON.parse(await waitFile(json))
  assert.deepEqual([project.playRes, project.playFps], [1080, 30])
  assert.deepEqual([project.title, project.res, project.fps, project.exportRange], ['PV 0', 720, 24, { from: 0, to: 0 }])
  console.log('工程保存、导出区间通过')
  const movie = await pick('demo.mp4')
  const mp4 = await exportWithShotOpen(frame, async () => {
    await el('btnMP4').click()
    return waitFile(movie)
  })
  console.log('视频', mp4.length, await status.textContent())
  assert.equal(mp4.toString('ascii', 4, 8), 'ftyp')
  assert.ok(mp4.includes('vide') && mp4.includes('soun'))
  await shot('encoded')
  verifyMovie()
  const original = project.lyrics
  const file = async (id, name) => {
    const dest = await pick(name)
    await el(id).click()
    const bytes = await waitFile(dest)
    await frame.waitForFunction(() => !window.J.ui.exporting && !window.J.busy())
    return bytes
  }
  const subtitle = (await file('btnLRC', 'sample.lrc')).toString()
  assert.ok(subtitle.includes('海风') && !subtitle.includes('熟悉'))
  const ae = JSON.parse(await file('btnAE', 'ae.json'))
  // 上游 AE 计划用 cut.line 引用整曲行号，只裁剪镜头和事件，保留整张行表。
  assert.deepEqual([ae.version, ae.lines.length, ae.duration, ae.fps, ae.audioOffset, ae.range],
    [2, 7, 1, 24, 0, { t0: 0, t1: 1 }])
  assert.ok(ae.cuts.length > 0 && ae.cuts.every(cut => cut.line === 0 && cut.start < 1 && cut.end > 0))
  console.log('字幕和 AE 选定范围通过')
  if (!en) {
    for (const id of ['btnPNG', 'btnPNGA', 'btnPNGL']) {
      const zip = await file(id, id + '.zip')
      const images = unzipSync(zip)
      assert.equal(Object.keys(images).length, id === 'btnPNGL' ? 48 : 24)
      for (const image of Object.values(images)) {
        const png = Buffer.from(image)
        assert.equal(png.toString('ascii', 1, 4), 'PNG')
        assert.equal(png.readUInt32BE(16), 1280)
        assert.equal(png.readUInt32BE(20), 720)
      }
      if (id === 'btnPNGL') assert.ok(images['back/jizura_00000.png'] && images['front/jizura_00000.png'])
      if (id === 'btnPNGA') {
        const sample = Object.values(images)[12]
        const transparent = await app.evaluate(({ nativeImage }, data) => {
          const pixels = nativeImage.createFromBuffer(Buffer.from(data, 'base64')).toBitmap()
          let count = 0
          for (let i = 3; i < pixels.length; i += 4) if (!pixels[i]) count++
          return count
        }, Buffer.from(sample).toString('base64'))
        assert.ok(transparent > 0 && transparent < 1280 * 720, String(transparent))
        console.log('第 13 帧全透明像素', transparent)
      }
      console.log('图像序列', id, zip.length, Object.keys(images).length)
    }
    await pick(null)
    const quick = w.locator('.pv-top .primary')
    writeFileSync(join(dir, 'PV 0_L01.mp4'), '旧文件')
    await quick.click()
    const auto = await waitFile(join(dir, 'PV 0_L01 (1).mp4'))
    assert.equal(readFileSync(join(dir, 'PV 0_L01.mp4'), 'utf8'), '旧文件')
    assert.ok(auto.includes('ftyp'))
    console.log('一键导出通过')
    await pick('demo.mp4')
    await frame.locator('.rngFrom:visible').first().selectOption('-1')
    await el('btnMP4').click()
    await frame.waitForFunction(() => window.J.ui.exporting && document.querySelector('.exp-bar').style.width !== '0%')
    await frame.locator('.exp-cancel:visible').first().click()
    await frame.waitForFunction(() => !window.J.ui.exporting)
    assert.ok(readFileSync(movie).equals(mp4))
    assert.ok(!readdirSync(dir).some(x => x.endsWith('.part')))
    await el('btnMP4').click()
    await w.locator('.pv-top button:not(.primary).pill').click()
    await decision.waitFor()
    await answer('confirm')
    await frame.waitForFunction(() => !window.J.ui.exporting)
    assert.ok(readFileSync(movie).equals(mp4))
    assert.ok(!readdirSync(dir).some(x => x.endsWith('.part')))
    assert.equal(await frame.locator('.exp-cancel:visible').count(), 0)
    console.log('中途取消保留旧文件通过')
  }
  await el('lyrics').fill('测试修改')
  await el('fileProject').setInputFiles({ name: 'broken.json', mimeType: 'application/json', buffer: Buffer.from('{}') })
  await frame.getByText(t('无法打开项目', 'Unable to open project'), { exact: true }).waitFor()
  assert.equal(await el('lyrics').inputValue(), '测试修改')
  await el('fileProject').setInputFiles(json)
  await frame.waitForFunction(v => window.J.ui.project.lyrics === v, original)
  assert.equal(await el('lyrics').inputValue(), original)
  console.log('拒绝错误工程、恢复有效工程通过')
  const newText = '时间轴测试'
  for (const [name, text] of [
    ['one.srt', '1\n00:00:00,000 --> 00:00:01,000\n第一行\n'],
    ['two.vtt', 'WEBVTT\n\n00:00:00.000 --> 00:00:01.000\n第二行\n'],
    ['three.lrc', '[00:00.00]' + newText]
  ]) {
    await el('fileLrc').setInputFiles({ name, mimeType: 'text/plain', buffer: Buffer.from(text) })
    await answer('confirm')
    await frame.waitForFunction(token => window.J.ui.project.lyrics.includes(token), text.trim().split('\n').at(-1))
  }
  await el('lyrics').fill('[00:00.00]' + newText + '\n[00:01.00]第二行')
  await el('songTitle').fill('PV draft')
  await el('songTitle').press('Tab')
  wire.mark('escape-return')
  await w.keyboard.press('Escape')
  // 返回通知等预览重建后才发出。保留原两帧稳定性检查，且要求焦点同时属于宿主和参数文档。
  await Promise.all([
    field.waitFor({ state: 'detached' }),
    w.locator('.fx-screen iframe[data-stage-state=ready]').waitFor()
  ])
  await controls.locator('body').evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))))
  assert.ok(await w.locator('.fx-parameters iframe').evaluate(el => document.hasFocus() && document.activeElement === el))
  assert.ok(await edit.evaluate(el => document.hasFocus() && document.activeElement === el))
  const again = await open()
  assert.deepEqual(await again.evaluate(() => {
    const p = window.J.ui.project
    return [p.title, p.playRes, p.playFps, p.res, p.fps, p.exportRange, p.lyrics]
  }), ['PV draft', 1080, 30, 720, 24, null, '[00:00.00]' + newText + '\n[00:01.00]第二行'])
  await again.locator('#modePro').click()
  await again.locator('[data-tab=style]').click()
  await again.locator('#colorOn').uncheck()
  await again.locator('#accentOn').check()
  assert.equal(await again.evaluate(() => window.J.ui.project.colors.accent), '#123ABC')
  await w.locator('.pv-top button').first().click()
  await field.waitFor({ state: 'detached' })
  // 从真实预览的排版入口读取工程。确认完整编辑器只开启强调色时，快速编排也保留该选择和独立歌词。
  const surface = await (await w.locator('.fx-screen iframe').elementHandle()).contentFrame()
  const stage = child => child.parentFrame() === surface && child.url() === 'about:srcdoc'
  const live = surface.childFrames().find(stage) ?? await w.waitForEvent('framenavigated', stage)
  await live.locator('canvas').first().waitFor()
  const detached = child => {
    if (child === live || child === surface) console.log('预览验证期间卸载', child === live ? '排版帧' : '宿主帧')
  }
  w.on('framedetached', detached)
  await live.evaluate(() => {
    const plan = window.J.plan
    window.J.plan = function (...args) {
      const result = plan.apply(this, args)
      window.drawn = args[0]
      return result
    }
  })
  await controls.getByRole('button', { name: t('一键生成', 'Generate'), exact: true }).click()
  await live.waitForFunction(seed => window.drawn?.seed === seed, project.seed + 1)
  w.off('framedetached', detached)
  assert.deepEqual(await live.evaluate(() => {
    const { colors, lyrics } = window.drawn
    return [colors.accent, colors.accentOn, colors.enabled, lyrics]
  }), ['#123ABC', true, false, '[00:00.00]' + newText + '\n[00:01.00]第二行'])
  console.log('独立强调色、修订歌词和种子已进入实际播放排版')
  assert.ok(await w.evaluate(async () => (await window.light.initial()).lines[0].text.includes('海风')))
  await w.evaluate(ids => window.light.send({ type: 'play', ids, index: 1 }), ids)
  await w.waitForFunction(async () => {
    const s = await window.light.initial()
    return s.playing && s.lines.length === 7
  })
  await w.evaluate(() => window.light.send({ type: 'toggle' }))
  const second = await open('PV 1')
  assert.deepEqual(await second.evaluate(() => {
    const p = window.J.ui.project
    return [p.title, p.res, p.fps, p.playRes, p.playFps, p.extra, p.lyrics.includes('海风'), !!p.exportRange]
  }), ['PV 1', 720, 24, 1080, 30, true, true, false])
  console.log('SRT、VTT、LRC，关闭回焦、单曲自动保存、原词保护和跨曲偏好通过')
  await second.locator('#modePro').click()
  await second.locator('#audioFile').setInputFiles(data[ids[0]].path)
  await second.waitForFunction(name => window.J.ui.audio && window.J.ui.project.audioName === name, data[ids[0]].filename)
  await second.locator('#btnTap').click()
  await second.waitForFunction(() => window.J.ui.tap && !window.J.ui.tap.counting)
  const countIn = second.locator('#tapCount')
  const originalCount = await countIn.isChecked()
  await countIn.press('Space')
  assert.equal(await countIn.isChecked(), !originalCount)
  await countIn.press('Space')
  assert.equal(await second.evaluate(() => window.J.ui.tap.i), 0)
  await second.locator('#tapRate').click()
  await w.keyboard.press('Escape')
  assert.equal(await second.evaluate(() => window.J.ui.tap.i), 0)
  await second.locator('#tapBtn').click()
  assert.ok(await second.evaluate(() => Number.isFinite(window.J.ui.project.timing.lineTimes[0])))
  await second.locator('#tapBack').click()
  assert.equal(await second.evaluate(() => window.J.ui.tap.i), 0)
  await second.locator('#tapStop').press('Enter')
  assert.equal(await second.evaluate(() => !window.J.ui.tap && document.activeElement.id === 'btnTap'), true)
  await second.locator('#btnTap').click()
  await second.waitForFunction(() => window.J.ui.tap)
  await w.keyboard.press('Escape')
  await second.waitForFunction(() => !window.J.ui.tap)
  assert.equal(await second.evaluate(() => document.activeElement.id), 'btnTap')
  await second.locator('#modeEasy').click()
  await second.locator('#pvPreferences').click()
  await settleSurface(second.locator('#pvPreferenceFields'))
  await second.locator('#eGlobalFx').uncheck()
  await second.locator('#eExtra').uncheck()
  await second.locator('#pvLockEasy').uncheck()
  await second.locator('#pRes').selectOption('1440')
  await second.locator('#modePro').click()
  await second.locator('[data-tab=out]').click()
  assert.equal(await second.locator('#pvLock').isChecked(), false)
  await second.locator('#outFps').selectOption('30')
  await w.locator('.pv-top button').first().click()
  await field.waitFor({ state: 'detached' })
  await w.evaluate(ids => window.light.send({ type: 'play', ids, index: 0 }), ids)
  await w.waitForFunction(async () => {
    const s = await window.light.initial()
    return s.playing && s.lines.length === 7
  })
  await w.evaluate(() => window.light.send({ type: 'toggle' }))
  const previous = await open()
  assert.deepEqual(await previous.evaluate(() => {
    const p = window.J.ui.project
    return [p.title, p.extra, p.globalFx, p.playRes, p.fps, document.querySelector('#pvLock').checked]
  }), ['PV draft', true, false, 1440, 24, false])
  console.log('手动换音轨、轻点同步、撤销、取消全局特效和全局导出后恢复本曲设置通过')
  await previous.locator('#modePro').click()
  const shortcut = await pick('shortcut.jizura.json')
  await previous.locator('#lyrics').press(process.platform === 'darwin' ? 'Meta+s' : 'Control+s')
  assert.equal(JSON.parse(await waitFile(shortcut)).title, 'PV draft')
  const reset = previous.locator('#btnReset')
  await reset.click()
  await decision.waitFor()
  await shot('reset')
  await answer('cancel')
  assert.ok((await previous.locator('#lyrics').inputValue()).includes(newText))
  await reset.click()
  await answer('confirm')
  await previous.waitForFunction(() => !window.J.ui.audio && !window.J.ui.project.lyrics)
  assert.equal(JSON.parse(readFileSync(shortcut)).title, 'PV draft')
  await previous.locator('#fileProject').setInputFiles(json)
  await previous.waitForFunction(v => window.J.ui.project.lyrics === v, original)
  await previous.locator('[data-tab=out]').click()
  await previous.locator('#btnMP4').click()
  await answer('cancel')
  assert.equal(await previous.evaluate(() => !!window.J.ui.exporting), false)
  assert.ok(readFileSync(movie).equals(mp4))
  console.log('快捷键另存、取消与确认初始化、工程不含音轨时取消无声导出通过')
}
try {
  await testEditor()
  assert.deepEqual(errors, [])
  assert.ok(!shutdown.premature && !w.isClosed(), '测试清理前控制端页面关闭')
  wire.verify()
  shutdown.release()
} catch (error) {
  wire.mark('diagnosis')
  // 诊断阶段页面也可能已退出，保留第一个失败位置，不能用截图或状态查询的错误取代它。
  console.log('首次失败', error.stack, { closed: w.isClosed(), exit: child.exitCode, signal: child.signalCode })
  try {
    console.log('输出', readdirSync(dir).filter(n => /\.(mp4|zip|wav|lrc|json|raw|rgba)$/.test(n)).map(n => n.slice(-28)))
    if (!w.isClosed()) {
      if (await status.count()) console.log('状态', await status.textContent())
      await shot('failure')
    }
  } catch (diagnostic) { console.log('收集界面状态失败', diagnostic.message) }
  if (!await recoverPvWindow({ error, session: appSession, errors, shots, wire })) throw error
}
