import '../helpers/test-output.mjs'
import { _electron as electron } from 'playwright'
import assert from 'node:assert/strict'
import { regularFields, regularDefaults, spaciousDefaults } from '../../src/shared/regularAppearance.ts'
import { join, resolve } from 'node:path'
import { mkdirSync, mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'

const profile = mkdtempDisposableSync(join(tmpdir(), 'lm-regular-'))
const data = join(profile.path, 'profile')
mkdirSync(data)
const env = { ...process.env, LIGHTMUSIC_PROFILE: data, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const prefs = {
  style: 'normal', followSystemMotion: false, autoCheckUpdates: false, translation: true, romaji: false,
  lyricAlign: 'center', fontSize: 31, follow: 3, lyricReadingFirst: false, lyricHideOriginal: false
}
writeFileSync(join(data, 'library.json'), JSON.stringify({
  version: 1, lists: [{ id: 'local', kind: 'local', title: '本地音乐', ids: [] }], data: {}, prefs
}))

let app, w
async function launch() {
  app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
  w = await app.firstWindow()
  w.setDefaultTimeout(10000)
  await w.locator('main').waitFor()
  await w.keyboard.press('Escape')
}
const click = name => w.getByRole('button', { name, exact: true }).first().click()

try {
  await launch()
  const panel = w.frameLocator('.fx-parameters iframe[data-ready]')
  const get = () => w.evaluate(async () => (await window.light.initial()).prefs.regularLook)
  const row = key => panel.locator('.st-row:has([data-regular="' + key + '"])')
  const folds = panel.locator('[data-settings-fold]')
  const words = w.locator('.fx-screen .words')
  const active = words.locator('.line.now').first()
  const style = key => words.evaluate((el, key) => getComputedStyle(el).getPropertyValue('--lr-' + key), key)
  const preview = () => active.locator('.word').first().evaluate(el => el.style.getPropertyValue('--progress'))
  await click('歌词选项')
  await w.getByRole('menuitem', { name: '歌词样式' }).click()
  await w.locator('[data-edit=normal]').click()
  await w.locator('.fx-screen .line.now .word').first().waitFor()
  await w.waitForTimeout(380)
  const result = await w.evaluate(async () => {
    const list = document.querySelector('.fx-screen .lyric-scroll')
    const line = list.querySelector('.line.now')
    const top = line.getBoundingClientRect().top
    const begin = performance.now()
    let count = 0
    let changed = 0
    let moving = 0
    let worst = 0
    let prev = ''
    let prevTop = top
    let elapsed = 0
    let gap = 0
    while (performance.now() - begin < 5200) {
      await new Promise(requestAnimationFrame)
      const mark = [...list.querySelectorAll('.line.now .word')].map(el => el.style.getPropertyValue('--progress')).join(',')
      const now = performance.now() - begin
      const y = line.getBoundingClientRect().top
      if (Math.abs(prevTop - y) > 0.1) moving++
      worst = Math.max(worst, Math.abs(prevTop - y))
      if (mark !== prev) {
        changed++
        gap = Math.max(gap, now - elapsed)
        elapsed = now
      }
      count++
      prev = mark
      prevTop = y
    }
    return { count, changed, moving, worst, gap }
  })

  console.log('preview 5.2s', JSON.stringify(result))
  assert.ok(result.changed > 50 && result.moving > 5, 'the highlight and row must move over multiple frames')
  await click('暂停预览')
  await w.waitForTimeout(140)
  const paused = await preview()
  await w.waitForTimeout(440)
  assert.equal(await preview(), paused)
  await click('继续预览')
  await w.waitForTimeout(400)
  assert.notEqual(await preview(), paused)
  // Follow the same visible phrase while the example clock wraps. The
  // previous and next lines should also keep their current screen positions.
  const seam = await words.evaluate(async el => {
    const until = performance.now() + 22000
    let last
    while (performance.now() < until) {
      await new Promise(requestAnimationFrame)
      const line = el.querySelector('.line.now')
      const current = {
        index: Number(line.dataset.index), text: line.innerText,
        y: line.getBoundingClientRect().top, prior: line.previousElementSibling?.innerText
      }
      if (last && current.index < last.index) return { last, current }
      last = current
    }
  })
  assert.ok(seam && seam.last.text === seam.current.text && seam.last.prior === seam.current.prior)
  assert.ok(Math.abs(seam.last.y - seam.current.y) < 2, JSON.stringify(seam))
  console.log('PASS sample loop seam', seam.current.y - seam.last.y)
  await panel.getByText('舒展', { exact: true }).first().click()
  await w.locator('.fx-screen [data-spacious] [data-singer]').first().waitFor()
  assert.equal(await style('anchor'), spaciousDefaults.anchor + '%')
  assert.equal(await style('feather'), spaciousDefaults.feather / 100 + 'em')
  assert.deepEqual(await get(), regularDefaults)
  await panel.getByText('经典', { exact: true }).first().click()
  await w.locator('.fx-screen [data-spacious]').waitFor({ state: 'detached' })
  assert.equal(await style('anchor'), '46%')
  assert.equal(await folds.count(), 6)
  const expected = { ...regularDefaults }
  const visited = new Set()
  for (let i = 0; i < 6; i++) {
    const group = folds.nth(i)
    const button = group.locator(':scope > button')
    await button.click()
    await group.locator('[data-regular]').first().waitFor()
    await w.waitForTimeout(350)
    const keys = await group.locator('[data-regular]').evaluateAll(labels => labels.map(el => el.dataset.regular))
    for (const key of keys) {
      assert.ok(!visited.has(key), key)
      visited.add(key)
      if (regularFields[key]) {
        const control = row(key).locator('input[type=range]')
        assert.equal(await control.inputValue(), String(expected[key]), key)
        const direction = expected[key] === regularFields[key][3] ? -1 : 1
        expected[key] += direction * (key === 'weight' ? 50 : 1)
        await control.press(direction === 1 ? 'ArrowRight' : 'ArrowLeft')
        assert.equal(await control.inputValue(), String(expected[key]), key)
      } else {
        const control = row(key).getByRole('switch')
        await control.click()
        assert.ok(await control.isChecked(), key)
        expected[key] = true
      }
    }
    console.log('PASS', keys.join(', '))
    await button.click()
  }
  assert.deepEqual([...visited].sort(), Object.keys(expected).sort())
  assert.equal(await style('weight'), '750')
  assert.equal(await style('anchor'), '47%')
  assert.ok(await words.locator('[data-singer=both]').count())
  assert.deepEqual(await get(), regularDefaults)
  await click('保存')
  await w.locator('.fx-workspace').waitFor({ state: 'detached' })
  assert.deepEqual(await get(), expected)
  await app.close()
  await launch()
  assert.deepEqual(await get(), expected)
  await click('歌词选项')
  await w.getByRole('menuitem', { name: '歌词样式' }).click()
  await w.locator('[data-edit=normal]').click()
  await w.locator('.fx-parameters iframe[data-ready]').waitFor()
  await click('恢复默认')
  await w.locator('.fx-screen [data-spacious]').waitFor({ state: 'detached' })
  await click('保存')
  await w.locator('.fx-workspace').waitFor({ state: 'detached' })
  assert.deepEqual(await get(), regularDefaults)
  console.log('PASS custom settings, restart and restore')
} finally {
  await app?.close()
  profile.remove()
}
