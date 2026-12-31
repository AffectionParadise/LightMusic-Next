// 只读取公开目录。正常从用户详情进入合集，核对真实响应、界面顺序和末页状态。
import assert from 'node:assert/strict'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'

using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-bi-pages-'))
writeFileSync(join(profile.path, 'library.json'), JSON.stringify({
  version: 1, lists: [], data: {}, prefs: {
    language: 'zh', autoCheckUpdates: false, autoResume: false, onlineLyrics: false,
    hotSearch: false, suggest: false, rememberSources: false, reduce: true
  }
}))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ env, args: [resolve('.'), '--mute-audio'] })
try {
  const w = await app.firstWindow()
  w.setDefaultTimeout(15000)
  const win = await app.browserWindow(w)
  // 保证第一页足够高，滚动之前加载哨兵不会进入视口。
  await win.evaluate(b => b.setContentSize(1080, 720))
  const errors = []
  w.on('pageerror', e => errors.push(e.name))
  await w.locator('main').waitFor()
  await w.keyboard.press('Escape')
  await w.locator('aside .nav').filter({ hasText: '搜索' }).click()
  const search = w.locator('.search-page')
  const input = search.locator('.lookup-field input')
  const source = search.locator('.source-picker select')
  await source.selectOption('NC')
  const users = search.locator('[data-kind="userId"]')
  if (await users.isVisible()) await users.click()
  else await search.locator('.lookup-more select').selectOption('userId')
  await source.selectOption('BI')
  await input.fill('8047632')
  await input.press('Enter')
  const list = search.locator('.catalogue-scroll[aria-busy=false]')
  const tab = list.locator('.detail-navigation').getByText('合集与系列', { exact: true })
  await tab.waitFor()
  // 旁读副本，不替换响应。空间首页的总数不可靠，只核对其实际返回的卡片。
  await app.evaluate(() => {
    const fetch = globalThis.fetch
    globalThis.collectionPages = []
    globalThis.fetch = async (input, init) => {
      const response = await fetch(input, init)
      const url = new URL(input.url || input)
      if (url.hostname === 'api.bilibili.com' && /\/(seasons_series_list|home\/seasons_series)$/.test(url.pathname)) {
        const page = Number(url.searchParams.get('page_num'))
        if (!response.ok) {
          globalThis.collectionPages.push({ page, status: response.status })
          return response
        }
        const copy = response.clone()
        globalThis.collectionPages.push(copy.json().then(body => {
          const rows = body.data?.items_lists
          if (!rows) return { page, status: body.code }
          if (rows.page?.page_num != null && Number(rows.page.page_num) !== page)
            return { page, status: 'wrong-page' }
          return {
            page,
            home: !url.pathname.endsWith('_list'),
            total: url.pathname.endsWith('_list') ? rows.page?.total : undefined,
            ids: [...(rows.seasons_list ?? []), ...(rows.series_list ?? [])].map(({ meta }) =>
              meta.season_id ? 'season' + meta.mid + '_' + meta.season_id : 'series' + meta.mid + '_' + meta.series_id)
          }
        }, () => ({ page, status: 'invalid' })))
      }
      return response
    }
  })
  await tab.click()
  const tiles = list.locator('.tile[data-result-id]')
  const preview = list.locator('.bili-info [role=status]')
  const retry = search.locator('select.failed-sources')
  const end = list.locator('.list-end')
  const tail = list.locator('.lazy-tail')
  const failed = list.locator('.lazy-tail[data-state=failed]')
  const readPages = async () => (await app.evaluate(() => Promise.all(globalThis.collectionPages))).filter(p => p.ids)
  // 允许实际操作一次补查。持续受限、漏掉新卡片或仍在等待时均不能通过验收。
  async function retryPreview() {
    if (!await preview.isVisible()) return
    assert.equal(await end.count(), 0)
    const before = await tiles.count()
    assert.ok(before > 0)
    await retry.selectOption('BI')
    await list.waitFor()
    await search.locator('.bili-info [role=status]').waitFor({ state: 'hidden' })
    assert.ok(await tiles.count() >= before)
    console.log('补查公开目录', before, await tiles.count())
  }
  await preview.or(tail).first().waitFor()
  await retryPreview()
  await tail.waitFor()
  const first = await tiles.count()
  assert.ok(first > 0)
  await list.evaluate(el => { el.scrollTop = el.scrollHeight })
  await end.or(preview).or(failed).first().waitFor()
  if (await failed.isVisible()) {
    assert.equal(await tiles.count(), first)
    await failed.click()
    await end.or(preview).first().waitFor()
  }
  await retryPreview()
  await end.waitFor()
  const pages = await readPages()
  assert.deepEqual([...new Set(pages.map(p => p.page))], [1, 2])
  const ids = [...new Set(pages.flatMap(p => p.ids))]
  const visible = await tiles.evaluateAll(nodes => nodes.map(n => n.dataset.resultId))
  assert.equal(first, new Set(pages.slice(0, pages.findIndex(p => p.page === 2)).flatMap(p => p.ids)).size)
  assert.ok(visible.length > first)
  assert.equal(visible.length, ids.length)
  assert.ok(ids.every((id, i) => visible[i] === 'BI-playlist-' + id), '列表应按首次出现顺序保留每张卡片')
  const total = pages.findLast(p => !p.home)?.total
  assert.equal(visible.length, Number(total))
  assert.equal(await tail.count(), 0)
  assert.equal(await retry.count(), 0)
  assert.deepEqual(errors, [])
  console.log({ pages: pages.map(p => p.ids.length), total, cards: visible.length, end: true })
} catch (error) {
  // 仅输出页码、状态与数量，便于区分上游限制、数据缺口和界面等待。
  console.error(await app.evaluate(async () => (await Promise.all(globalThis.collectionPages ?? []))
    .map(({ page, status, ids }) => ({ page, status, count: ids?.length }))))
  throw error
} finally {
  await app.close()
}
