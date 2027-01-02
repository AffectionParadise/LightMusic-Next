import assert from 'node:assert/strict'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import { checkReturnWheel, listWindow } from '../helpers/list-return.mjs'

using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-list-compact-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
writeFileSync(join(profile.path, 'library.json'), JSON.stringify({
  version: 1, prefs: {
    language: 'zh', languageSystem: false, autoCheckUpdates: false, autoResume: false,
    hotSearch: false, suggest: false, followOS: false, onlineLyrics: false
  }
}))
writeFileSync(join(profile.path, 'subscriptions.json'), JSON.stringify(
  Array.from({ length: 34 }, (_, i) => ({ url: 'https://radio.test/' + i, title: '订阅 ' + (100 + i) }))
))
const app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
try {
  const { w, win, resize, frame, errors } = await listWindow(app)
  await w.locator('main').waitFor()
  // 使用实际目录视图，固定在线响应，避免榜期、地区或直播时段改变可用样本数。
  await app.evaluate(({ ipcMain }) => {
    const rows = Array.from({ length: 48 }, (_, i) => i)
    ipcMain.removeHandler('discover')
    ipcMain.handle('discover', (_, kind, term, page, source) => {
      const base = { items: [], songs: [], more: false }
      if (source === 'XM') {
        const slots = rows.map(i => ({ id: String(i), start: '09:30', end: '10:00', name: '节目 ' + i, hosts: ['主持人'] }))
        return { ...base, songs: [{ id: 'XM-1', title: '直播节目', source, artist: '广播', remote: { id: '1' } }],
          xm: { station: { days: [slots, slots, slots], name: '测试电台' } } }
      }
      return source !== 'KG' ? base : {
        ...base, items: rows.map(i => ({ source, kind: 'rank', id: String(i + 101), name: '榜单 ' + i })),
        kg: {
          trend: rows.map(i => ({ date: '2026-11-' + String(i % 28 + 1).padStart(2, '0'), score: 150 + i })),
          charts: rows.map(i => ({ id: String(i + 50), name: '分类榜 ' + i, highest: i + 1, times: i + 7 }))
        }
      }
    })
  })
  const nested = async (selector, width, height, zoom) => {
    const list = w.locator(selector)
    const button = w.locator(selector + ' + .list-return .back-to-top')
    await list.waitFor()
    await resize(width, height, zoom)
    await list.scrollIntoViewIfNeeded()
    await frame()
    await list.evaluate(el => { el.scrollTop = el.scrollHeight })
    await button.waitFor()
    await button.evaluate(el => Promise.allSettled(el.parentElement.getAnimations().map(a => a.finished)))
    // 内层按钮可能需要给外层让出一列。直接检查交叠和五个命中点，不用样式变量倒推可见性。
    const result = await list.evaluate(el => {
      const key = el.nextElementSibling.querySelector('.back-to-top')
      const b = key.getBoundingClientRect()
      const last = el.lastElementChild
      const row = last.getBoundingClientRect()
      const title = (last.querySelector('b, :scope > span') ?? last).getBoundingClientRect()
      const top = el.getBoundingClientRect().top + el.clientTop
      const action = last.querySelector('.pill')
      const box = action?.getBoundingClientRect()
      const outer = el.parentElement.closest('[data-list-viewport]')
      return {
        full: el.clientHeight <= outer.clientHeight + 1 && b.height >= 39 && b.width >= 39,
        visible: title.bottom >= top + 12 && title.top < top + el.clientHeight &&
          (el.tagName !== 'OL' || title.width >= 66),
        action: !box || action.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)),
        clear: row.bottom <= b.top + 1 || row.right <= b.left + 1,
        hit: [[0, 0], [16, 0], [-16, 0], [0, 16], [0, -16]].every(([x, y]) =>
          key.contains(document.elementFromPoint(b.x + b.width / 2 + x, b.y + b.height / 2 + y))),
        offset: outer.scrollTop
      }
    })
    assert.ok(result.full && result.visible && result.action && result.clear && result.hit,
      selector + ' ' + JSON.stringify(result))
    await checkReturnWheel(w, list, button, selector)
    await button.press('Enter')
    await button.waitFor({ state: 'detached' })
    await w.locator(selector + '[data-returning]').waitFor({ state: 'detached' })
    await frame()
    assert.ok(await list.evaluate((el, y) => el.scrollTop === 0 && document.activeElement === el &&
      Math.abs(el.parentElement.closest('[data-list-viewport]').scrollTop - y) < 1, result.offset), selector)
    console.log('PASS', selector, zoom)
    await resize(1150, 824)
  }
  await resize(1150, 824)
  await w.locator('aside .nav').filter({ hasText: '推荐' }).first().click()
  const source = w.getByLabel('推荐音源', { exact: true })
  await source.selectOption('KG')
  for (const name of ['音乐指数趋势', '上榜记录']) {
    const toggle = w.getByText(name, { exact: true }).first()
    await toggle.click()
    await nested('.kg-extras details[open] .kg-history', 695, 490, 2)
    await toggle.click()
  }
  await source.selectOption('XM')
  await w.locator('.xm-live li').nth(15).waitFor()
  await nested('.xm-live ol', 886, 632, 1.5)
  await nested('.xm-live ol', 695, 490, 2)

  // 服务器曲库在窄窗可能只剩一行高，不能让回顶留白把最后一张专辑挤出视口。
  const model = await w.evaluate(() => window.light.integration({ type: 'status' }))
  await app.evaluate(({ ipcMain }, model) => {
    const entries = Array.from({ length: 38 }, (_, i) => ({
      id: String(i), title: '专辑 ' + (i + 1), artist: '歌手', view: 'album'
    }))
    const library = { title: '专辑', page: 0, view: 'recent', entries }
    const navidrome = { ...model.accounts.navidrome, host: '示例曲库', items: [], library }
    ipcMain.removeHandler('integration')
    ipcMain.handle('integration', () => ({ ...model, accounts: { ...model.accounts, navidrome } }))
  }, model)
  await win.evaluate(b => b.webContents.send('track-tool', 'settings:connections'))
  await w.locator('.cx-songs b').nth(37).waitFor()
  await nested('.cx-songs', 695, 490, 2)
  await w.keyboard.press('Escape')
  await w.locator('.pref-page').waitFor({ state: 'hidden' })

  await win.evaluate(b => b.webContents.send('track-tool', 'podcast'))
  const feeds = w.locator('.podcast-feeds')
  await feeds.locator('.podcast-feed').nth(30).waitFor()
  await resize(695, 490, 2)
  await feeds.hover()
  // 保持光标不动，反向后要回到原位，横排不能残留纵向回顶按钮。
  for (const sign of [1, -1]) {
    for (let i = 0; i < 5; i++) await w.mouse.wheel(0, 56 * sign)
    await frame()
    const x = await feeds.evaluate(el => el.scrollLeft)
    assert.ok(sign > 0 ? x > 4 : Math.abs(x) <= 1, '横排订阅滚轮 ' + x)
  }
  assert.equal(await w.locator('.podcast-feeds + .list-return button').count(), 0)
  // 横竖排来回切换时跟随实际焦点，操作图标不得落在回顶键或视口外。
  const last = feeds.locator('.podcast-feed').last()
  await last.locator('[aria-pressed]').focus()
  for (const size of [[1140, 824, 1], [980, 705, 1.25], [910, 715, 1.5], [695, 490, 2]]) {
    await resize(...size)
    await frame()
    const hit = await last.evaluate(row => {
      const icon = row.querySelector('.hub-icon')
      const box = icon.getBoundingClientRect()
      return row.contains(document.activeElement) &&
        icon.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2))
    })
    assert.ok(hit, '缩放后末行被遮挡 ' + size)
  }
  assert.deepEqual(errors, [])
  console.log('PASS 横排订阅滚轮')
} finally {
  await app.close()
}
