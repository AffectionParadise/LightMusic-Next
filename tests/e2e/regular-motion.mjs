import '../helpers/test-output.mjs'
import { _electron as electron } from 'playwright'
import assert from 'node:assert/strict'
import { adjustRegular } from '../helpers/regular-controls.mjs'
import { regularDefaults, spaciousDefaults } from '../../src/shared/regularAppearance.ts'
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
  // 示例时钟循环时跟踪同一句可见歌词。前后两行也应保持屏幕位置。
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
      if (last && current.index < last.index) {
        // 越过旧定位动画的最长时段，防止首帧正确、下一帧又被旧动画拉走。
        const end = performance.now() + 480
        let drift = Math.abs(last.y - current.y)
        while (performance.now() < end) {
          await new Promise(requestAnimationFrame)
          drift = Math.max(drift, Math.abs(last.y - line.getBoundingClientRect().top))
        }
        return { last, current, drift }
      }
      last = current
    }
  })
  assert.ok(seam && seam.last.text === seam.current.text && seam.last.prior === seam.current.prior)
  assert.ok(Math.abs(seam.last.y - seam.current.y) < 2, JSON.stringify(seam))
  assert.ok(seam.drift < 2, JSON.stringify(seam))
  console.log('PASS sample loop seam', seam.current.y - seam.last.y)
  await panel.getByText('舒展', { exact: true }).first().click()
  await w.locator('.fx-screen [data-spacious] [data-singer]').first().waitFor()
  assert.equal(await style('anchor'), spaciousDefaults.anchor + '%')
  assert.equal(await style('feather'), spaciousDefaults.feather / 100 + 'em')
  assert.deepEqual(await get(), regularDefaults)
  await panel.getByText('经典', { exact: true }).first().click()
  await w.locator('.fx-screen [data-spacious]').waitFor({ state: 'detached' })
  assert.equal(await style('anchor'), '46%')
  const expected = await adjustRegular(w, panel)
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
  const controls = () => w.frameLocator('.fx-parameters iframe[data-ready]')
  const preset = () => controls().locator('.st-row:has([data-regular-preset])')
  const pick = name => preset().getByText(name, { exact: true }).click()
  const field = key => controls().locator('.st-row:has([data-regular="' + key + '"])')
  const values = () => controls().locator('[data-settings-fold] [data-regular]').evaluateAll(labels =>
    Object.fromEntries(labels.map(label => {
      const row = label.closest('.st-row')
      const slider = row.querySelector('input[type=range]')
      return [label.dataset.regular, slider ? Number(slider.value) : row.querySelector('[role=switch]').checked]
    })))
  await field('fontSize').locator('input[type=range]').press('ArrowRight')
  for (const label of ['舒展', '经典', '自定义', '舒展']) {
    await pick(label)
    assert.deepEqual(await values(), label === '舒展' ? spaciousDefaults : label === '经典' ? regularDefaults : expected)
    assert.equal(await field('fontSize').locator('input[type=range]').inputValue(), '32')
  }
  await click('保存')
  await w.locator('.fx-workspace').waitFor({ state: 'detached' })
  assert.deepEqual(await get(), { ...spaciousDefaults, custom: expected })
  await app.close()
  await launch()
  const reopen = async () => {
    await click('歌词选项')
    await w.getByRole('menuitem', { name: '普通歌词参数' }).click()
    await preset().waitFor()
  }
  await reopen()
  await pick('自定义')
  assert.deepEqual(await values(), expected)
  const finder = w.locator('.fx-finder input')
  await finder.fill('背景行模糊')
  await field('blur').locator('.exact-readout').click()
  await field('blur').locator('input[type=number]').fill('149')
  await click('恢复默认')
  await w.locator('.fx-screen [data-spacious]').waitFor({ state: 'detached' })
  assert.deepEqual(await values(), regularDefaults)
  assert.ok(await preset().locator('button').filter({ hasText: '自定义' }).isDisabled())
  assert.equal(await finder.inputValue(), '')
  assert.equal(await controls().locator('[data-found]').count(), 0)
  assert.equal(await field('fontSize').locator('input[type=range]').inputValue(), '28')
  await w.locator('.fx-close').click()
  await w.locator('.fx-workspace').waitFor({ state: 'detached' })
  assert.deepEqual(await get(), { ...spaciousDefaults, custom: expected })
  await reopen()
  // 精确输入未按回车便切换预设时，失焦提交的数值也应进入可恢复的快照。
  await finder.fill('背景行模糊')
  await field('blur').locator('.exact-readout').click()
  await field('blur').locator('input[type=number]').fill('149')
  await pick('经典')
  await pick('自定义')
  assert.deepEqual(await values(), { ...spaciousDefaults, blur: 149 })
  await click('恢复默认')
  await click('保存')
  await w.locator('.fx-workspace').waitFor({ state: 'detached' })
  assert.deepEqual(await get(), regularDefaults)
  console.log('PASS custom settings, restart and restore')
} finally {
  await app?.close()
  profile.remove()
}
