import assert from 'node:assert/strict'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'

// Use real window coordinates and real compositor pixels. The only injected
// failure is a separate pass returning an empty image from the mini surface.
async function exercise(scale, software) {
  const profile = mkdtempDisposableSync(join(tmpdir(), 'lm-mini-screen-'))
  const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
  delete env.ELECTRON_RUN_AS_NODE
  writeFileSync(join(profile.path, 'library.json'), JSON.stringify({
    version: 1, data: {}, lists: [], queue: [],
    bounds: { mini: { x: -14000, y: 9000, width: 461, height: 88 } },
    prefs: { startup: 'mini', miniWidth: 461, miniHide: false, reduce: true,
      autoResume: false, hotSearch: false, suggest: false, autoCheckUpdates: false }
  }))
  const launch = () => electron.launch({
    args: [resolve('.'), '--mute-audio', '--force-device-scale-factor=' + scale, ...(software ? ['--disable-gpu'] : [])],
    env
  })
  let app
  async function inspect() {
    for (let i = 0; i < 100; i++) {
      const result = await app.evaluate(async ({ BrowserWindow, screen, app }) => {
        const find = (role) => BrowserWindow.getAllWindows().find((win) => win.webContents.getURL().endsWith('#' + role))
        const win = find('mini')
        if (!win?.isVisible() || win.isMinimized() || find('main')?.isVisible()) return
        const box = win.getBounds()
        const monitor = screen.getDisplayMatching(box)
        const { workArea: area, scaleFactor } = monitor
        const frame = await win.webContents.capturePage({ x: 36, y: 36, width: 4, height: 4 })
        return { box, area, scaleFactor, alpha: frame.toBitmap()[3], id: win.id,
          gpu: app.getGPUFeatureStatus().gpu_compositing, accelerated: app.isHardwareAccelerationEnabled(),
          background: win.getBackgroundColor() }
      })
      if (result?.alpha === 255) {
        const { box: b, area: a } = result
        assert.ok(b.x >= a.x - 2 && b.y >= a.y - 2 && b.x + b.width <= a.x + a.width + 2 &&
          b.y + b.height <= a.y + a.height + 2, JSON.stringify(result))
        assert.ok(Math.abs(b.width - 461) <= 2 && Math.abs(b.height - 88) <= 2)
        return result
      }
      await new Promise((resolve) => setTimeout(resolve, 50))
    }
    assert.fail('Expected a visible, painted mini strip on the current monitor')
  }
  try {
    app = await launch()
    const first = await inspect()
    assert.equal(first.scaleFactor, scale)
    console.log('Mini startup', first)
    const main = app.windows().find((page) => page.url().endsWith('#main'))
    await main.waitForSelector('main', { state: 'attached' })
    const send = (command) => main.evaluate((command) => window.light.send(command), command)
    const change = async (miniCompatibility) => {
      await send({ type: 'main' })
      await send({ type: 'settings', patch: { miniCompatibility } })
      await send({ type: 'mini' })
      return inspect()
    }
    const opaque = await change(true)
    assert.equal(opaque.background.toLowerCase(), '#101927')
    if (software) {
      assert.match(first.gpu, /disabled|software|unavailable/)
      assert.equal(opaque.id, first.id)
      await app.close()
      app = await launch()
      const restart = await inspect()
      assert.equal(restart.background, opaque.background)
      const page = app.windows().find((w) => w.url().endsWith('#main'))
      await page.waitForSelector('main', { state: 'attached' })
      assert.equal(await page.evaluate(async () => (await window.light.initial()).prefs.miniCompatibility), true)
    } else {
      const restored = await change(false)
      console.log('Automatic selection', restored)
      if (!restored.accelerated || !restored.gpu.startsWith('enabled')) {
        assert.equal(restored.background, opaque.background)
        return
      }
      assert.notEqual(restored.id, opaque.id)
      assert.notEqual(restored.background, opaque.background)
      await send({ type: 'main' })
      await app.evaluate(({ BrowserWindow, nativeImage }, id) => {
        globalThis.missingMiniFrames = 0
        BrowserWindow.fromId(id).webContents.capturePage = async () => {
          globalThis.missingMiniFrames++
          return nativeImage.createEmpty()
        }
      }, restored.id)
      const replacement = app.waitForEvent('window', { timeout: 8000 })
      await send({ type: 'mini' })
      await replacement
      const rescued = await inspect()
      assert.notEqual(rescued.id, restored.id)
      assert.equal(rescued.background, opaque.background)
      assert.equal(await app.evaluate(() => globalThis.missingMiniFrames), 2)
      assert.equal(await main.evaluate(async () => (await window.light.initial()).prefs.miniCompatibility), false)
      console.log('PASS empty compositor frames recovered with one opaque window')
    }
  } finally {
    await app?.close()
    profile.remove()
  }
}

if (process.platform === 'win32') {
  await exercise(1.25, false)
  await exercise(1.5, true)
}
