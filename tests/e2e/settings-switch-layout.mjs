import assert from 'node:assert/strict'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import { listWindow } from '../helpers/list-return.mjs'

using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-setting-switch-'))
writeFileSync(join(profile.path, 'library.json'), JSON.stringify({
  version: 1, data: {}, lists: [],
  prefs: {
    autoResume: false, autoCheckUpdates: false, hotSearch: false, suggest: false,
    language: 'zh', languageSystem: false, followSystemMotion: false, reduce: false
  }
}))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ env, args: [resolve('.'), '--mute-audio'] })
try {
  const { w, frame, resize, errors } = await listWindow(app)
  w.setDefaultTimeout(9000)
  await w.locator('main').waitFor()
  await w.evaluate(() => window.light.send({
    type: 'settings', patch: { transition: 'automix', mixStems: false, mixNeural: true, mixNeuralAuto: false }
  }))
  await w.getByRole('button', { name: '设置', exact: true }).first().click()
  await w.locator('.pref-grid nav [data-page=playback]').click()
  const page = w.locator('.pref-page[data-page="playback"][data-ready]')
  const stems = page.locator('[data-pref=mixStems] input')
  const mirror = page.locator('.mix-custom')
  const top = w.locator('.pref-page + .list-return .back-to-top')
  await page.waitFor()
  await stems.waitFor()
  for (const [width, height, zoom] of [[1366, 768, 1], [1920, 1080, 1.25], [2560, 1440, 1.5], [1100, 760, 1.75], [900, 700, 2]]) {
    await resize(width, height, zoom)
    const center = () => stems.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
    await center()
    await top.waitFor()
    await frame()
    // 最后一个模型关闭时，镜像字段会在收起动画完成后才卸载。逐帧核对左右位置，不能只看终态。
    for (const enabled of [true, false]) {
      const recorder = await stems.evaluateHandle(el => {
        const card = el.closest('.pref-card')
        const row = el.closest('.setting-line')
        const help = row.querySelector('.setting-info')
        const points = []
        function sample() {
          const r = el.getBoundingClientRect()
          const back = document.querySelector('.pref-page + .list-return .back-to-top')
          // 分轨开关跟随说明按钮。分别量取控件间距与整行到卡片边缘的留白。
          const edge = row.getBoundingClientRect().right
          points.push([
            r.right, back?.getBoundingClientRect().left - Math.max(edge, r.right),
            card.getBoundingClientRect().right - parseFloat(getComputedStyle(card).borderRightWidth) - edge,
            r.left - help.getBoundingClientRect().right
          ])
          id = requestAnimationFrame(sample)
        }
        let id
        sample()
        return () => {
          cancelAnimationFrame(id)
          return points
        }
      })
      await stems.click()
      await mirror.waitFor({ state: enabled ? 'attached' : 'detached' })
      await page.evaluate(el => Promise.all(el.getAnimations({ subtree: true })
        .filter(a => Number.isFinite(a.effect.getTiming().iterations)).map(a => a.finished.catch(() => {}))))
      await frame()
      const samples = await recorder.evaluate(stop => stop())
      await recorder.dispose()
      const edge = samples.map(point => point[0])
      const gap = Math.min(...samples.map(point => point[1]))
      const shift = Math.max(...edge) - Math.min(...edge)
      const inset = Math.max(...samples.map(point => point[2]))
      console.log(JSON.stringify({ width, height, zoom, enabled, frames: samples.length, shift, gap, inset }))
      assert.equal(await stems.isChecked(), enabled)
      assert.ok(samples.length > 1 && shift < 1, 'switch shifted horizontally')
      assert.ok(samples.every(point => point[3] >= 4 && point[3] <= 12), 'switch detached from help button')
      assert.ok(inset <= 32, 'unexpected empty column')
      assert.ok(gap >= 3, 'return button overlaps the switch focus ring')
      if (!enabled) continue
      // 对齐回顶和清空按钮的中心线，再通过真实指针验证命中与焦点。
      await mirror.locator('summary').click()
      const url = mirror.locator('input')
      await url.fill('https://example.org/')
      await mirror.evaluate(el => Promise.all(el.getAnimations({ subtree: true })
        .filter(a => a instanceof CSSTransition).map(a => a.finished.catch(() => {}))))
      const clear = mirror.locator('.field-clear')
      await clear.evaluate(el => {
        const list = el.closest('.pref-page')
        const button = list.nextElementSibling.querySelector('.back-to-top').getBoundingClientRect()
        const rect = el.getBoundingClientRect()
        list.scrollTop += rect.y + rect.height / 2 - button.y - button.height / 2
      })
      await frame()
      const a = await clear.boundingBox()
      const b = await top.boundingBox()
      assert.ok(a.x + a.width <= b.x && Math.abs(a.y + a.height / 2 - b.y - b.height / 2) <= 1)
      await clear.click()
      assert.ok(await url.evaluate(el => !el.value && el === document.activeElement))
      await center()
      await frame()
    }
    await top.click()
    await top.waitFor({ state: 'detached' })
    await w.locator('.pref-page[data-returning]').waitFor({ state: 'detached' })
    assert.equal(await page.evaluate(el => el.scrollTop), 0)
  }
  assert.deepEqual(errors, [])
} finally {
  await app.close()
}
