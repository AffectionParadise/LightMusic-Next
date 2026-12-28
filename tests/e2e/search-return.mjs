// 真实搜索页与详情导航，目录数据固定在 IPC 边界。第 3 页首次请求只在离开搜索页后返回。
import assert from 'node:assert/strict'
import { mkdtempDisposableSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'

using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-search-return-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ env, args: [resolve('.'), '--mute-audio'] })
try {
  const w = await app.firstWindow()
  const errors = []
  w.on('pageerror', (e) => errors.push(e.message))
  w.setDefaultTimeout(8000)
  await w.waitForSelector('main')
  await w.evaluate(() =>
    window.light.send({
      type: 'settings',
      patch: { pageSize: 50, reduce: true, suggest: false, hotSearch: false, rememberSources: false }
    })
  )
  await app.evaluate(({ ipcMain }) => {
    globalThis.fetch = async () => { throw Error('离线样本不允许联网') }
    globalThis.pages = []
    const radio = (id) => ({ source: 'XM', kind: 'radio', id: String(id), name: '样本电台 ' + id, by: '主播' })
    ipcMain.removeHandler('radio-info')
    ipcMain.handle('radio-info', (_, source, id) => ({ item: radio(id), tracks: 1, tags: [] }))
    ipcMain.removeHandler('discover')
    ipcMain.handle('discover', (_, kind) => ({
      items: [], songs: [], notes: kind === 'radioId' ? ['电台详情样本'] : [], more: false
    }))
    ipcMain.removeHandler('lookup')
    ipcMain.handle('lookup', async (_, id, { source, kind, page }) => {
      if (source !== 'XM' || kind !== 'radio') throw Error('搜索入口不匹配')
      const stale = page === 3 && !globalThis.pages.includes(3)
      globalThis.pages.push(page)
      if (stale) await new Promise((done) => { globalThis.releasePage = done })
      const items = Array.from({ length: 30 }, (_, i) => radio((page - 1) * 30 + i + 1))
      if (stale) items[0].name = '过期响应'
      return {
        items, songs: [], responded: 1, failed: [], issues: {},
        ended: page < 3 ? [] : [source], more: page < 3
      }
    })
  })
  const pages = () => app.evaluate(() => globalThis.pages)
  const frames = () => w.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
  const scroll = w.locator('.catalogue-scroll')
  const bottom = () => scroll.evaluate((el) => { el.scrollTop = el.scrollHeight })
  const first = scroll.locator('.tile > button:first-child').first()
  const count = w.locator('.lookup-total')
  await w.locator('aside .nav').filter({ hasText: '搜索' }).click()
  await w.locator('.lookup-more select').selectOption('radio')
  await w.locator('.search-page .source-picker select').selectOption('XM')
  const input = w.locator('.lookup-field input')
  await input.fill('回程样本')
  await input.press('Enter')

  // 首批显示 50 行，服务端每页 30 项。第一次到底后展示缓存的 10 行并补取第 3 页。
  await w.locator('.lookup-total[data-count="60"]').waitFor()
  assert.equal(await scroll.locator('.tile').count(), 50)
  assert.deepEqual(await pages(), [1, 2])
  await bottom()
  await scroll.locator('.tile').nth(59).waitFor({ state: 'attached' })
  await scroll.locator('.lazy-tail[data-state="busy"]').waitFor()
  assert.deepEqual(await pages(), [1, 2, 3])
  await scroll.evaluate((el) => { el.scrollTop = 0 })
  await first.press('Enter')
  await w.locator('.entity-detail').waitFor()
  await w.locator('.catalogue-scroll[aria-busy=false]').waitFor()
  await app.evaluate(() => globalThis.releasePage())
  await frames()

  await w.keyboard.press('Alt+ArrowLeft')
  await first.waitFor()
  await frames()
  assert.deepEqual(await pages(), [1, 2, 3], '从详情返回顶部不能重发中断的补页请求')
  assert.equal(await count.getAttribute('data-count'), '60')
  assert.equal(await scroll.locator('.tile').count(), 60)
  assert.equal(await scroll.evaluate((el) => el.scrollTop), 0)
  assert.ok(await first.evaluate((el) => document.activeElement === el))
  await bottom()
  await w.locator('.lookup-total[data-count="90"]').waitFor()
  await scroll.locator('.list-end').waitFor()
  assert.deepEqual(await pages(), [1, 2, 3, 3], '再次到底才从原游标继续加载')
  assert.equal(await scroll.locator('.tile').count(), 90)
  assert.equal(await scroll.getByText('过期响应').count(), 0)
  await scroll.getByText('样本电台 61', { exact: true }).waitFor({ state: 'attached' })
  assert.deepEqual(errors, [])
  console.log('PASS 搜索短批次返回位置、焦点、迟到响应隔离和原页续载')
} finally {
  await app.close()
}
