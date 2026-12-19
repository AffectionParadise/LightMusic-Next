// Explicit opt-in. The network case uses an empty profile and the real search
// and streaming services. Only --speaker is allowed to emit a short chime.
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { _electron as electron } from 'playwright'
import { reserveAudioOutput } from '../helpers/audio-output.mjs'
import { guideWave } from '../helpers/guide-wave.mjs'

const flags = process.argv.slice(2)
const modes = ['--speaker', '--online', '--local'].filter((f) => flags.includes(f))
assert.equal(modes.length, 1, 'Choose one mode: --local, --speaker or --online')
const speaker = modes[0] === '--speaker'
const online = modes[0] === '--online'
const packed = flags.includes('--packaged')
const picker = flags.includes('--picker')
if (picker) assert.equal(modes[0], '--local', 'Native picker requires --local')
const provider = flags.find((arg) => arg.startsWith('--source='))?.slice(9) || 'NC'
assert.ok(/^[A-Z]{2,3}$/.test(provider))
if (packed) assert.ok(process.env.PACKAGED_EXE, 'Set PACKAGED_EXE to the staged LightMusic executable')
const release = speaker ? await reserveAudioOutput() : () => {}
const temp = mkdtempSync(join(tmpdir(), 'lightmusic-guide-live-'))
const env = {
  ...process.env,
  LIGHTMUSIC_PROFILE: join(temp, 'profile'),
  LIGHTMUSIC_TEST_WINDOWS: picker ? 'visible' : 'hidden'
}
delete env.ELECTRON_RUN_AS_NODE
let app
let stage = 'startup'
const responses = []
const errors = []
try {
  const args = packed ? [] : [resolve('.')]
  if (!speaker) args.push('--mute-audio', '--disable-audio-output')
  app = await electron.launch({
    env,
    args,
    executablePath: packed ? resolve(process.env.PACKAGED_EXE) : undefined
  })
  const w = await app.firstWindow()
  w.setDefaultTimeout(9000)
  w.on('pageerror', (e) => errors.push(e.name))
  w.on('response', (r) => {
    if (r.url().startsWith('light://media/')) responses.push(r.status())
  })
  const read = () => w.evaluate(() => window.light.initial())
  const send = (cmd) => w.evaluate((cmd) => window.light.send(cmd), cmd)
  const ready = w.locator('.qs-inline')
  const row = w.locator('[data-guide-track]')
  const card = w.locator('.qs-player')
  const win = await app.browserWindow(w)
  const build = await app.evaluate(({ app }) => ({ packed: app.isPackaged, version: app.getVersion() }))
  assert.equal(build.packed, packed)
  console.log('Guide', build, modes[0])
  stage = 'empty library'
  await ready.waitFor().catch(async (error) => {
    console.log(
      'Startup state',
      await w.evaluate(() => ({
        main: location.hash === '#main',
        ui: !!document.querySelector('main'),
        cards: document.querySelectorAll('.qs-start').length,
        bridge: !!window.light,
        items: document.querySelectorAll('[data-row]').length
      }))
    )
    throw error
  })
  stage = 'settings'
  await send({
    type: 'settings',
    patch: {
      volume: speaker ? 0.32 : 0.12,
      mute: false,
      followOS: false,
      language: 'zh',
      output: 'browser',
      reduce: true,
      hotSearch: false,
      suggest: false,
      onlineLyrics: false,
      autoSwitch: false,
      skipFailed: false
    }
  })
  const initial = await read()
  assert.equal(initial.playing, false)
  assert.equal(initial.current, '')
  assert.equal(initial.prefs.mute, false)
  if (speaker) assert.equal(initial.prefs.volume, 0.32)
  if (online) {
    stage = 'search entry'
    await ready.locator('.guide-links button').filter({ hasText: '在线搜索' }).click()
    const input = w.locator('.search-page input[role=combobox]')
    await input.waitFor()
    const selector = w.locator('.search-page select.station')
    await selector.selectOption(provider)
    const term = '夜曲'
    await input.fill(term)
    stage = 'live search ' + provider
    await input.press('Enter')
    await row.waitFor({ timeout: 25000 })
    assert.equal(await input.inputValue(), term)
    assert.equal(await selector.inputValue(), provider)
    assert.equal(await row.count(), 1)
    console.log('Live search', provider, 'rows', await w.locator('[data-row][data-track]').count())
  } else {
    stage = 'file import'
    const file = join(temp, '清晨.wav')
    const data = guideWave(15)
    // Three soft notes, a rest and the same motif once more. Silence after 6s.
    for (let i = 44; i < data.length; i += 2) {
      const t = (i - 44) / 88200
      const cycle = t % 3.2
      const note = Math.floor(cycle / 0.75)
      const time = cycle % 0.75
      const gain = Math.max(0, Math.min(1, time / 0.04, (0.54 - time) / 0.09))
      const hz = [440, 554, 659][note]
      data.writeInt16LE(t < 6 && hz ? Math.round(10000 * gain * Math.sin(time * 2 * Math.PI * hz)) : 0, i)
    }
    writeFileSync(file, data)
    const add = ready.getByRole('button', { name: '添加歌曲文件' })
    if (picker) {
      // Only set the starting file and the test title. Both results come
      // from the native dialog and go through the real guide import IPC.
      await app.evaluate(({ dialog }, path) => {
        const open = dialog.showOpenDialog.bind(dialog)
        let attempt = 0
        dialog.showOpenDialog = (parent, options) =>
          open(parent, {
            ...options,
            title: ++attempt === 1 ? 'LightMusic G02 · 1/2 请选择取消' : 'LightMusic G02 · 2/2 请选择打开',
            defaultPath: path
          })
      }, file)
      stage = 'wait for operator'
      await win.evaluate((win) => {
        win.on('page-title-updated', (e) => e.preventDefault())
        win.setTitle('LightMusic G02')
        win.show()
        win.focus()
      })
      // Open the first dialog from the operator's own gesture so it is
      // foregrounded and the cancellation check starts only after that click.
      await add.focus()
      console.log('WAIT click 添加歌曲文件 in LightMusic G02')
      await add.evaluate((button) => {
        button.addEventListener(
          'click',
          () => {
            button.dataset.pickerStarted = '1'
          },
          { once: true }
        )
      })
      await w.locator('[data-picker-started="1"]').waitFor({ timeout: 180000 })
      stage = 'cancel native picker'
      console.log('WAIT cancel LightMusic G02')
      await ready.getByText(/已取消选择/).waitFor({ timeout: 60000 })
      const cancelled = await read()
      assert.equal(cancelled.current, '')
      assert.equal(cancelled.lists.find((list) => list.id === 'local').ids.length, 0)
      assert.equal(await row.count(), 0)
      stage = 'select native file'
      console.log('WAIT open 清晨.wav in LightMusic G02')
      await add.click()
      await row.waitFor({ timeout: 60000 })
      assert.equal(await row.getAttribute('data-track'), '清晨')
      assert.equal((await read()).lists.find((list) => list.id === 'local').ids.length, 1)
      console.log('PASS native picker cancellation and reselect')
    } else {
      await app.evaluate(({ dialog }, path) => {
        dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] })
      }, file)
      await add.click()
      await row.waitFor()
    }
  }
  stage = 'before first play'
  assert.equal(await row.getAttribute('aria-keyshortcuts'), 'Enter')
  const title = await row.getAttribute('data-track')
  assert.ok(title)
  const before = await read()
  assert.equal(before.playing, false)
  assert.equal(before.session, initial.session)
  assert.equal(await card.count(), 0)
  if (speaker) {
    assert.equal(await win.evaluate((win) => win.webContents.isAudioMuted()), false)
    console.log('Beginning chime on the default output')
  }
  responses.length = 0
  stage = 'playback'
  await row.press('Enter')
  await card.waitFor({ timeout: online ? 30000 : 9000 })
  const started = await read()
  const track = started.tracks[started.queue.find((e) => e.key === started.current)?.id]
  assert.equal(started.session, before.session + 1)
  assert.equal(started.startedSession, started.session)
  assert.ok(track?.title === title && !track.restricted && !track.missing && !track.video)
  if (online) assert.equal(track.source, provider)
  assert.ok(started.playing && !started.error && !started.deferred)
  assert.equal(await card.locator('[role=status]').count(), 1)
  stage = 'clock and output'
  let audible = 0
  let signal = 0
  let elapsed = started.time
  const deadline = Date.now() + 11000
  for (let i = 0; i < 2; i++) {
    const until = elapsed + (speaker ? 2.7 : 1.3)
    do {
      await delay(150)
      if (speaker && (await win.evaluate((win) => win.webContents.isCurrentlyAudible()))) audible++
      const meter = await w.locator('#audio-system').evaluate((el) => ({
        token: Number(el.dataset.session),
        peak: Number(el.dataset.peak),
        engine: el.dataset.engine
      }))
      assert.equal(meter.token, started.session)
      assert.equal(meter.engine, 'media')
      if (meter.peak > 0) signal++
      const s = await read()
      assert.equal(s.session, started.session)
      assert.ok(s.playing && !s.error && !s.deferred)
      elapsed = s.time
      assert.ok(Date.now() < deadline, 'Playback stalled')
    } while (elapsed < until)
  }
  console.log('Playback', {
    source: track.source || 'file',
    seconds: elapsed.toFixed(2),
    responses,
    signal,
    audible: speaker ? audible : undefined
  })
  assert.ok(signal > 0, 'No decoded audio in the active session')
  if (speaker) assert.ok(audible > 0, 'No audio signal detected by Chromium')
  assert.ok(
    responses.some((code) => code === 200 || code === 206),
    'No media response'
  )
  stage = 'pause'
  await send({ type: 'toggle' })
  await w.waitForFunction(async () => !(await window.light.initial()).playing)
  const paused = (await read()).time
  await delay(650)
  assert.ok(Math.abs((await read()).time - paused) < 0.15)
  assert.deepEqual(errors, [])
  await win.dispose()
  console.log('PASS guide first play and pause', modes[0])
} catch (error) {
  // Never include provider URLs, signed query strings or profile paths in reports.
  console.error('FAILED', stage, error.name, error.code || '', responses, errors)
  if (error.name === 'AssertionError') console.error(error.stack.split('\n').slice(0, 4).join('\n'))
  console.error('At line', error.stack?.match(/quick-start-live\.mjs:(\d+)/)?.[1])
  process.exitCode = 1
} finally {
  try {
    await app?.close()
  } finally {
    release()
    rmSync(temp, { recursive: true, force: true, maxRetries: 4 })
  }
}
