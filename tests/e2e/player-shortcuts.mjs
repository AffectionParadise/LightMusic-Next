import { guideWave } from '../helpers/guide-wave.mjs'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { setTimeout as delay } from 'node:timers/promises'
import { _electron as electron } from 'playwright'

const platform = process.platform
const backend = process.argv[2]
const mac = platform === 'darwin'
const wayland = backend === 'wayland'
if (
  platform !== (mac ? 'darwin' : 'linux') ||
  !(mac ? backend === 'mac' : ['x11', 'wayland'].includes(backend))
) {
  throw Error('Choose mac, x11 or wayland on the corresponding isolated test desktop')
}
const profile = mkdtempSync(join(tmpdir(), 'lightmusic-desktop-keys-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile, LIGHTMUSIC_TEST_WINDOWS: 'visible' }
if (wayland) {
  assert(env.WAYLAND_DISPLAY)
  // The host display is used only for sending keys into the nested compositor.
  delete env.DISPLAY
} else if (!mac) delete env.WAYLAND_DISPLAY
delete env.ELECTRON_RUN_AS_NODE
const id = 'b'.repeat(64)
const path = join(profile, 'fixture.wav')
writeFileSync(path, guideWave(60))
writeFileSync(
  join(profile, 'library.json'),
  JSON.stringify({
    version: 1,
    data: {
      [id]: {
        id,
        path,
        filename: 'fixture.wav',
        format: 'WAV',
        title: 'Test signal',
        artist: 'Synthetic',
        duration: 60,
        qualityChecked: true
      }
    },
    lists: [
      { id: 'local', kind: 'local', title: 'Local', ids: [id] },
      { id: 'liked', kind: 'collection', title: 'Liked', ids: [] }
    ],
    queue: [{ id, key: 'test' }],
    current: 'test',
    prefs: {
      autoCheckUpdates: false,
      onlineLyrics: false,
      autoResume: false,
      reduce: true,
      hotSearch: false,
      suggest: false,
      output: 'browser',
      followOS: false,
      mute: false,
      shortcutsOn: true
    }
  })
)
const report = (message) =>
  console.log((process.env.GITHUB_ACTIONS ? '::notice::' : '') + backend + ' ' + message)
const first = mac ? 'Meta+Shift+K' : 'Ctrl+Shift+K'
const second = mac ? 'Meta+F8' : 'Ctrl+Shift+J'
let app
async function run() {
  app = await electron.launch({
    args: [resolve('.'), '--mute-audio', ...(mac ? [] : ['--ozone-platform=' + backend])],
    env
  })
  const w = await app.firstWindow()
  w.setDefaultTimeout(10000)
  await w.waitForSelector('main')
  const main = await app.browserWindow(w)
  const state = () =>
    w.evaluate(async () => {
      const s = await window.light.initial()
      return {
        playing: s.playing,
        time: s.time,
        mute: s.prefs.mute,
        keys: s.prefs.commandKeys,
        failed: s.shortcutFailures || [],
        received: s.shortcutReceived || [],
        on: s.prefs.shortcutsOn
      }
    })
  const details = () =>
    app.evaluate(
      ({ BrowserWindow, globalShortcut, app }, keys) => ({
        backend: app.commandLine.getSwitchValue('ozone-platform'),
        focused: !!BrowserWindow.getFocusedWindow(),
        registered: keys.map((k) => globalShortcut.isRegistered(k.replace('Meta+', 'Command+')))
      }),
      [first, second]
    )
  const set = async (patch) => {
    const error = await w.evaluate((patch) => window.light.send({ type: 'settings', patch }), patch)
    assert(!error, String(error))
  }
  const until = async (check, message) => {
    for (let i = 0; i < 55; i++) {
      if (await check()) return
      await delay(100)
    }
    throw Error(message + ' ' + JSON.stringify(await details()) + ' ' + JSON.stringify(await state()))
  }
  const hide = async () => {
    await main.evaluate((win) => win.hide())
    await until(async () => !(await details()).focused, 'background focus')
  }
  const press = async (index) => {
    const info = await details()
    assert(!info.focused, 'A player window still has focus')
    assert(info.registered[index], 'Shortcut missing ' + JSON.stringify(info))
    if (mac)
      execFileSync('python3', ['tests/helpers/press-shortcut.py', ...(index ? ['f8'] : [])], {
        timeout: 6000
      })
    else
      execFileSync('xdotool', ['key', '--delay', '65', index ? 'ctrl+shift+j' : 'ctrl+shift+k'], {
        timeout: 6000
      })
    await delay(300)
  }
  const bind = async (key, id = 'mute') => {
    await set({ keyMute: id === 'mute' ? key : 'Ctrl+M', commandKeys: { [id]: { key, global: true } } })
    await until(async () => (await state()).keys[id]?.key === key, 'saved binding')
    await hide()
    await delay(wayland ? 2200 : 500)
    report('background ' + JSON.stringify(await details()) + ' ' + JSON.stringify(await state()))
  }
  const start = await state()
  if (!mac) assert.equal((await details()).backend, backend)
  await w.evaluate(() => window.light.send({ type: 'toggle' }))
  await until(async () => {
    const s = await state()
    return s.playing && s.time > 0
  }, 'WAV playback did not start')
  report('full renderer, IPC and muted WAV playback ready')
  await bind(first)
  await press(0)
  await until(async () => (await state()).mute !== start.mute, 'first OS chord did not mute')
  assert(!(await details()).focused, 'Mute stole focus')
  assert.deepEqual((await state()).received, ['mute'])
  report('PASS background mute')
  await bind(second)
  assert.deepEqual((await state()).received, [])
  assert(!(await details()).registered[0], 'old combination still registered')
  await press(1)
  await until(async () => (await state()).mute === start.mute, 'rebound OS chord did not restore volume')
  assert((await state()).playing)
  report('PASS live rebind and unmute')
  await bind(first, 'palette')
  await press(0)
  await until(async () => (await w.locator('dialog.command-palette[open]').count()) === 1, 'no palette')
  assert(await main.evaluate((win) => win.isVisible()))
  await w.locator('dialog.command-palette input[role=combobox]').fill('mute')
  await w.keyboard.press('Enter')
  await until(async () => (await state()).mute !== start.mute, 'English command inside global palette')
  report('PASS OS shortcut restored main window and English command executed')
  await hide()
  await delay(wayland ? 2200 : 500)
  await press(0)
  await until(
    async () => (await w.locator('dialog.command-palette[open]').count()) === 1,
    'no palette after second blur'
  )
  await w.keyboard.press('Escape')
  await set({ shortcutsOn: false })
  await hide()
  await delay(600)
  assert(!(await details()).registered.some(Boolean))
  assert.equal((await state()).on, false)
  assert.deepEqual((await state()).received, [])
  report('PASS repeated focus cycle and disable')
}
try {
  await run()
} catch (error) {
  if (process.env.GITHUB_ACTIONS)
    console.error('::error::' + backend + ' ' + String(error.message).replace(/\s+/g, ' ').slice(0, 900))
  throw error
} finally {
  await app?.close()
}
