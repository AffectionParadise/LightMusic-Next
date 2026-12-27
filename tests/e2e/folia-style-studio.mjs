// Run against a built app. All edits, audio and saved settings stay in the test profile.
import assert from 'node:assert/strict'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import { guideWave } from '../helpers/guide-wave.mjs'

using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-folia-style-'))
const ids = ['a'.repeat(64), 'b'.repeat(64)]
const data = {}
for (const [index, id] of ids.entries()) {
  const path = join(profile.path, id + '.wav')
  writeFileSync(path, guideWave(35))
  writeFileSync(join(profile.path, id + '.lrc'), '[00:00.00]Test ' + index + '\n[00:04.00]Light')
  data[id] = { id, path, title: 'Test ' + index, artist: 'QA', format: 'WAV', duration: 35, qualityChecked: true }
}
writeFileSync(join(profile.path, 'library.json'), JSON.stringify({
  version: 1, data, lists: [{ id: 'local', kind: 'local', title: 'QA', ids }],
  current: ids[0], queue: ids.map(id => ({ id, key: id })),
  prefs: { autoCheckUpdates: false, onlineLyrics: false, hotSearch: false, output: 'browser',
    style: 'sonnet', foliaAutoHide: false, autoResume: false, followOS: false, followSystemMotion: false }
}))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const launch = () => electron.launch({ args: [resolve('.'), '--mute-audio'], env })
const particles = 'mod:lizi-001-particles:stage'

async function edit(page) {
  const loc = selector => page.locator(selector)
  const send = command => page.evaluate(cmd => window.light.send(cmd), command)
  await loc('main > header').waitFor()
  await send({ type: 'play', ids })
  await page.getByRole('button', { name: '打开播放页' }).click()
  await loc('main > iframe.folia[data-stage-state=ready]').waitFor()
  await loc('.folia-launch').click()
  await loc('.folia-current button:last-child').click()
  await loc('.fx-workspace[data-mode=sonnet]').waitFor()
  const controls = page.frameLocator('.fx-parameters iframe[data-ready]')
  const preview = loc('.fx-screen iframe[data-stage-state=ready]')
  const original = await preview.elementHandle()
  await loc('.fx-play').click()
  await send({ type: 'play', ids, index: 1 })
  await loc('.fx-sample[data-running=false] span').filter({ hasText: 'Test 1' }).waitFor()
  assert.ok(await original.evaluate(frame => frame.isConnected), 'a track change must not recreate the stage')

  const search = loc('.fx-finder input')
  await controls.locator('input[type=range]').first().press('Control+f')
  await loc('.fx-finder input:focus').waitFor()
  await search.fill('镜头')
  await controls.locator('[data-found]').filter({ hasText: '镜头' }).waitFor()
  await search.press('Escape')
  await controls.locator('[data-found]').waitFor({ state: 'detached' })
  await search.press('Escape')
  await loc('.style-tune-current:focus').waitFor()
  console.log('PASS live preview, quick tuning, parameter lookup and Escape')

  const open = id => loc('[data-edit="' + id + '"]').click()
  await open(particles)
  const stage = page.frameLocator('.fx-screen iframe').locator('[data-folium-kind=visualizer]').first()
  await stage.waitFor()
  const width = () => stage.evaluate(el => el.getBoundingClientRect().width)
  const initial = await width()
  await controls.getByRole('slider', { name: '舞台缩放', exact: true }).press('PageUp')
  const frame = await (await preview.elementHandle()).contentFrame()
  await frame.waitForFunction(() => {
    const el = document.querySelector('[data-folium-kind=visualizer]')
    return el && getComputedStyle(el).scale === '1.1'
  })
  assert.ok(Math.abs(await width() / initial - 1.1) < 0.002)
  const save = () => loc('.fx-actions .pill:not(.primary)').click()
  await save()
  await loc('[data-edit="' + particles + '"]:focus').waitFor()

  await open('tune')
  const words = controls.getByLabel('着色词语', { exact: true })
  // Drop the transient preview notification. Saving must still collect the
  // current text from the inspector, just like an uncommitted numeric edit.
  await words.evaluate(() => {
    const post = MessagePort.prototype.postMessage
    MessagePort.prototype.postMessage = function (message, ...rest) {
      if (typeof message?.keywords === 'string' && !message.profile) return
      return post.call(this, message, ...rest)
    }
  })
  await words.fill('Light,Test')
  await save()
  await loc('.style-tools').getByText('已调整', { exact: true }).click()
  await page.waitForFunction(() => document.querySelectorAll('[data-edit]').length === 2)
  const prefs = await page.evaluate(async () => (await window.light.initial()).prefs)
  assert.equal(prefs.style, 'sonnet')
  assert.equal(prefs.tuneKeywords, 'Light,Test')
  assert.equal(prefs.foliaProfiles[particles].scale, 1.1)
  console.log('PASS visual zoom, isolated keywords and filtered styles')
}

for (const first of [true, false]) {
  const app = await launch()
  try {
    const page = await app.firstWindow()
    page.setDefaultTimeout(15000)
    if (first) await edit(page)
    else {
      await page.locator('main > header').waitFor()
      const prefs = await page.evaluate(async () => (await window.light.initial()).prefs)
      assert.equal(prefs.foliaProfiles[particles].scale, 1.1)
      assert.equal(prefs.tuneKeywords, 'Light,Test')
      console.log('PASS saved settings after process restart')
    }
  } finally {
    await app.close()
  }
}
