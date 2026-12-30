import '../helpers/test-output.mjs'
import assert from 'node:assert/strict'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-find-check-'))
const tracks = Array.from({ length: 112 }, (_, i) => ({
  id: 'a' + i, title: ([7, 43, 68, 108].includes(i) ? '沙丘 / 沙丘 ' : '曲目 ') + i, artist: '乐队', album: '合辑',
  duration: 60, format: 'WAV', path: join(profile.path, i + '.wav')
}))
writeFileSync(join(profile.path, 'library.json'), JSON.stringify({
  version: 1, lists: [{ id: 'local', kind: 'local', title: '本地音乐', ids: tracks.map(t => t.id) }],
  data: Object.fromEntries(tracks.map(t => [t.id, t])),
  queue: tracks.map((t, i) => ({ key: 'q' + i, id: t.id })), current: 'q0', prefs: { autoCheckUpdates: false, hotSearch: false, onlineLyrics: false }
}))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ args: [resolve('.'), '--mute-audio', '--host-resolver-rules=MAP * ~NOTFOUND'], env })
try {
  const page = await app.firstWindow()
  page.setDefaultTimeout(6500)
  const win = await app.browserWindow(page)
  await win.evaluate(b => b.setContentSize(1170, 790))
  await page.locator('main').waitFor()
  await page.keyboard.press('Escape')

  const wait = ms => page.waitForTimeout(ms)
  const focused = async field => assert.ok(await field.evaluate(el => el === document.activeElement))
  const size = async (corners, zoom, reduce = false) => {
    await page.evaluate(patch => window.light.send({ type: 'settings', patch }), { corners, reduce })
    await win.evaluate((b, factor) => b.webContents.setZoomFactor(factor), zoom)
    await wait(340)
  }
  const board = page.locator('.queue-board')
  const queue = board.locator('.filter input')
  const result = board.locator('.queue-entry[data-hit]')
  async function checkQueue(key, counter) {
    await board.locator('[data-key="' + key + '"][data-hit]').waitFor()
    await wait(140)
    await focused(queue)
    assert.equal(await result.count(), 1)
    assert.equal(await result.getAttribute('data-key'), key)
    assert.equal(await board.locator('.qb-find-actions small').innerText(), counter)
    assert.equal(await result.locator('mark').count(), 2)
    const inside = await result.evaluate(el => {
      const box = el.getBoundingClientRect()
      const frame = el.closest('.queue-list').getBoundingClientRect()
      return box.top >= frame.top - 1 && box.bottom <= frame.bottom + 1
    })
    assert.ok(inside, '当前命中项应在队列视口内')
  }
  async function queueSearch() {
    await page.locator('.queue-trigger:visible').first().click()
    await queue.waitFor()
    const list = board.locator('.queue-list')
    const top = await list.evaluate(el => el.scrollTop)
    await queue.fill('沙丘')
    await checkQueue('q7', '1/4')
    await board.locator('.qb-find-actions button').click()
    await checkQueue('q43', '2/4')
    await queue.fill('')
    await queue.fill('沙丘')
    await queue.press('Enter')
    await checkQueue('q43', '2/4')
    await queue.fill('无此项')
    await queue.fill('"沙丘" @artist:乐队')
    await queue.press('Shift+Enter')
    await checkQueue('q108', '4/4')
    await queue.press('Enter')
    await queue.press('Enter')
    await queue.press('Shift+Enter')
    await checkQueue('q7', '1/4')
    await queue.fill('曲目')
    await board.getByRole('button', { name: '清除查找' }).click()
    await wait(200)
    await focused(queue)
    assert.equal(await board.locator('mark, [data-hit]').count(), 0)
    assert.ok(Math.abs(await list.evaluate(el => el.scrollTop) - top) <= 1)
    await queue.press('Escape')
    await board.waitFor({ state: 'detached' })
  }
  async function settingsSearch(reduce) {
    await page.getByRole('button', { name: '设置', exact: true }).first().click()
    const f = page.locator('.pref-search input')
    const selected = page.locator('.pref-results button.picked')
    const landed = page.locator('.pref-page [data-setting-hit]')
    await f.fill('歌词')
    await f.press('ArrowUp')
    await selected.waitFor()
    assert.equal(await selected.count(), 1)
    await f.press('ArrowDown')
    await f.fill('桌面歌词')
    await f.press('Enter')
    await landed.waitFor()
    assert.equal(await landed.evaluate(el => el.tagName), 'H4')
    await focused(landed)
    await f.fill('滚轮步长')
    await f.press('Enter')
    await landed.waitFor()
    const hit = await landed.evaluate(el => {
      const rect = el.getBoundingClientRect()
      const parent = el.closest('.pref-page').getBoundingClientRect()
      const style = getComputedStyle(el, '::after')
      const animation = el.getAnimations({ subtree: true }).find(a => a.effect.pseudoElement === '::after')
      return [el.dataset.pref, el.contains(document.activeElement), rect.top - parent.top, parent.bottom - rect.bottom,
        style.borderRadius, getComputedStyle(el).getPropertyValue('--field-radius').trim(),
        animation?.effect.getKeyframes().map(k => k.backgroundColor)]
    })
    assert.equal(hit[0], 'wheelStep')
    assert.ok(hit[1] && hit[2] >= -1 && hit[3] >= -1, JSON.stringify(hit))
    assert.equal(hit[4], hit[5])
    if (reduce) assert.ok(hit[6]?.length && new Set(hit[6]).size === 1, JSON.stringify(hit))
    await f.fill('动')
    await f.fill('动态')
    await f.press('Escape')
    await focused(f)
    assert.equal(await page.locator('[data-setting-hit], .pref-results .picked').count(), 0)
    await page.getByRole('button', { name: '完成', exact: true }).last().click()
    await page.locator('.settings').waitFor({ state: 'detached' })
  }
  const field = page.locator('.fx-finder input')
  const next = page.locator('.fx-finder button[aria-live]')
  const root = page.frameLocator('.fx-parameters iframe[data-ready]').locator('.lm-inspector')
  const hit = root.locator('[data-found]')
  async function checkHit(label, radius) {
    await hit.filter({ hasText: label }).waitFor()
    await wait(560)
    await focused(field)
    assert.equal(await hit.count(), 1)
    const stats = await hit.evaluate(el => {
      const frame = el.closest('.lm-inspector').getBoundingClientRect()
      const box = el.getBoundingClientRect()
      const style = getComputedStyle(el)
      const card = getComputedStyle(el.closest('.st-card') ?? el)
      return {
        hidden: !!el.closest('[inert]'), top: box.top - frame.top, bottom: frame.bottom - box.bottom,
        height: box.height, viewport: frame.height, style: style.outlineStyle,
        radius: parseFloat(style.borderRadius), card: parseFloat(card.borderRadius)
      }
    })
    assert.ok(!stats.hidden && stats.top >= -1 && (stats.height > stats.viewport - 16 || stats.bottom >= -1), JSON.stringify(stats))
    const outer = await page.locator('.fx-columns').boundingBox()
    const box = await hit.boundingBox()
    assert.ok(box.y >= outer.y - 1 && box.y + Math.min(box.height, stats.viewport - 16) <= outer.y + outer.height + 1,
      JSON.stringify({ outer, box }))
    assert.equal(stats.style, 'solid')
    assert.equal(stats.radius, radius)
    assert.equal(stats.card, radius)
  }
  async function lyricSearch(radius, zoom) {
    await page.getByRole('button', { name: '歌词选项', exact: true }).first().click()
    await page.getByRole('menuitem', { name: '歌词样式' }).click()
    await page.locator('[data-edit=normal]').click()
    await root.waitFor()
    for (const term of ['对', '预设', '未命中关键词', '对唱']) await field.fill(term)
    await checkHit('识别对唱标签', radius)
    await next.click()
    await checkHit('对唱行位置', radius)
    assert.equal(await next.innerText(), '2 / 5')
    // 同一处命中跨越双栏和单栏断点，不能靠重新输入或再次点击才能看见。
    if (zoom === 1) {
      for (const factor of [1.5, 1.75, 2, 1.25, 2, 1]) {
        await win.evaluate((b, value) => b.webContents.setZoomFactor(value), factor)
        await checkHit('对唱行位置', radius)
        assert.equal(await next.innerText(), '2 / 5')
      }
    }
    const fold = root.locator('[data-settings-fold] > button').filter({ hasText: '对唱与交接' })
    await fold.click()
    await hit.waitFor({ state: 'detached' })
    await wait(360)
    assert.equal(await hit.count(), 0)
    await fold.click()
    await hit.filter({ hasText: '对唱行位置' }).waitFor()
    await field.focus()
    await field.press('Enter')
    await field.press('Shift+Enter')
    await field.press('Shift+Enter')
    await checkHit('识别对唱标签', radius)
    await field.fill('预设')
    await checkHit('排版与动效', radius)
    await field.fill('对唱')
    await wait(70)
    await field.fill('')
    await hit.waitFor({ state: 'detached' })
    await wait(45)
    const top = await root.evaluate(el => el.scrollTop)
    await wait(540)
    assert.ok(Math.abs(await root.evaluate(el => el.scrollTop) - top) <= 1, '清空后不应继续执行旧定位')
    await focused(field)
    assert.equal(await hit.count(), 0)
    await page.locator('.fx-back').click()
    await page.locator('[data-edit=tempera]').click()
    await root.waitFor()
    await field.fill('画')
    await checkHit('画面不透明度', radius)
    await field.fill('缩放')
    await field.fill('画面')
    await checkHit('画面不透明度', radius)
    await page.getByRole('button', { name: '清除参数搜索' }).click()
    await hit.waitFor({ state: 'detached' })
    await focused(field)
    await page.locator('.fx-back').click()
    await page.locator('[data-edit=tempera]').waitFor()
    await page.keyboard.press('Escape')
    await page.locator('.style .dialog').waitFor({ state: 'detached' })
  }
  for (const [corners, radius, zoom, reduce] of [
    ['small', 4, 1, false], ['normal', 17, 1.25, false], ['large', 22, 1.5, false],
    ['small', 4, 1.75, false], ['large', 22, 2, true]
  ]) {
    await size(corners, zoom, reduce)
    await queueSearch()
    await settingsSearch(reduce)
    await lyricSearch(radius, zoom)
    console.log('PASS', corners, zoom, reduce)
  }
} finally {
  await app.close()
}
