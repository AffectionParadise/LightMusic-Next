// 只在本地 Windows 桌面运行。合成后的亮点不会出现在 capturePage() 中。
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { release } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import { scaleArgs } from '../helpers/window-motion-model.mjs'
import { temporaryProfile } from '../helpers/electron-session.mjs'

const build = Number(release().split('.')[2])
assert.equal(process.platform, 'win32', '需要 Windows 本地桌面')
assert(process.argv.includes('--desktop-pixels'), 'Supply --desktop-pixels on a local desktop')
const { checkWindowPixels } = await import('../helpers/window-edge-pixels.mjs')
await using profile = await temporaryProfile('lm-corner-pixels-')
const prefs = {
  playerMaterial: 'follow', material: 'none', shadow: true, mainTop: true, autoCheckUpdates: false,
  hotSearch: false, suggest: false, autoResume: false, onlineLyrics: false, reduce: true
}
writeFileSync(join(profile.path, 'library.json'), JSON.stringify({ version: 1, data: {}, lists: [], prefs }))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'visible' }
delete env.ELECTRON_RUN_AS_NODE
const args = [resolve('.'), '--mute-audio', '--disable-audio-output', ...scaleArgs(env.LIGHTMUSIC_WINDOW_AUDIT)]
const app = await electron.launch({ env, args })
try {
  const page = await app.firstWindow()
  await page.locator('main').waitFor()
  const win = await app.browserWindow(page)
  assert.equal(await app.evaluate(({ nativeTheme }) => nativeTheme.shouldUseHighContrastColors), false,
    'Turn off high contrast before checking the hidden border')
  await win.evaluate((w) => {
    w.setSize(760, 530)
    w.center()
  })
  const send = (cmd) => page.evaluate((cmd) => window.light.send(cmd), cmd)
  const patch = async (patch) => {
    await send({ type: 'settings', patch })
    await page.waitForFunction(async (expected) => {
      const { prefs } = await window.light.initial()
      return Object.entries(expected).every(([key, value]) => prefs[key] === value)
    }, patch)
  }
  const check = async (label, compatibility = false) => {
    try {
      const material = await page.evaluate(async () => (await window.light.initial()).materialActive)
      const mode = compatibility || build < 22000 ? 'clip' : material ? 'material' : 'system'
      await checkWindowPixels(app, page, label, mode, { resizeBacking: compatibility })
    } catch (error) {
      if (!process.env.LIGHTMUSIC_WINDOW_AUDIT) throw error
      // 硬件验收保留失败退出码，并继续检查其他材质，不能用后续成功覆盖已发现的异常。
      process.exitCode = 1
      console.error('FAIL', label, error.message)
    }
  }
  await check('startup')
  for (const material of ['mica', 'acrylic', 'none']) {
    await patch({ material })
    assert.equal(await page.evaluate(async () => (await window.light.initial()).materialActive),
      build >= 22621 && material !== 'none', material)
    await check(material)
    if (build >= 22621 && material === 'mica') {
      await patch({ followOS: false, appearanceMode: 'light' })
      await check('light mica')
      await patch({ appearanceMode: 'dark' })
      await check('dark mica')
      const state = () => page.evaluate(() => window.light.initial())
      const base = (await state()).prefs.theme
      await send({
        type: 'copyTheme', id: base, name: '边框校验', mode: 'DARK', image: false,
        background: '#184d44', accent: '#99eeff', textPrimary: '#eff4fc',
        lyricHighlight: '#72dec5', spectrum: '#89ccff'
      })
      const copy = (await state()).prefs.theme
      assert.notEqual(copy, base)
      await check('copied theme')
      await send({ type: 'archiveTheme', id: copy })
      assert.notEqual((await state()).prefs.theme, copy)
      await check('archived theme')
    }
  }
  if (build >= 22621) {
    await patch({ playerMaterial: 'acrylic' })
    for (const visible of [true, false]) {
      await page.locator(visible ? 'footer .open-cover' : 'header .collapse').click()
      await page.locator('main.full').waitFor({ state: visible ? 'visible' : 'detached' })
      await page.waitForFunction(async (shown) => (await window.light.initial()).materialActive === shown, visible)
      await check(visible ? 'player acrylic' : 'leave player')
    }
  }
  await patch({ shadow: false })
  await check('without shadow')
  await patch({ shadow: true, mainCornerCompatibility: true })
  await check('compatibility', true)
  await patch({ mainCornerCompatibility: false })
  await check('system')
  await send({ type: 'max' })
  await page.waitForFunction(async () => (await window.light.initial()).maximized)
  await send({ type: 'max' })
  await page.waitForFunction(async () => !(await window.light.initial()).maximized)
  await check('unmaximize')
} finally {
  await app.close()
}
