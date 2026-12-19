// Foreground fixture for a real screen reader. No global keyboard hooks,
// sound recording or screen reader preferences are used by this script.
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import { guideWave } from '../helpers/guide-wave.mjs'

const temp = mkdtempSync(join(tmpdir(), 'lightmusic-listen-'))
const env = {
  ...process.env,
  LIGHTMUSIC_PROFILE: join(temp, 'profile'),
  LIGHTMUSIC_TEST_WINDOWS: 'visible'
}
delete env.ELECTRON_RUN_AS_NODE
let app
try {
  const song = join(temp, '晨光.wav')
  writeFileSync(song, guideWave(120))
  writeFileSync(join(temp, '晨光.lrc'), '[00:00]清晨的风\n[00:06]朝霞升起')
  app = await electron.launch({
    env,
    args: [
      resolve('.'),
      '--mute-audio',
      '--disable-audio-output',
      '--force-renderer-accessibility=complete'
    ]
  })
  const w = await app.firstWindow()
  w.setDefaultTimeout(7000)
  await w.locator('.qs-inline').waitFor()
  await w.evaluate(() =>
    window.light.send({ type: 'settings', patch: { language: 'zh', onlineLyrics: false, reduce: true } })
  )
  await app.evaluate(({ BrowserWindow, dialog }, file) => {
    const win = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('#main'))
    win.on('page-title-updated', (e) => e.preventDefault())
    win.setTitle('LightMusic G12')
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] })
    win.webContents.on('before-input-event', (e, k) => {
      if (k.type !== 'keyDown' || !['F8', 'F9'].includes(k.key) || k.isAutoRepeat) return
      e.preventDefault()
      console.log('G12:' + k.key)
    })
  }, song)
  const start = w.locator('.qs-inline .qs-caption button').first()
  await start.focus()
  console.log(
    'LightMusic G12 · F8 starts a paced keyboard walk after 10 seconds. F9 exits. Or use the controls manually.'
  )
  let stopped = false
  const exit = new Promise((resolve) => {
    const timer = setTimeout(finish, 300000)
    function finish() {
      stopped = true
      clearTimeout(timer)
      resolve()
    }
    w.once('close', finish)
    app.on('console', (message) => {
      if (message.text() === 'G12:F9') finish()
    })
  })
  const walk = async () => {
    await app.waitForEvent('console', { predicate: (message) => message.text() === 'G12:F8', timeout: 0 })
    // Leave enough time to hear the speech between actions. These are
    // listening intervals, not extensions of the DOM assertion timeouts.
    const pause = async (ms) => {
      await Promise.race([w.waitForTimeout(ms), exit])
      if (stopped || !(await w.evaluate(() => document.hasFocus())))
        throw Error('Listening window lost focus')
    }
    const step = async (key, selector, ms) => {
      await pause(ms)
      await w.keyboard.press(key)
      await w.locator(selector).waitFor()
      console.log('G12', selector)
    }
    await pause(10000)
    await start.focus()
    await step('Enter', '.guide .primary:focus', 300)
    await step('Enter', '[data-guide-track]:focus', 14500)
    await step('Enter', 'footer .open-cover.qs-target', 10000)
    const session = await w.evaluate(async () => (await window.light.initial()).session)
    await w.locator('footer .open-cover:focus').waitFor()
    await step('Enter', 'header .collapse:focus', 14500)
    await step('Escape', 'footer .open-cover:focus', 4000)
    await step('Escape', 'main:not(:has(.qs-player))', 12000)
    assert.equal(await w.evaluate(async () => (await window.light.initial()).session), session)
    console.log('G12 walk complete. Record your listening observations separately. F9 exits.')
    await exit
  }
  await Promise.race([walk(), exit])
} finally {
  await app?.close()
  rmSync(temp, { recursive: true, force: true, maxRetries: 4 })
}
