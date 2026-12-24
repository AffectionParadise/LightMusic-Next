import assert from 'node:assert/strict'
import { mkdtempDisposableSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { setTimeout as sleep } from 'node:timers/promises'
import { _electron as electron } from 'playwright'

const profile = mkdtempDisposableSync(join(tmpdir(), 'lm-island-platform-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'visible' }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ args: [resolve('.'), '--mute-audio', '--disable-audio-output'], env })
try {
  const w = await app.firstWindow()
  await w.waitForSelector('main')
  const displays = await app.evaluate(({ screen }) =>
    screen.getAllDisplays().map((display) => ({
      id: display.id,
      bounds: display.bounds,
      workArea: display.workArea,
      scaleFactor: display.scaleFactor
    }))
  )
  const island = app.waitForEvent('window')
  await w.evaluate(() => window.light.send({ type: 'island' }))
  const strip = await island
  await strip.locator('.island-expand').waitFor()
  const state = await app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find((item) => item.webContents.getURL().endsWith('#island'))
    if (!win) throw Error('island window missing')
    return {
      platform: process.platform,
      bounds: win.getBounds(),
      alwaysOnTop: win.isAlwaysOnTop(),
      allWorkspaces: win.isVisibleOnAllWorkspaces()
    }
  })
  assert.equal(state.alwaysOnTop, true)
  assert.equal(state.allWorkspaces, false)
  assert.ok(
    displays.some(
      (display) =>
        state.bounds.x >= display.workArea.x - 1 &&
        state.bounds.y >= display.workArea.y - 1 &&
        state.bounds.x + state.bounds.width <= display.workArea.x + display.workArea.width + 1 &&
        state.bounds.y + state.bounds.height <= display.workArea.y + display.workArea.height + 1
    )
  )
  console.log('PASS island platform policy', state.platform, state, 'displays', displays.length)
  if (displays.length < 2) {
    console.log('SKIP multi-display seam probe: two displays are required')
  } else {
    const scales = new Set(displays.map((display) => display.scaleFactor))
    console.log('PASS multi-display inventory', displays.length, [...scales])
  }
  console.log(
    'MANUAL real-game check: start an exclusive or borderless fullscreen game, verify the island is behind it, then Alt+Tab back and confirm it restores without focus theft.'
  )
  await strip.close()
  await w.waitForFunction(async () => !(await window.light.initial()).island)
  await sleep(50)
} finally {
  await app.close()
  profile.remove()
}
