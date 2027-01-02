import { execFileSync as runSuite } from 'node:child_process'
import { ownApplication } from '../helpers/electron-session.mjs'
import { answerPrompt } from '../helpers/decision.mjs'
import { checkDisclosure } from '../helpers/disclosure.mjs'
import { _electron as electron } from 'playwright'
import { randomUUID } from 'node:crypto'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { renameSync, readdirSync, mkdtempSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import { parseFile } from 'music-metadata'
import { testWidgets } from './widgets.mjs'
import { testDesktop } from './desktop-ui.mjs'
import { testComponents } from './components.mjs'
import { testMini } from './mini-ui.mjs'
import { testIsland, testEmptyIsland } from './island.mjs'
import { testEmptyMiniSettings, testMiniSettings } from './mini-settings.mjs'
import { testListeningControls } from './listening-controls.mjs'
import { observeTimerOutput, testHiddenTimerExit, testSleepTimer } from './sleep-timer.mjs'
import { testDialogSurfaces } from './dialog-surfaces.mjs'
import { testForms } from './forms.mjs'
import { spectrumTrack, testSpectrum } from './spectrum-ui.mjs'
import { testVocalParts } from './lyric-vocals-ui.mjs'
import { testLyricColumns } from './lyric-viewport.mjs'
import { testLyrics } from './lyrics-ui.mjs'
import { playChorusSample, repeatedAudio, repeatedLyrics } from './chorus-detection.mjs'
import { testSongSections } from './song-sections.mjs'
import { testSurfaces } from './surfaces.mjs'
import { testGuide, testPlayerUi } from './player-ui.mjs'
import { testImmersiveCover } from './immersive-cover.mjs'
import { testTray } from './tray-ui.mjs'
import { testSettings } from './settings-ui.mjs'

const dir = mkdtempSync(join(tmpdir(), '轻音动效-'))
const shots = resolve(process.env.LIGHTMUSIC_SHOTS || '.scratch/runs/appearance')
mkdirSync(shots, { recursive: true })
// 各曲目嵌有不同主题图片和原创带时间戳的测试歌词。
const track = join(dir, '晚风来信')
const second = join(dir, '秋日回声')
const rate = 44100,
  pcm = Buffer.alloc(rate * 2 * 60)
let seed = 12
for (let i = 0; i < pcm.length / 2; i++) {
  seed = (Math.imul(seed, 1664525) + 1013904223) | 0
  const wave = (i / rate) * 2 * Math.PI
  pcm.writeInt16LE(
    (Math.sin(wave * 110) + Math.sin(wave * 440) + seed / 2 ** 31) *
      2700 *
      (0.55 + 0.45 * Math.cos(wave * 2)),
    i * 2
  )
}
const earlyTest = process.argv.includes('--early-chorus')
const detectTest = earlyTest || process.argv.includes('--detect-chorus')
if (detectTest) repeatedAudio(pcm, rate)
const contrastTest = process.argv.includes('--ambient-contrast')
const ambientTest = contrastTest || process.argv.includes('--ambient-link')
if (ambientTest || process.argv.includes('--spectrum')) spectrumTrack(pcm, rate)
const header = Buffer.alloc(44)
header.write('RIFF')
header.write('WAVEfmt ', 8)
header.writeUInt32LE(16, 16)
header.writeUInt16LE(1, 20)
header.writeUInt16LE(1, 22)
header.writeUInt32LE(rate, 24)
header.writeUInt32LE(rate * 2, 28)
header.writeUInt16LE(2, 32)
header.writeUInt16LE(16, 34)
header.write('data', 36)
header.writeUInt32LE(pcm.length, 40)
function withCover(path, name) {
  const image = readFileSync('resources/theme/images/' + name + '.jpg')
  const apic = Buffer.concat([Buffer.from('\0image/jpeg\0\x03\0'), image])
  const tag = Buffer.alloc(20)
  tag.write('ID3')
  tag[3] = 3
  for (let i = 0; i < 4; i++) tag[9 - i] = ((10 + apic.length) >> (7 * i)) & 127
  tag.write('APIC', 10)
  tag.writeUInt32BE(apic.length, 14)
  const chunk = Buffer.alloc(8)
  chunk.write('id3 ')
  chunk.writeUInt32LE(tag.length + apic.length, 4)
  const file = Buffer.concat([header, pcm, chunk, tag, apic, Buffer.alloc(apic.length % 2)])
  file.writeUInt32LE(file.length - 8, 4)
  writeFileSync(path + '.wav', file)
}
const timerTest = process.argv.includes('--sleep-timer')
function timerTone(hz) {
  for (let i = 0; i < pcm.length / 2; i++)
    pcm.writeInt16LE(Math.round(6000 * Math.sin(i * 2 * Math.PI * hz / rate)), i * 2)
}
if (timerTest) timerTone(440)
withCover(track, 'abstractLandscape')
if (timerTest) timerTone(3520)
withCover(second, 'autumn')
const covers = process.argv.includes('--cover-picker')
const paths = [track + '.wav', second + '.wav']
const compactPlayer = process.argv.includes('--compact-player')
const immersive = process.argv.includes('--immersive') || compactPlayer
const island = process.argv.includes('--island')
const smtc = island && process.platform === 'win32' && process.argv.includes('--smtc')
  ? 'LightMusic-SMTC-' + randomUUID() : undefined
if (immersive) {
  writeFileSync(
    second + '.lrc',
    '[00:00]风吹过山口\n[00:06]松林在身后轻轻摇晃\n[00:12]你指向远处的云\n' +
      '[00:17]夕阳落在你的肩上\n[00:22]把影子拉得很长\n[00:28]沿着小路回家\n[00:34]一路都是秋天'
  )
}
if (immersive || island) {
  const bare = join(dir, '没有封面 · ' + '长标题测试'.repeat(6) + '.wav')
  header.writeUInt32LE(36 + pcm.length, 4)
  writeFileSync(bare, Buffer.concat([header, pcm]))
  paths.push(bare)
}
if (covers) {
  const pictures = readdirSync('resources/theme/images').filter((f) => f.endsWith('.jpg'))
  for (let i = 0; i < 16; i++) {
    const song = join(dir, '四季 · ' + (i + 1))
    withCover(song, pictures[(i * 7 + 3) % pictures.length].slice(0, -4))
    paths.push(song + '.wav')
  }
}
const sectionTest = process.argv.includes('--sections')
if (sectionTest) {
  writeFileSync(track + '.cue', [
    'FILE "晚风来信.wav" WAVE',
    '  TRACK 01 AUDIO', '    TITLE "开唱"', '    INDEX 01 00:04:00',
    '  TRACK 02 AUDIO', '    TITLE "Chorus 1"', '    INDEX 01 00:14:00',
    '  TRACK 03 AUDIO', '    TITLE "间奏"', '    INDEX 01 00:26:00',
    '  TRACK 04 AUDIO', '    TITLE "高潮"', '    INDEX 01 00:40:00',
    '  TRACK 05 AUDIO', '    TITLE "尾奏"', '    INDEX 01 00:52:00'
  ].join('\n'))
}
const lyricTest = process.argv.includes('--lyrics') || compactPlayer
if (lyricTest) writeFileSync(second + '.lrc', '这首歌没有时间轴\n可以手动阅读')
if (island) {
  writeFileSync(track + '.trans.lrc', '[00:04]Cloud shadows fall across the water\n[00:18]Here we meet')
  writeFileSync(second + '.lrc', '没有同步时间的歌词\n手动阅读下一句\n' + '长行滚动阅读'.repeat(12) + '\n最后一句')
  if (smtc) {
    const next = join(dir, '云上车站')
    withCover(next, 'autumn')
    writeFileSync(next + '.lrc', '[00:00]风声过站\n[00:03]路灯照亮云层\n[00:08]我们踏上月台')
    paths.push(next + '.wav')
  }
}
if (lyricTest || process.argv.includes('--desktop')) {
  writeFileSync(track + '.trans.lrc', '[00:04]云影随风' + (lyricTest ? '\n[00:44]春日的天空' : ''))
  writeFileSync(track + '.roman.lrc', '[00:04]yun de ying zi')
}
writeFileSync(
  track + '.lrc',
  '[00:00.00]风把暮色送到窗前\n[00:04.00]云的影子落在海面\n[00:08.00]<0,600>等<600,550>到<1150,900>晚风<2050,1300>寄来<3350,2000>一封信\n[00:14.00]星光沿着指尖流动\n[00:18.00]我们在此刻相遇\n[00:22.00]顺着微光一直向前\n[00:30.00]清晨在山谷醒来' +
    (lyricTest ? '\n[00:40]Wi\n[00:44]春の空' : '') +
    (island ? '\n[00:40]' + '晚风漫过星光下的山谷，'.repeat(6) + '\n[00:55]天亮了' : '')
)
if (detectTest) {
  writeFileSync(track + '.lrc', repeatedLyrics)
  writeFileSync(second + '.lrc', '无时间轴的样本')
}
assert.ok((await parseFile(track + '.wav')).common.picture?.length)
const matrix = process.argv.includes('--overlay-matrix')
const overlayTest = process.argv.some(arg => arg.startsWith('--overlay-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: join(dir, 'profile') }
if (timerTest || process.argv.includes('--sleep-timer-hidden') || process.argv.includes('--tray-ui') ||
    (process.platform === 'win32' && process.argv.includes('--overlay-windows')))
  env.LIGHTMUSIC_TEST_TRAY = 'native'
if (smtc) {
  env.LIGHTMUSIC_TEST_WINDOWS = 'hidden'
  env.LIGHTMUSIC_TEST_SMTC = smtc
}
delete env.ELECTRON_RUN_AS_NODE
const scale =
  compactPlayer ||
  sectionTest ||
  covers ||
  island ||
  process.argv.includes('--mini') ||
  process.argv.includes('--mini-settings') ||
  process.argv.includes('--desktop') ||
  process.argv.includes('--forms') ||
  process.argv.includes('--tray-ui') ||
  ambientTest ||
  process.argv.includes('--spectrum')
    ? Number(process.env.LIGHTMUSIC_TEST_SCALE || 1)
    : 1
const app = await electron.launch({
  executablePath: process.env.PACKAGED_EXE || undefined,
  args: [
    ...(process.env.PACKAGED_EXE ? [] : [resolve('.') + '/.']),
    '--mute-audio',
    // 测试机没有输出设备时也让 Web Audio 时钟继续运行。
    ...((detectTest && !earlyTest) || process.argv.includes('--player-ui') || overlayTest || ambientTest ||
      (process.platform === 'win32' && lyricTest) || process.argv.includes('--silent-clock')
      ? ['--disable-audio-output']
      : []),
    '--force-device-scale-factor=' + scale
  ],
  env
})
await using appSession = ownApplication(app)
const errors = []
try {
  const w = await appSession.firstWindow()
  w.setDefaultTimeout(7000)
  w.on('pageerror', (e) => {
    errors.push(e.message)
    console.error(e)
  })
  w.on('console', (m) => {
    if (m.type() === 'error') console.warn(m.text().slice(0, 200))
  })
  const click = (name) => w.getByRole('button', { name, exact: true }).first().click()
  const send = (c) => w.evaluate((c) => window.light.send(c), c)
  const read = () => w.evaluate(() => window.light.initial())
  const snap = (name, page = w) => page.screenshot({ path: join(shots, name + '.png') })
  const surface = w.locator('main > canvas.ambient')
  const hash = () =>
    surface.evaluate((el) => {
      const c = document.createElement('canvas')
      c.width = 64
      c.height = 36
      const g = c.getContext('2d')
      g.drawImage(el, 0, 0, 64, 36)
      return g.getImageData(0, 0, 64, 36).data.reduce((v, x) => (Math.imul(v, 31) + x) | 0, 0)
    })
  await w.waitForSelector('main > .ambient[data-art]')
  if (lyricTest) await appSession.rememberDocument('main > .ambient[data-art]')
  if (timerTest) {
    await w.addInitScript(observeTimerOutput)
    await w.reload()
    await w.waitForSelector('main > .ambient[data-art]')
  }
  await snap('home')
  if (process.argv.includes('--surfaces')) {
    const start = await hash()
    await w.waitForTimeout(800)
    assert.notEqual(await hash(), start)
    await send({ type: 'settings', patch: { powerSave: true } })
    await w.waitForTimeout(300)
    const saved = await hash()
    await w.waitForTimeout(400)
    assert.equal(await hash(), saved)
    await send({ type: 'settings', patch: { powerSave: false } })
  }
  await app.evaluate(({ dialog }, filePaths) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths })
  }, paths)
  if (process.argv.includes('--mini-settings')) await testEmptyMiniSettings({ w, click })
  if (island) await testEmptyIsland({ app, w, click, read })
  const playerUi = process.argv.includes('--player-ui')
  if (playerUi) await testGuide({ app, w, click, snap, read, send, dir })
  else await click('添加歌曲文件')
  if (playerUi || covers || immersive || island || matrix || process.argv.includes('--media-tools')) {
    await w.locator('[data-track="晚风来信"]').waitFor()
    const id = Object.values((await read()).tracks).find((t) => t.title === '晚风来信').id
    const selected = immersive || process.argv.includes('--media-tools') ? Object.keys((await read()).tracks) : [id]
    if (smtc) selected.push(Object.values((await read()).tracks).find((t) => t.title === '云上车站').id)
    const writing = send({ type: 'tags', ids: selected, patch: matrix ? { artist: '林屿' } : { artist: '林屿', album: '山海之间' } })
    await answerPrompt(w, 'edit')
    await writing
  }
  if (detectTest && !earlyTest) await send({ type: 'settings', patch: { preAnalyzeChorus: false } })
  await w.locator('[data-track="晚风来信"]').dblclick()
  await w.waitForFunction(() =>
    document.querySelector('main > .ambient').dataset.art.includes('light://cover')
  )
  await w.waitForTimeout(1100)
  if (sectionTest || detectTest || lyricTest || immersive || ambientTest || process.argv.includes('--surfaces') || process.argv.includes('--spectrum')) {
    const hint = w.locator('.qs-player')
    if (await hint.isVisible()) {
      await hint.getByRole('button', { name: '完成', exact: true }).click()
      await hint.waitFor({ state: 'hidden' })
    }
  }
  await w.mouse.move(20, 24)
  await snap('library')
  if (detectTest) {
    await playChorusSample({app, w, read, send, snap, earlyTest})
  } else if (sectionTest) {
    await testSongSections({ app, w, click, snap, send, read })
  } else if (compactPlayer) {
    const { testCompactPlayer } = await import('./compact-player.mjs')
    await testCompactPlayer({ app, w, click, shots, send, read, scale })
  } else if (immersive) {
    await testImmersiveCover({ app, w, click, snap, shots, send, read })
  } else if (island) {
    await testIsland({ app, w, click, read, send, snap, errors, smtc })
  } else if (process.argv.includes('--sleep-timer-hidden')) {
    await testHiddenTimerExit({ app, w, read, send })
  } else if (timerTest) {
    await testSleepTimer({ app, w, snap, read, send })
  } else if (process.argv.includes('--listening-controls')) {
    await testListeningControls({w,click,send,read,snap})
  } else if (process.argv.includes('--media-tools')) {
    await w.locator('.dock-card .track-more').click()
    await w.getByRole('menuitem',{name:'播放工具'}).click()
    const panel=w.getByRole('dialog',{name:'播放工具'})
    const tempo = panel.getByRole('spinbutton', { name: 'BPM' })
    const bpm = Number(await tempo.inputValue())
    const arrows = panel.locator('[data-pref="practiceTempo"] .lm-spinner button')
    assert.equal(await arrows.count(), 2)
    assert.ok(await arrows.evaluateAll((buttons) => buttons.every((button) => {
      const icon = button.querySelector('.control-icon')
      return button.offsetHeight === 17 && icon.offsetWidth === 13 && icon.offsetHeight === 13 &&
        getComputedStyle(icon).maskImage !== 'none'
    })))
    await arrows.first().click()
    assert.equal(await tempo.inputValue(), String(bpm + 1))
    await tempo.press('ArrowDown')
    assert.equal(await tempo.inputValue(), String(bpm))
    const explanation = panel.locator('[data-pref="practiceTempo"] .setting-info')
    await explanation.click()
    assert.equal(await explanation.getAttribute('aria-expanded'), 'true')
    await panel.locator('[data-pref="practiceTempo"] .setting-description').evaluate((el) =>
      Promise.allSettled(el.getAnimations().map((animation) => animation.finished))
    )
    await snap('playback-practice')
    await panel.getByText('播放偏好').click()
    const speed = panel.locator('[data-pref="trackSpeed"] select')
    await send({ type: 'playbackTools', session: (await read()).session, action: 'speed', value: 1.1 })
    await speed.locator('option[value="1.1"]').waitFor({ state: 'attached' })
    assert.equal(await speed.inputValue(), '1.1')
    await speed.selectOption('0')
    await speed.locator('option[value="1.1"]').waitFor({ state: 'detached' })
    assert.equal((await read()).tools.notes.speed, undefined)
    await w.emulateMedia({ reducedMotion: 'no-preference' })
    await checkDisclosure(panel.locator('details.tool-section'), 'summary')
    const timer = panel.locator('[data-pref="sleepTimer"] input')
    const startTimer = panel.getByRole('button', { name: '开始计时' })
    await timer.fill('')
    assert.ok(await startTimer.isDisabled())
    await timer.fill('1441')
    assert.ok(await startTimer.isDisabled())
    await timer.fill('5')
    await startTimer.click()
    await panel.locator('[data-pref="sleepTimer"]').getByRole('button', { name: /取消/ }).click()
    await timer.waitFor()
    assert.equal((await read()).tools.timer, undefined)
    await snap('playback-preferences')
    await panel.getByText('分析响度与波形').click()
    await panel.locator('.tool-wave').waitFor({timeout:20000})
    await panel.getByText('-16 LUFS',{exact:true}).click()
    await panel.getByText('隐藏系统媒体信息').click()
    await w.waitForFunction(()=>navigator.mediaSession.metadata===null)
    await panel.getByText('隐藏系统媒体信息').click()
    await w.waitForFunction(()=>navigator.mediaSession.metadata?.title==='晚风来信')
    await snap('playback-analysis')
    const {tools}=await read()
    assert.equal(tools.notes.target,-16)
    assert.equal(tools.notes.measurement.wave.length,240)
    await panel.getByText('测量同艺人专辑',{exact:false}).click({timeout:4500})
    await panel.getByText('全专辑 -18 LUFS').click({timeout:18000})
    await w.waitForFunction(async()=> (await window.light.initial()).tools.notes.albumAnalysis?.target===-18)
    assert.equal((await read()).tools.notes.albumAnalysis.count,2)
    await panel.getByRole('button', { name: '恢复单曲设置', exact: true }).click()
    await panel.getByText('循环与书签',{exact:true}).click()
    await panel.getByText('倒数一小节后播放').click()
    assert.ok(await arrows.first().isDisabled())
    await w.waitForFunction(async()=>!(await window.light.initial()).playing)
    await w.waitForFunction(async()=> (await window.light.initial()).playing,null,{timeout:13500})
    console.log('PASS album measurement and practice count-in')
    await panel.getByText('章节',{exact:true}).click()
    const cue=track+'.cue'
    writeFileSync(cue,'FILE "晚风来信.wav" WAVE\n TRACK 01 AUDIO\n TITLE "Intro"\n INDEX 01 00:00:00\n TRACK 02 AUDIO\n TITLE "Outro"\n INDEX 01 00:25:00\n')
    await app.evaluate(({dialog},file)=>{dialog.showOpenDialog=async()=>({canceled:false,filePaths:[file]})},cue)
    await panel.getByText('导入章节',{exact:true}).click()
    await panel.locator('.media-mark').getByText('Outro').waitFor()
    const { session } = await read()
    const loop = panel.getByText('循环本章', { exact: true }).first()
    await send({ type: 'playbackTools', session, action: 'a', value: 0 })
    await send({ type: 'playbackTools', session, action: 'b', value: 12 })
    assert.equal((await read()).tools.b, 12)
    await panel.getByText('循环与书签', { exact: true }).click()
    await panel.locator('.tool-points').getByText('00:00:12.0').waitFor()
    await panel.getByText('章节', { exact: true }).click()
    assert.equal(await loop.getAttribute('aria-pressed'), 'false')
    await loop.click()
    await w.waitForFunction(async()=> (await window.light.initial()).tools.b===25)
    await panel.locator('.media-mark button[aria-pressed="true"]').waitFor()
    assert.equal(await loop.getAttribute('aria-pressed'), 'true')
    await loop.click()
    await w.waitForFunction(async () => (await window.light.initial()).tools.b == null)
    await panel.locator('.media-mark').getByText('Outro').click()
    await w.waitForFunction(async()=> (await window.light.initial()).time>=25)
    await panel.locator('[data-tip="关闭"]').click()
    const before=await read()
    const move=join(dir,'relocated')
    mkdirSync(move)
    const secondName=second.split(/[\\/]/).at(-1)+'.wav'
    const oldId=Object.values(before.tracks).find(t=>t.filename===secondName)?.id
    assert.ok(oldId)
    renameSync(second+'.wav',join(move,secondName))
    await app.evaluate(({dialog},folder)=>{
      dialog.showOpenDialog=async()=>({canceled:false,filePaths:[folder]})
    },move)
    const audit = send({ type: 'checkFiles' })
    await answerPrompt(w, 'warning')
    await answerPrompt(w, 'link')
    assert.match(await audit, /已重新关联 1/)
    const after=await read()
    const newId=Object.values(after.tracks).find(t=>t.filename===secondName)?.id
    assert.ok(newId&&newId!==oldId&&!after.tracks[oldId])
    assert.deepEqual(after.queue.map(e=>e.key),before.queue.map(e=>e.key))
    assert.ok(after.lists[0].ids.includes(newId))
    console.log('PASS per-track gain, waveform, private controls, CUE loop/seek and relocation')
  } else if (covers) {
    const { queue, tracks } = await read()
    const id = queue.find((t) => tracks[t.id].title === '晚风来信').id
    const others = queue.filter((t) => t.id !== id).map((t) => t.id)
    assert.equal(others.length, 17)
    const ids = [
      ...others.slice(0, 5),
      id,
      ...others.slice(5),
      ...others,
      ...others.slice().reverse(),
      ...others
    ]
    await send({ type: 'play', ids, index: 5 })
    await click('打开播放页')
    await click('选歌')
    const wall = w.getByRole('listbox', { name: '按封面选歌' })
    await wall.locator('.wall-tile[aria-selected=true] img').waitFor()
    await w.locator('.browse-lyric b').waitFor()
    await w.waitForTimeout(2300)
    await snap('covers')
    assert.equal((await read()).queue.length, ids.length)
    const current = (await read()).queue
    assert.equal(await w.locator('header .player-views').count(), 0)
    assert.equal(await w.locator('footer .cover-trigger').getAttribute('aria-pressed'), 'true')
    // 长队列移动焦点时可能滚动一行。按住该行再拖回应保持原目标。
    await w.locator('.wall-index-toggle').click()
    const indexRows = w.locator('.wall-entries')
    const entries = indexRows.locator('.wall-entry')
    await entries.nth(1).waitFor()
    assert(await indexRows.evaluate(el => el.scrollHeight > el.clientHeight))
    const expectFirst = async key => {
      await w.waitForFunction(id => document.querySelector('.wall-entry')?.dataset.key === id, key)
      await indexRows.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
      assert.equal(await indexRows.evaluate(el => el.scrollTop), 0)
      assert.equal((await read()).queue[0].key, key)
    }
    await entries.first().press('Alt+ArrowDown')
    await expectFirst(current[1].key)
    await entries.nth(1).dragTo(entries.first(), { targetPosition: { x: 20, y: 5 } })
    await expectFirst(current[0].key)
    assert.deepEqual((await read()).queue, current)
    // 不再触发指针事件，滚过多个视口。原行应被回收，列表仍应收到 Esc 和放下事件。
    const rect = await indexRows.boundingBox()
    const press = await entries.first().boundingBox()
    await w.mouse.move(press.x + 20, press.y + press.height / 2)
    await w.mouse.down()
    await w.keyboard.press('Escape')
    await w.mouse.up()
    await expectFirst(current[0].key)
    assert.equal((await read()).current, current[5].key, 'A cancelled press must not start playback')
    const dragFromFirst = async () => {
      const row = await entries.first().boundingBox()
      await w.mouse.move(row.x + row.width - 14, row.y + row.height / 2)
      await w.mouse.down()
      await w.mouse.move(rect.x + rect.width / 2, rect.y + rect.height - 6, { steps: 5 })
      await w.waitForFunction(() => {
        const el = document.querySelector('.wall-entries')
        return el.scrollTop > 2 * el.clientHeight && el.querySelector('[data-placement]')
      })
      assert.notEqual(await entries.first().getAttribute('data-key'), current[0].key)
    }
    await dragFromFirst()
    const turn = await indexRows.evaluate(el => el.scrollTop)
    await w.mouse.move(rect.x + rect.width / 2, rect.y + 6, { steps: 4 })
    await w.waitForFunction(top => document.querySelector('.wall-entries').scrollTop < top - 100, turn)
    await w.keyboard.press('Escape')
    await w.mouse.up()
    await expectFirst(current[0].key)
    assert.equal(await indexRows.locator('[data-placement]').count(), 0)
    await w.locator('.wall-drag-preview').waitFor({ state: 'detached' })
    assert.deepEqual((await read()).queue, current)
    await dragFromFirst()
    await w.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2)
    const target = indexRows.locator('[data-placement]')
    const anchor = await target.getAttribute('data-key')
    const side = await target.getAttribute('data-placement')
    const order = current.slice(1)
    const dest = order.findIndex(row => row.key === anchor)
    assert(dest >= 0)
    order.splice(dest + Number(side === 'after'), 0, current[0])
    await w.mouse.up()
    await w.waitForFunction(key =>
      document.querySelector('.wall-entries [data-key="' + CSS.escape(key) + '"]'), current[0].key)
    assert.deepEqual((await read()).queue, order)
    assert.equal((await read()).current, current[5].key)
    await send({ type: 'queueEdit', action: 'undo' })
    await expectFirst(current[0].key)
    assert.deepEqual((await read()).queue, current)
    assert.equal((await read()).current, current[5].key)
    await send({ type: 'queueEdit', action: 'redo' })
    await w.waitForFunction(key =>
      document.querySelector('.wall-entries [data-key="' + CSS.escape(key) + '"]'), current[0].key)
    assert.deepEqual((await read()).queue, order)
    await send({ type: 'queueEdit', action: 'undo' })
    await expectFirst(current[0].key)
    assert.deepEqual((await read()).queue, current)
    await w.keyboard.press('Escape')
    await indexRows.waitFor({ state: 'detached' })
    // 离开期间若浏览项被移除，即使别处还有同一录音，也应聚焦下一条幸存的队列项。
    await wall.press('End')
    await wall.press('ArrowLeft')
    await wall.locator('#cover-choice-' + (ids.length - 2) + '[data-cursor=true]').waitFor()
    const trigger = w.locator('footer .cover-trigger')
    await trigger.click()
    await wall.waitFor({ state: 'detached' })
    await send({ type: 'queueEdit', action: 'remove', keys: [current.at(-2).key] })
    await trigger.click()
    const neighbour = wall.locator('#cover-choice-' + (ids.length - 2) + '[data-cursor=true]')
    await neighbour.waitFor()
    assert.equal(await neighbour.getAttribute('data-entry'), current.at(-1).key)
    assert.equal((await read()).current, current[5].key)
    await send({ type: 'queueEdit', action: 'undo' })
    assert.deepEqual((await read()).queue, current)
    await wall.press('Home')
    const search = w.getByLabel('搜索歌曲', { exact: true })
    await w.keyboard.press('Control+f')
    assert.ok(await search.evaluate((el) => el === document.activeElement))
    await search.fill('不在歌单中')
    await wall.locator('.wall-empty').waitFor()
    await search.fill('林屿 山海 晚风')
    await wall.locator('[aria-setsize="1"]').waitFor()
    assert.equal(await wall.locator('.wall-tile').getAttribute('data-entry'), current[5].key)
    await search.press('Escape')
    await wall.locator('#cover-choice-5').waitFor()
    assert.equal(await search.inputValue(), '')
    const menu = w.getByRole('menu', { name: '歌曲操作' })
    const chooseAction = (name) => menu.getByRole('menuitem', { name, exact: true }).click()
    await w.locator('#cover-choice-4').click({ button: 'right' })
    await menu.getByRole('menuitem', { name: '收藏歌曲' }).waitFor()
    await w.waitForTimeout(220)
    await snap('cover-menu')
    await chooseAction('收藏歌曲')
    assert.ok((await read()).lists.find((x) => x.id === 'liked').ids.includes(current[4].id))
    assert.equal((await read()).current, current[5].key)
    await w.locator('.browse-art').click({ button: 'right' })
    await menu.getByRole('menuitem', { name: '歌曲信息' }).waitFor()
    await w.keyboard.press('Escape')
    await menu.waitFor({ state: 'hidden' })
    await wall.focus()
    await wall.press('ArrowRight')
    await wall.press('Shift+F10')
    await menu.getByRole('menuitem', { name: '暂停', exact: true }).waitFor()
    await w.keyboard.press('Escape')
    await menu.waitFor({ state: 'hidden' })
    await wall.focus()
    await wall.press('ArrowRight')
    await wall.press('Enter')
    await w.waitForFunction((key) => window.light.initial().then((s) => s.current === key), current[6].key)
    await w.waitForFunction(
      () =>
        ['cover-arrive', 'cover-return', 'cover-pick'].every((id) =>
          document.getAnimations().some((a) => a.id === id)
        ),
      null,
      { timeout: 1600 }
    )
    assert.ok(
      await w
        .locator('.browse-art')
        .evaluate((el) =>
          el.getAnimations().some((a) => a.effect.getKeyframes()[0].transform.includes('scale('))
        )
    )
    await snap('cover-transition')
    await wall.press('End')
    await wall.press('Enter')
    await w.waitForFunction(
      (key) => window.light.initial().then((s) => s.current === key),
      current.at(-1).key
    )
    await w.locator('#cover-choice-' + (ids.length - 2)).click()
    assert.equal((await read()).current, current.at(-2).key)
    assert.deepEqual((await read()).queue, current)
    // 独立于键盘导航控制播放，中断进行中的滚动。
    await send({ type: 'select', id: current[0].key })
    await w.waitForFunction(() => {
      const el = document.querySelector('.cover-wall')
      return el.dataset.following && el.scrollTop > 0 && el.scrollTop < el.scrollHeight - el.clientHeight
    })
    // 即使没有合成滚轮步进，触控板手势也应中断跟随动画。
    const stopped = await wall.evaluate(async (el) => {
      el.dispatchEvent(new WheelEvent('wheel', { deltaY: 1, bubbles: true }))
      el.scrollTop = (el.scrollHeight - el.clientHeight) / 2
      const top = el.scrollTop
      const height = el.scrollHeight
      for (let i = 0; i < 25; i++) {
        await new Promise(requestAnimationFrame)
        if (el.dataset.following || Math.abs(el.scrollTop - top) > 1 || height !== el.scrollHeight)
          return false
        if ([...el.querySelectorAll('.wall-tile')].some((t) => Math.abs(t.offsetWidth - t.offsetHeight) > 1))
          return false
      }
      return true
    })
    assert.ok(stopped, 'cover wall moved during manual scrolling')
    // 在自动跟随首帧离开，重开应落到目的行，避开途中临时行。
    await wall.evaluate(el => {
      const watch = new MutationObserver(() => {
        if (!el.dataset.following) return
        watch.disconnect()
        document.querySelector('footer .cover-trigger').click()
      })
      watch.observe(el, { attributes: true, attributeFilter: ['data-following'] })
    })
    await send({ type: 'select', id: current.at(-1).key })
    await wall.waitFor({ state: 'detached' })
    await w.locator('footer .cover-trigger').click()
    const resumed = wall.locator('[aria-selected=true][data-cursor=true]')
    await resumed.waitFor()
    assert.equal(await resumed.getAttribute('data-entry'), current.at(-1).key)
    assert(await resumed.evaluate(tile => {
      const box = tile.getBoundingClientRect()
      const area = tile.closest('.cover-wall').getBoundingClientRect()
      return box.top >= area.top && box.bottom <= area.bottom + 1
    }))
    for (const i of [52, 3, 45, ids.length - 2]) {
      await send({ type: 'select', id: current[i].key })
      await w.waitForTimeout(42)
      assert.ok((await w.locator('.cover-return').count()) <= 1)
    }
    await w.waitForTimeout(540)
    assert.ok(
      await wall.evaluate((el) => {
        const selected = el.querySelector('[aria-selected="true"]').getBoundingClientRect()
        const clip = el.getBoundingClientRect()
        return selected.y >= clip.y && selected.bottom <= clip.bottom && !el.dataset.following
      })
    )
    assert.equal(await w.locator('.cover-return').count(), 0)
    assert.equal((await read()).current, current.at(-2).key)
    await wall.evaluate((el) => (el.scrollTop = 0))
    await click('定位当前歌曲')
    await w.waitForFunction(() => {
      const wall = document.querySelector('.cover-wall')
      const tile = wall.querySelector('[aria-selected=true]')
      return (
        !wall.dataset.following &&
        tile &&
        tile.getBoundingClientRect().bottom <= wall.getBoundingClientRect().bottom
      )
    })
    await search.fill('林屿')
    await wall.locator('[aria-setsize="1"]').waitFor()
    await click('定位当前歌曲')
    assert.equal(await search.inputValue(), '')
    await w.getByLabel('选择选歌范围').selectOption('liked')
    await click('定位当前歌曲')
    assert.equal(await w.getByLabel('选择选歌范围').inputValue(), '')
    await wall.locator('[aria-selected="true"]').waitFor()
    assert.equal(
      await wall.locator('[aria-selected="true"]').getAttribute('data-entry'),
      current.at(-2).key
    )
    assert.equal((await read()).current, current.at(-2).key)
    await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()
        .find((x) => x.isVisible())
        .setSize(705, 550)
    )
    await w.waitForTimeout(350)
    await snap('covers-small')
    assert.equal(await w.locator('.cover-return').count(), 0)
    await w.locator('#cover-choice-' + (ids.length - 1)).click({ button: 'right' })
    await chooseAction('移出队列')
    assert.deepEqual((await read()).queue, current.slice(0, -1))
    await send({ type: 'settings', patch: { reduce: true } })
    await w.locator('#cover-choice-' + (ids.length - 3)).click()
    await w.waitForTimeout(80)
    assert.ok(!(await w.evaluate(() => document.getAnimations().some((a) => a.id === 'cover-arrive'))))
    await w.getByLabel('选择选歌范围').selectOption('local')
    await wall.locator('[aria-setsize="18"]').first().waitFor()
    // 对照选中卡片和主进程状态检查两项队列偏好。默认只播放筛选结果。
    assert.equal((await read()).prefs.filteredQueue, true)
    await search.fill('林屿')
    await wall.locator('[aria-setsize="1"]').waitFor()
    await search.press('Enter')
    await wall.locator('[aria-setsize="1"][aria-selected="true"]').waitFor()
    const filtered = await read()
    assert.deepEqual(filtered.queue.map(entry => entry.id), [id])
    assert.equal(filtered.current, filtered.queue[0].key)
    await send({ type: 'settings', patch: { filteredQueue: false } })
    await search.fill('四季 · 13')
    await wall.locator('[aria-setsize="1"][aria-selected="false"]').waitFor()
    await search.press('Enter')
    await wall.locator('[aria-setsize="1"][aria-selected="true"]').waitFor()
    const expanded = await read()
    assert.equal(expanded.queue.length, 18)
    assert.equal(tracks[expanded.queue.find(entry => entry.key === expanded.current).id].title, '四季 · 13')
    await search.fill('林屿')
    await wall.locator('[aria-setsize="1"]').waitFor()
    await search.press('Enter')
    await wall.locator('[aria-setsize="1"][aria-selected="true"]').waitFor()
    const picked = await read()
    assert.equal(picked.queue.length, 18)
    assert.equal(picked.queue.find(x => x.key === picked.current)?.id, id)
    await w.keyboard.press('Escape')
    await wall.locator('[aria-setsize="18"]').first().waitFor()
    assert.equal(await search.inputValue(), '')
    await w.keyboard.press('Escape')
    await wall.waitFor({ state: 'hidden' })
    await w.locator('.playpage').waitFor()
    // 长时间拖动可能让紧凑播放器控件进入空闲态。
    await w.mouse.move(120, 36)
    // 新资料中首曲播放引导确认后，同一个标题栏按钮会标为“返回曲库”。
    await w.locator('main > header .collapse').and(w.getByRole('button', { name: /^返回(?:曲库)?$/ })).click()
    await w.locator('.library-wrap:not([hidden])').waitFor()
    await click('选歌')
    await wall.waitFor()
    await click('选歌')
    await w.locator('.playpage').waitFor()
    console.log(
      'Verified cover grid, keyboard and pointer playback of duplicate tracks, small view and library switch'
    )
  } else if (process.argv.includes('--mini-settings')) {
    await testMiniSettings({ app, w, send, read, snap, click })
  } else if (process.argv.includes('--settings-ui')) {
    await testSettings({ app, w, send, read, snap, click })
  } else if (process.argv.includes('--tray-ui')) {
    await testTray({ app, w, send, read, snap })
  } else if (playerUi) {
    await testPlayerUi({ app, w, click, snap, send, read })
  } else if (process.argv.includes('--surfaces')) {
    await testSurfaces({ app, w, send, read, snap, click })
  } else if (lyricTest) {
    await testLyrics({ app, w, send, read, snap, click })
    const lyricFile = join(dir, 'scene.ttml')
    writeFileSync(
      lyricFile,
      '<tt><body><div><p begin="3s" end="6s">天空正慢慢变亮</p><p begin="6s" end="9s">风吹过雨后的街</p><p begin="16s" end="19s"><span begin="16s" end="17.5s">听远处</span><span begin="17.5s" end="19s">的回声</span><span ttm:role="x-translation">Hear the echoes in the distance</span></p><p begin="20s" end="23s">浪花在岸边盛开</p><p begin="24s" end="27s">又一个清晨</p></div></body></tt>'
    )
    await app.evaluate(({ dialog }, path) => {
      dialog.showOpenDialog = async () => ({ filePaths: [path], canceled: false })
    }, lyricFile)
    await w.locator('.lyric-menu').getByText('打开歌词文件', { exact: true }).click()
    await w.getByText('天空正慢慢变亮', { exact: true }).waitFor()
    if ((await read()).playing) await send({ type: 'toggle' })
    await send({ type: 'settings', patch: { wordByWord: false, romaji: false, translation: true } })
    const session = (await read()).session
    await send({ type: 'seek', session, time: 13.6 })
    const dots = w.locator('.line.now .lyric-count span')
    await dots.first().waitFor()
    await w.mouse.move(12, 10)
    await w.locator('.lyric-scroll').focus()
    await w.keyboard.press('Home')
    const style = await dots.first().getAttribute('style')
    await w.waitForTimeout(1100)
    assert.equal(await dots.count(), 3)
    assert.equal(await dots.first().getAttribute('style'), style)
    await snap('interlude')
    await send({ type: 'settings', patch: { wordByWord: true } })
    await send({ type: 'seek', session, time: 17.3 })
    await w.locator('.line.now .word').first().waitFor()
    await w.waitForTimeout(1100)
    await snap('timed-lyrics')
    assert.equal(await dots.count(), 0)
    console.log('PASS manual TTML import, paused interlude, seek and timed words')
    const amllFile = join(dir, 'scene.amll')
    writeFileSync(amllFile, JSON.stringify({ lines: [
      { startTime: 17000, endTime: 20000, translatedLyric: 'Blue sky', words: [
        { word: '蓝', startTime: 17000, endTime: 18000 },
        { word: '天', startTime: 18000, endTime: 20000 }
      ] },
      { isBG: true, isDuet: true, words: [{ word: '啊', startTime: 17100, endTime: 18200 }] }
    ] }))
    await app.evaluate(({ dialog }, file) => {
      dialog.showOpenDialog = async () => ({ filePaths: [file], canceled: false })
    }, amllFile)
    await send({ type: 'openLyrics' })
    await w.locator('.line.now').getByText('Blue sky', { exact: true }).waitFor()
    const active = w.locator('.line.now')
    assert.equal(await active.locator('[data-voice="lead"] .word').count(), 2)
    assert.equal(await active.locator('.backing-lyric .word').first().textContent(), '啊')
    assert.equal((await read()).lyricFormat, 'amll')
    await w.waitForFunction(() => {
      const word = document.querySelector('.line.now [data-voice="lead"] .word')
      return word && Math.round(parseFloat(word.style.getPropertyValue('--progress'))) === 30
    })
    await snap('amll-lyrics')
    await testVocalParts({ w, app, send, read, snap })

    // 即使选用 Folia 样式，也只为带时间的歌词行保留真实时钟。
    const readingFile = join(dir, 'reading.ttml')
    await app.evaluate(({ dialog }, file) => {
      dialog.showOpenDialog = async () => ({ filePaths: [file], canceled: false })
    }, readingFile)
    await send({
      type: 'settings',
      patch: { style: 'mod:visualizer52hz:rings', deskMode: 'single', lock: false }
    })
    writeFileSync(readingFile, '<tt><body><p>题记</p><p begin="1s">定时句</p><p>独白</p></body></tt>')
    await send({ type: 'openLyrics' })
    const reading = w.getByRole('button', { name: '阅读歌词', exact: true })
    await w.locator('main > iframe.folia[data-content=mixed]').waitFor()
    const mixed = await read()
    const item = mixed.queue.find(entry => entry.key === mixed.current)
    assert.ok(item && item.key !== item.id && mixed.tracks[item.id], '队列键与曲目 ID 应独立')
    // 长时间测量后紧凑控制栏会自动隐藏，先用真实指针唤醒同一层的歌词入口。
    await w.mouse.move(20, 24)
    await w.getByRole('button', { name: '定位未同步歌词', exact: true }).click()
    await w.locator('.folia-sync').getByRole('button', { name: '全文阅读' }).click()
    const note = w.locator('.folia-sync .lyric-scroll').getByText('独白', { exact: true })
    await note.waitFor()
    assert.equal(await w.locator('.lyric-scroll .stamp').count(), 1)
    await note.click({ button: 'right' })
    await w.locator('.lyric-menu').waitFor()
    assert.equal(await w.locator('.lyric-menu').getByText('定位到此句').count(), 0)
    await w.keyboard.press('Escape')
    const before = await read()
    writeFileSync(readingFile, '<tt><body><p>静读第一行</p><p begin="bad">静读第二行</p></body></tt>')
    await send({ type: 'openLyrics' })
    await w.locator('main > iframe.folia[data-content=reading]').waitFor()
    await w.locator('.lyric-unsynced').waitFor()
    assert.deepEqual(await w.locator('.lyric-scroll .line-body').allTextContents(), [
      '静读第一行',
      '静读第二行'
    ])
    assert.equal(await w.locator('.lyric-scroll .stamp,.lyric-scroll .line.now').count(), 0)
    await w.keyboard.press('Escape')
    await w.locator('.folia-reading').waitFor({ state: 'detached' })
    assert.ok(await reading.evaluate((el) => document.activeElement === el))
    // 先订阅再发命令。连接中断时两个操作都会拒绝，由同一次等待接收，避免退出阶段抛出未处理错误。
    const [window] = await Promise.all([
      app.windows().find((x) => x.url().endsWith('#desktop')) || app.waitForEvent('window'),
      send({ type: 'desktop' })
    ])
    await window.waitForURL(/#desktop$/)
    const surface = window.locator('.desk-reading')
    await surface.getByText('静读第一行', { exact: true }).waitFor()
    await surface.dispatchEvent('wheel', { deltaY: 100 })
    await surface.getByText('静读第二行', { exact: true }).waitFor()
    await surface.press('Home')
    await surface.getByText('静读第一行', { exact: true }).waitFor()
    assert.equal((await read()).session, before.session)
    assert.equal((await read()).time, before.time)
    await send({ type: 'desktop' })
    await send({ type: 'settings', patch: { miniLyric: true, miniHide: false } })
    const [mini] = await Promise.all([app.waitForEvent('window'), send({ type: 'mini' })])
    await mini.locator('.mini-lyric').filter({ hasText: '静读第一行' }).waitFor()
    await send({ type: 'mini' })
    console.log('PASS mixed and untimed TTML, no false seeks, desktop reading and mini player text')
  } else if (process.argv.includes('--mini')) {
    await testMini({ app, w, send, read, snap, click })
  } else if (process.argv.includes('--overlay-motion')) {
    const { testOverlayMotion } = await import('./overlay-motion.mjs')
    await testOverlayMotion({ app, w, send, read })
  } else if (overlayTest) {
    const { testOverlayMatrix } = await import('./overlay-matrix.mjs')
    await testOverlayMatrix({ app, w, send, read, snap, shots, click })
  } else if (process.argv.includes('--dialog-surfaces')) {
    await testDialogSurfaces({ w, click, send, read, snap })
  } else if (process.argv.includes('--forms')) {
    await testForms({ app, w, send, read, snap, click, scale })
  } else if (contrastTest) {
    const { testAmbientContrast } = await import('./ambient-contrast.mjs')
    await testAmbientContrast({ app, w, send, dir })
  } else if (ambientTest) {
    const { testAmbientLink } = await import('./ambient-link.mjs')
    await testAmbientLink({ app, w, send, read, snap, click, hash })
  } else if (process.argv.includes('--spectrum')) {
    await testSpectrum({ app, w, send, read, snap, click })
  } else if (process.argv.includes('--desktop')) {
    await testDesktop({ app, w, send, read, snap, click })
  } else if (process.argv.includes('--components')) {
    await testComponents({ app, w, send, read, snap, click })
  } else if (process.argv.includes('--widgets')) {
    await testWidgets({ app, w, send, read, snap, click })
  } else {
    await w.getByRole('button', { name: /^(打开播放页|Now playing)$/ }).click()
    await w.waitForSelector('.line.now .word')
    const state = await read()
    await send({ type: 'settings', patch: { coverAccent: true } })
    await send({ type: 'seek', time: 9, session: state.session })
    await w.waitForFunction(() => +document.querySelector('#audio-system').dataset.clock > 10)
    await w.mouse.move(15, 24)
    await snap('playback')
    assert.ok(
      await w
        .locator('.line.now')
        .evaluate(
          (el) => getComputedStyle(el).color !== getComputedStyle(document.querySelector('main')).color
        )
    )
    assert.ok(
      await w
        .locator('.play .control-icon')
        .first()
        .evaluate((el) => getComputedStyle(el).maskImage !== 'none')
    )
    await click('暂停')
    await send({ type: 'seek', time: 10.7, session: state.session })
    await w.waitForFunction(
      () => Math.abs(+document.querySelector('#audio-system').dataset.clock - 10.7) < 0.02
    )
    await w.waitForTimeout(650)
    const focus = await w.locator('.line.now').evaluate((row) => {
      const style = (el) => getComputedStyle(el.querySelector('.line-body'))
      const token = row.querySelectorAll('.word')[3]
      const word = getComputedStyle(token.querySelector('.lyric-glyph') ?? token)
      return {
        clear: style(row).filter === 'none',
        near: style(row.nextElementSibling).filter,
        far: style(row.nextElementSibling.nextElementSibling).filter,
        lift: word.translate,
        glow: +getComputedStyle(token).getPropertyValue('--glow'),
        scale: +word.scale
      }
    })
    assert.ok(focus.clear && focus.near.startsWith('blur(') && focus.far !== focus.near)
    assert.ok(focus.lift.includes('-') && focus.glow > 0.9 && focus.scale > 1)
    await w.locator('.lyric-scroll').hover()
    await w.mouse.wheel(0, 180)
    await w.waitForSelector('.words .follow')
    await w.waitForFunction(() =>
      [...document.querySelectorAll('.line-body')].every((el) => getComputedStyle(el).filter === 'none')
    )
    await w.keyboard.press('Home')
    await w.waitForSelector('.words .follow', { state: 'hidden' })
    await w.mouse.move(15, 24)
    assert.ok(
      await w
        .locator('.album .cover')
        .evaluate((el) => Math.abs(el.getBoundingClientRect().width / el.offsetWidth - 0.8) < 0.01)
    )
    await click('设置')
    await w.locator('.pref-grid nav button').nth(2).click()
    const presets = w.locator('.picture-recipes button')
    await presets.first().scrollIntoViewIfNeeded()
    await w.locator('.pref-page').evaluate((el) => {
      el.scrollTop =
        el.querySelector('.picture-preview').getBoundingClientRect().y -
        el.getBoundingClientRect().y +
        el.scrollTop -
        5
    })
    await w.waitForTimeout(300)
    await snap('editor')
    const paints = new Set()
    for (let i = 0; i < 8; i++) {
      await presets.nth(i).click()
      const texture = (await read()).scenes.home.texture
      await w.waitForFunction(
        (t) => JSON.parse(document.querySelector('main > .ambient').dataset.art)[1] === t,
        texture
      )
      await w.waitForTimeout(900)
      paints.add(await hash())
    }
    assert.equal(paints.size, 8)
    await presets.nth(3).click()
    await w.locator('.pref-grid nav [data-page="appearance"]').click()
    assert.equal(await w.locator('[data-pref="blur"]').count(), 0)
    await w.locator('.pref-grid nav [data-page="themes"]').click()
    assert.equal(await w.getByRole('slider', { name: /背景模糊/ }).inputValue(), '10')
    await w.keyboard.press('Escape')
    await w.mouse.move(20, 24)
    await w.waitForTimeout(1100)
    await snap('aurora')
    await click('播放')
    await w.waitForTimeout(600)
    const a = await hash()
    await w.waitForTimeout(400)
    assert.notEqual(await hash(), a)
    await click('暂停')
    await w.waitForTimeout(2200)
    const b = await hash()
    await w.waitForTimeout(450)
    assert.equal(await hash(), b)
    const settings = (await read()).scenes.home
    for (const texture of ['linear', 'radial', 'cloud']) {
      await send({ type: 'picture', key: 'player', value: { ...settings, fade: 0, texture } })
      await w.waitForFunction(
        (t) => JSON.parse(document.querySelector('main > .ambient').dataset.art)[1] === t,
        texture
      )
      paints.add(await hash())
    }
    assert.equal(paints.size, 11)
    await send({ type: 'settings', patch: { spectrum: false } })
    await click('播放')
    for (const motion of ['still', 'rotate', 'tide', 'drift', 'audio', 'parallax']) {
      const value = {
        ...settings,
        texture: motion === 'audio' ? 'vinyl' : 'fluid',
        blur: motion === 'audio' ? 0 : 10,
        brightness: 100,
        temperature: 0,
        strength: 100,
        fade: 0,
        speed: 160,
        motion
      }
      await send({ type: 'picture', key: 'player', value })
      await w.waitForTimeout(420)
      const before = await hash()
      if (motion === 'parallax') await w.mouse.move(1100, 690)
      await w.waitForTimeout(520)
      const after = await hash()
      if (motion === 'still') assert.equal(before, after, motion)
      else assert.notEqual(before, after, motion)
      if (motion === 'audio') await snap('vinyl')
    }
    await send({
      type: 'picture',
      key: 'player',
      value: { ...settings, texture: 'mesh', motion: 'flow', fade: 0 }
    })
    await send({ type: 'settings', patch: { reduce: true } })
    await w.waitForTimeout(400)
    const frozen = await hash()
    await w.waitForTimeout(420)
    assert.equal(await hash(), frozen)
    assert.equal(await w.locator('.album .cover').evaluate((el) => el.getAnimations().length), 0)
    assert.ok(
      await w
        .locator('.line.now .word')
        .evaluateAll(
          (words) =>
            words.length > 0 &&
            words.every(
              (word) => !word.style.translate && !word.style.scale && !word.style.getPropertyValue('--glow')
            )
        )
    )
    assert.ok(
      await w
        .locator('.line-body')
        .evaluateAll((rows) => rows.every((el) => getComputedStyle(el).filter === 'none'))
    )
    await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()
        .find((b) => b.webContents.getURL().endsWith('#main'))
        .setContentSize(800, 650)
    )
    await w.waitForSelector('.playpage.stack')
    const readingWidth = await w.locator('.playpage.stack > .words').evaluate(el => el.offsetWidth)
    await snap('narrow')
    // 静态场景也应随淡化改变并稳定到新配色。
    await send({
      type: 'picture',
      key: 'player',
      value: { ...settings, texture: 'fluid', motion: 'still', fade: 800 }
    })
    await send({ type: 'settings', patch: { reduce: false, onlineLyrics: false } })
    await w.waitForTimeout(1000)
    const firstCover = await surface.getAttribute('data-art')
    const oldFrame = await hash()
    const accent = () => w.locator('main').evaluate((el) => el.style.getPropertyValue('--accent'))
    const oldAccent = await accent()
    await click('下一首')
    await w.waitForFunction(
      (old) => document.querySelector('main > .ambient').dataset.art !== old,
      firstCover
    )
    await w.waitForTimeout(300)
    const during = await hash()
    await w.waitForTimeout(700)
    const newFrame = await hash()
    assert.equal(new Set([oldFrame, during, newFrame]).size, 3)
    assert.notEqual(await accent(), oldAccent)
    await w.waitForTimeout(250)
    assert.equal(await hash(), newFrame)
    assert.equal(await w.locator('.playpage.stack > .no-lyrics').evaluate(el => el.offsetWidth), readingWidth)
    console.log(
      'PASS 11 backgrounds, 7 motion modes, cover palette and crossfade, lyrics, spring, suspension, reduced motion and narrow window'
    )
    await click('暂停')
    await testLyricColumns({ w, app, send, read, snap, file: track + '.lrc' })
  }
  assert.deepEqual(errors, [])
} catch (error) {
  // 只恢复独立歌词套件的测试连接。真实关闭、崩溃、断言、超时和再次断连都必须直接失败。
  if (process.argv.length !== 3 || process.argv[2] !== '--lyrics' || process.env.PACKAGED_EXE ||
      process.env.LIGHTMUSIC_LYRICS_RESTART || !await appSession.disconnected(error) || errors.length) throw error
  console.warn('主窗口仍在运行，保留首次断连记录并用新资料完整复测一次', error.stack)
  await appSession.close()
  runSuite(process.execPath, process.argv.slice(1), {
    stdio: 'inherit',
    windowsHide: true,
    env: { ...process.env, LIGHTMUSIC_LYRICS_RESTART: '1', LIGHTMUSIC_SHOTS: join(shots, 'reconnected') }
  })
}
