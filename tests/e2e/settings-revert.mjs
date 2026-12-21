import { _electron as electron } from 'playwright'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import assert from 'node:assert/strict'

const profile = mkdtempSync(join(tmpdir(), 'lm-settings-revert-'))
const shots = resolve('.scratch/runs/revert')
mkdirSync(shots, { recursive: true })
writeFileSync(
  join(profile, 'library.json'),
  JSON.stringify({
    version: 1,
    lists: [],
    data: {},
    prefs: { autoCheckUpdates: false }
  })
)
const env = { ...process.env, LIGHTMUSIC_TEST_WINDOWS: 'hidden', LIGHTMUSIC_PROFILE: profile }
delete env.ELECTRON_RUN_AS_NODE
const launch = () => electron.launch({ args: [resolve('.'), '--mute-audio'], env })
const errors = []
const app = await launch()
const w = await app.firstWindow()
w.setDefaultTimeout(8000)
w.on('pageerror', (error) => errors.push(error.message))
const send = (c) => w.evaluate((c) => window.light.send(c), c)
const state = () =>
  w.evaluate(async () => {
    const { prefs, scenes, wallpaper } = await window.light.initial()
    return { prefs, scenes, wallpaper }
  })
const click = (name) => w.getByRole('button', { name, exact: true }).first().click()
const closed = () => w.locator('.backdrop.settings').waitFor({ state: 'detached' })
const picture = {
  source: 'solid',
  motion: 'still',
  hue: 0,
  shade: 36,
  blur: 19,
  saturation: 100,
  brightness: 100
}
const style = (mode, data) => send({ type: 'effectProfile', mode, payload: JSON.stringify(data) })
const patch = (patch) => send({ type: 'settings', patch })
const nav = w.locator('.pref-grid nav')
const graphics = nav.getByRole('button', { name: /^(动画与性能|Motion & performance)$/ })
const group = () =>
  graphics.evaluate((button) => {
    let group = button.previousElementSibling
    while (group && !group.matches('.pref-category')) group = group.previousElementSibling
    return group?.textContent
  })
let saved
try {
  await w.locator('main').waitFor()
  await w.waitForTimeout(450)
  await w.keyboard.press('Escape')
  await w.evaluate(() => {
    window.revertErrors = []
    new MutationObserver(() => {
      const text = document.querySelector('.toast')?.innerText
      if (text && /参数不正确|还原失败|Revert failed|操作失败/.test(text)) window.revertErrors.push(text)
    }).observe(document.body, { subtree: true, childList: true, characterData: true })
  })
  const initial = await state()
  await click('设置')
  assert.equal(await group(), '界面')
  await click('还原设置')
  await closed()
  assert.deepEqual(await state(), initial)
  console.log('PASS unchanged settings with empty effect profiles')
  await style('sonnet', { scale: 1.2, tuning: { render: { scale: 1.5 } } })
  await send({ type: 'picture', key: 'home', value: picture })
  await patch({ visualizerFps: 90, lyricRenderScale: 1.5 })
  await click('设置')
  const original = await state()
  assert.equal(original.prefs.foliaProfiles.sonnet.scale, 1.2)
  await graphics.click()
  await w.locator('.graphics-presets button').first().click()
  await w.waitForFunction(() => window.light.initial().then((s) => s.prefs.powerSave))
  await w.screenshot({ path: join(shots, 'interface.png') })
  await style('sonnet', {})
  await style('tune', { scale: 0.75 })
  await send({ type: 'picture', key: 'home', value: { ...picture, shade: 81 } })
  await send({ type: 'picture', key: 'player', value: picture })
  await patch({ language: 'en', fontSize: original.prefs.fontSize + 1, backgroundThrottling: true })
  await nav.getByText('Motion & performance', { exact: true }).waitFor()
  assert.equal(await group(), 'Interface')
  const modified = await state()
  assert.equal(modified.prefs.visualizerFps, 30)
  assert.equal(modified.scenes.home.shade, 81)
  assert.equal(modified.prefs.foliaProfiles.tune.scale, 0.75)
  await click('Revert')
  await closed()
  assert.deepEqual(await state(), original)
  console.log('PASS bilingual navigation and exact restore of profiles, preferences and scene overrides')
  await click('设置')
  await graphics.click()
  await w.locator('.graphics-presets button').nth(1).click()
  await w.waitForFunction(() => window.light.initial().then((s) => s.prefs.visualizerFps === 60))
  await click('完成')
  saved = await state()
  assert.equal(saved.prefs.visualizerFps, 60)
  await click('设置')
  await graphics.click()
  await click('恢复本页默认值')
  await click('确认恢复')
  await w.waitForFunction(() => window.light.initial().then((s) => s.prefs.visualizerFps === 0))
  await click('还原设置')
  await closed()
  assert.deepEqual(await state(), saved)
  assert.deepEqual(await w.evaluate(() => window.revertErrors), [])
  assert.deepEqual(errors, [])
  console.log('PASS Done establishes a new baseline, page reset is reversible, no invalid-argument toast')
} catch (error) {
  await w.screenshot({ path: join(shots, 'failure.png') }).catch(() => {})
  console.error(errors)
  throw error
} finally {
  await app.close()
}
const restart = await launch()
try {
  const w = await restart.firstWindow()
  await w.locator('main').waitFor()
  const data = await w.evaluate(() => window.light.initial())
  assert.equal(data.prefs.visualizerFps, 60)
  assert.deepEqual(data.prefs.foliaProfiles, saved.prefs.foliaProfiles)
  assert.deepEqual(data.scenes, saved.scenes)
  console.log('PASS restored scene and nested profile survive restart')
} finally {
  await restart.close()
}
