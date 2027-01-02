// 在构建出的应用上运行，编辑、音频和已保存设置均限于测试资料。
import assert from 'node:assert/strict'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import catalog from '../../src/shared/catalog.json' with { type: 'json' }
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
  // 在按键前观察首批内容，避免自动化回包比后台续帧更迟。
  await page.evaluate(() => {
    const observer = new MutationObserver(() => {
      const list = document.querySelector('.style .style-tools + .styles')
      if (!list) return
      observer.disconnect()
      window.firstStyleBatch = {
        busy: list.getAttribute('aria-busy'),
        ready: list.querySelectorAll('[data-edit]').length,
        hiddenControls: list.querySelectorAll('[aria-hidden] button').length
      }
    })
    observer.observe(document.body, { childList: true, subtree: true })
  })
  await search.press('Escape')
  await loc('.style-tune-current:focus').waitFor()
  const first = await page.evaluate(() => window.firstStyleBatch)
  assert.ok(first.ready > 0 && first.ready < catalog.styles.length && first.busy === 'true')
  assert.equal(first.hiddenControls, 0)
  const grid = loc('.styles[aria-busy=false]')
  await grid.waitFor()
  assert.deepEqual(await grid.locator('[data-style]').evaluateAll(rows => rows.map(r => r.dataset.style)),
    catalog.styles.map(s => s.id))
  assert.equal(await grid.locator('[data-edit]').count(), catalog.styles.length)
  assert.equal(await grid.locator('.style-star').count(), catalog.styles.length)
  assert.ok(await loc('.style-tune-current:focus').isVisible())
  console.log('PASS live preview, quick tuning, parameter lookup and Escape')

  const open = id => loc('[data-edit="' + id + '"]').click()
  const last = catalog.styles.at(-1).id
  const item = grid.locator('.style-item').filter({ has: loc('[data-style="' + last + '"]') })
  await item.locator('.style-star').click()
  await item.locator('.style-star[aria-pressed=true]').waitFor()
  const scroll = () => loc('.style .dialog > .body').evaluate(el => el.scrollTop)
  const bottom = await scroll()
  assert.ok(bottom > 0)
  await open(last)
  await loc('.fx-workspace').waitFor()
  await page.getByRole('button', { name: '返回歌词样式' }).click()
  await loc('[data-edit="' + last + '"]:focus').waitFor()
  assert.ok(Math.abs((await scroll()) - bottom) < 1)
  await item.locator('.style-star[aria-pressed=true]').click()
  await item.locator('.style-star[aria-pressed=false]').waitFor()
  console.log('PASS complete catalogue, saved state, scroll and focus on last card')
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
  const clear = controls.locator('.lm-word-input .field-clear')
  await words.fill('待清空，第二个词')
  // 自动点击遇到遮挡会重试滚动。先核对清空键与文字、回顶停靠区是否重叠。
  await clear.scrollIntoViewIfNeeded()
  assert.ok(await clear.evaluate(el => {
    const list = el.closest('.lm-inspector')
    const input = el.parentElement.querySelector('input')
    const right = input.getBoundingClientRect().right - parseFloat(getComputedStyle(input).paddingRight)
    const reserve = list.hasAttribute('data-return-space') ? parseFloat(getComputedStyle(list).getPropertyValue('--return-space')) : 0
    const box = el.getBoundingClientRect()
    return box.left >= right - 1 && box.right <= list.getBoundingClientRect().right - reserve + 1 &&
      el.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2))
  }))
  await clear.click()
  assert.ok(await words.evaluate(el => !el.value && el === document.activeElement))
  await words.fill('再次输入')
  await words.press('Tab')
  assert.ok(await clear.evaluate(el => el === document.activeElement))
  await clear.press('Space')
  assert.ok(await words.evaluate(el => !el.value && el === document.activeElement))
  assert.ok(await clear.isDisabled())
  // 丢弃临时预览通知。保存仍须像处理未提交数字一样从检查器读取当前文本。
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
