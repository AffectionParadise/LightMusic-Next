import { app, globalShortcut } from 'electron'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { setTimeout as delay } from 'node:timers/promises'
import { backgroundCommands } from '../../src/main/windows/commandShortcuts'
import { acceleratorFor, applyCommandKeys } from '../../src/shared/commandKeys'
import { shortcuts } from '../../src/shared/keys'

const report = (message) => console.log((process.env.GITHUB_ACTIONS ? '::notice::' : '') + message)
const calls = []
const bg = backgroundCommands((id) => calls.push(id))
const nativeKey = process.platform === 'darwin' ? 'Meta+Shift+K' : 'Ctrl+F8'
const accelerator = acceleratorFor(nativeKey, process.platform)
const occupied = 'Ctrl+F9'
const prefs = { ...shortcuts, shortcutsOn: true, commandKeys: {} }
app
  .whenReady()
  .then(async () => {
    console.log('Electron', process.versions.electron, process.platform, process.arch, accelerator)
    assert(
      applyCommandKeys(prefs, {
        commandKeys: {
          palette: { key: nativeKey, global: true },
          like: { key: occupied, global: true },
          pitch: { key: 'Ctrl+F10' }
        }
      })
    )
    assert(globalShortcut.register(occupied, () => calls.push('other')))
    try {
      assert.deepEqual(bg.sync(prefs), ['like'])
      assert(globalShortcut.isRegistered(accelerator))
      assert(!globalShortcut.isRegistered('Ctrl+F10'))
      bg.release()
      assert(!globalShortcut.isRegistered(accelerator))
      assert(globalShortcut.isRegistered(occupied))
      globalShortcut.unregister(occupied)
      assert.deepEqual(bg.sync(prefs), [])
      assert(globalShortcut.isRegistered(occupied))
      report('PASS real registration, conflict isolation, release and rebind')
      assert(globalShortcut.isRegistered(accelerator))
      // Allow macOS to enter the application event loop after app.whenReady.
      await delay(250)
      const win = process.platform === 'win32'
      await promisify(execFile)(
        win ? process.env.LIGHTMUSIC_PWSH || 'pwsh.exe' : 'python3',
        win
          ? ['-NoProfile', '-NonInteractive', '-File', 'tests/helpers/press-shortcut.ps1']
          : ['tests/helpers/press-shortcut.py'],
        { windowsHide: true, timeout: 6000 }
      )
      for (let i = 0; i < 40 && !calls.length; i++) await delay(50)
      await delay(150)
      assert.deepEqual(calls, ['palette'])
      report('PASS ' + accelerator + ' delivered exactly once')
      if (process.platform === 'darwin') {
        assert(
          applyCommandKeys(prefs, {
            commandKeys: { mute: { key: 'Meta+F8', global: true } },
            keyMute: 'Meta+F8'
          })
        )
        assert.deepEqual(bg.sync(prefs), [])
        assert(!globalShortcut.isRegistered(accelerator))
        assert(globalShortcut.isRegistered('Command+F8'))
        await delay(250)
        await promisify(execFile)('python3', ['tests/helpers/press-shortcut.py', 'f8'], { timeout: 6000 })
        for (let i = 0; i < 40 && calls.length === 1; i++) await delay(50)
        await delay(150)
        assert.deepEqual(calls, ['palette', 'mute'])
        report('PASS Command+F8 delivered exactly once after live rebind')
      }
      prefs.shortcutsOn = false
      assert.deepEqual(bg.sync(prefs), [])
      assert(!globalShortcut.isRegistered(accelerator))
      assert(!globalShortcut.isRegistered(occupied))
      if (process.platform === 'darwin') assert(!globalShortcut.isRegistered('Command+F8'))
      report('PASS OS hotkey delivered exactly once, shortcuts disabled and unregistered')
    } finally {
      bg.release()
      globalShortcut.unregister(occupied)
    }
  })
  .then(
    () => app.exit(0),
    (err) => {
      console.error(err)
      if (process.env.GITHUB_ACTIONS)
        console.log('::error::' + String(err.message).replace(/\r?\n/g, ' ').slice(0, 600))
      app.exit(1)
    }
  )
