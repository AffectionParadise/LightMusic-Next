import assert from 'node:assert/strict'
import { mkdtempDisposableSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { _electron as electron } from 'playwright'

const profile = mkdtempDisposableSync(join(tmpdir(), 'lightmusic-chart-leaders-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const shots = process.env.LIGHTMUSIC_SHOTS
if (shots) mkdirSync(shots, { recursive: true })
let app
try {
  app = await electron.launch({ args: [resolve('.'), '--mute-audio', '--force-device-scale-factor=1'], env })
  const w = await app.firstWindow()
  w.setDefaultTimeout(7000)
  const errors = []
  w.on('pageerror', (e) => errors.push(e.message))
  await w.locator('main').waitFor()
  await app.evaluate((_, images) => {
    const art = (i) => 'https://p1.music.126.net/' + i + '.jpg'
    const tracks = ['长夏的回声', '微光', '候鸟 · ' + '回到熟悉的海岸'.repeat(8), '钟楼', '雨后的路'].map((name, i) => ({
      id: 101 + i, name, ar: [{ name: ['山海乐队', '林深', '远方与岛屿'][i] || '演示歌手' }],
      al: { name: '沿岸', id: 220 + i, picUrl: art(i + 1) }, dt: 213000 + 17000 * i
    }))
    const calls = globalThis.chartCalls = {}
    globalThis.fetch = async (input) => {
      const u = new URL(input.url || input)
      const ok = (data) => Response.json({ code: 200, ...data })
      if (u.hostname === 'p1.music.126.net') {
        const image = images[Number(u.pathname.match(/\d+/)?.[0]) % images.length] || images[0]
        return new Response(Buffer.from(image, 'base64'), { headers: { 'content-type': 'image/jpeg' } })
      }
      if (u.pathname === '/api/toplist/detail')
        return ok({
          list: ['飙升榜', '新歌榜', '原创榜', '独立音乐榜', '民谣榜', '摇滚榜', '流行榜', '电音榜'].map((name, i) => ({
            id: i + 1, name, tracks: i < 3 ? [{ first: '只供参考的摘要' }] : [],
            coverImgUrl: art(i), trackCount: 5, updateFrequency: '每天更新', playCount: 6214000
          }))
        })
      if (u.pathname === '/api/toplist/detail/v2') return ok({ data: [] })
      if (u.pathname === '/api/v3/song/detail') return ok({ songs: tracks })
      if (u.pathname === '/api/v6/playlist/detail') {
        const id = u.searchParams.get('id')
        calls[id] = (calls[id] || 0) + 1
        if (id === '2' && !globalThis.chartRecovered) throw Error('offline')
        if (id === '3' && calls[id] === 2) await new Promise((resolve) => { globalThis.releaseChart = resolve })
        const list = id === '2' ? tracks.slice(0, 2) : id === '3' && calls[id] >= 3 ? [] : tracks
        const trackIds = id === '3' && list.length ? [{ id: 101 }, { id: 999 }, { id: 102 }, { id: 103 }] : undefined
        return ok({ playlist: { id, tracks: list, trackIds } })
      }
      if (u.pathname.endsWith('/toplist/all_period'))
        return Response.json({ code: 0, data: { list: { 2025: [{ ID: 10, publish_time: 1754000000 }] } } })
      if (u.pathname.endsWith('/toplist/detail')) return Response.json({ code: 0, data: {} })
      if (u.pathname.endsWith('/toplist/music_list'))
        return Response.json({ code: 0, data: { list: [1, 3, 4].map((rank) => ({
          rank, music_id: 'MA' + rank, music_title: '乐曲 ' + rank, singer: '歌手 ' + rank,
          mv_bvid: rank === 1 ? 'BV1234567' : undefined, creation_bvid: rank === 1 ? 'BV7654321' : undefined
        })) } })
      return new Response('', { status: 404 })
    }
  }, ['starrySunset', 'autumn', 'brook', 'deepSea'].map((file) =>
    readFileSync('resources/theme/images/' + file + '.jpg').toString('base64')))
  const snapshot = async (name) => {
    if (!shots) return
    await w.evaluate(() => Promise.all(document.getAnimations().filter((a) =>
      Number.isFinite(a.effect?.getComputedTiming().endTime)).map((a) => a.finished.catch(() => {}))))
    const image = await app.evaluate(async ({ BrowserWindow }) => {
      const win = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('#main'))
      return (await win.webContents.capturePage()).toPNG().toString('base64')
    })
    writeFileSync(join(shots, name + '.png'), Buffer.from(image, 'base64'))
  }
  const resize = async (width, zoom = 1) => {
    await app.evaluate(({ BrowserWindow }, { width, zoom }) => {
      const win = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('#main'))
      win.setContentSize(width, 780)
      win.webContents.setZoomFactor(zoom)
    }, { width, zoom })
    await w.waitForFunction((width) => Math.abs(innerWidth - width) < 3, width / zoom)
  }
  const prefs = (patch) => w.evaluate((patch) => window.light.send({ type: 'settings', patch }), patch)
  const cards = w.locator('.discover-page .tile')
  const trigger = (i) => cards.nth(i).locator('.chart-preview-link')
  const checkTargets = async () => {
    const overlaps = await cards.evaluateAll((items) => items.filter((card) => {
      const link = card.querySelector('.chart-preview-link')
      if (!link) return false
      const b = link.getBoundingClientRect()
      return link.scrollWidth > link.clientWidth + 1 ||
        [...card.querySelectorAll('img, strong, small, .tile-play')].some((el) => {
          const a = el.getBoundingClientRect()
          return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
        })
    }).map((el) => el.innerText))
    assert.deepEqual(overlaps, [])
  }
  const dialog = w.locator('.popup-layer:not([inert]) .chart-leaders')
  const list = dialog.locator('li')
  const rows = w.locator('.catalogue-scroll .song-results .resource-song')
  const ranks = (items) => items.evaluateAll((rows) => rows.map((row) => row.dataset.leader || '-'))
  const close = async () => {
    await w.keyboard.press('Escape')
    await dialog.waitFor({ state: 'hidden' })
  }
  const queue = () => w.evaluate(async () => {
    const s = await window.light.initial()
    return s.queue.map((entry) => s.tracks[entry.id].title)
  })
  const expectCurrent = (index) => w.waitForFunction(async (index) => {
    const s = await window.light.initial()
    return s.current && s.current === s.queue[index]?.key
  }, index)
  await resize(1280)
  await w.locator('aside .nav').filter({ hasText: '推荐' }).click()
  await cards.nth(7).waitFor()
  assert.equal(await cards.locator('.chart-preview-link').count(), 3)
  assert.equal(await cards.locator('.chart-preview-link').evaluateAll((links) =>
    links.every((link) => !!link.closest('.chart-feature'))), true)
  await cards.nth(3).click({ button: 'right' })
  await w.getByRole('menuitem', { name: '查看详情' }).waitFor()
  assert.equal(await w.getByRole('menuitem', { name: '查看榜单前三名' }).count(), 0)
  await w.keyboard.press('Escape')
  await w.keyboard.press('Control+f')
  const chartFilter = w.locator('.page-filter input:visible').first()
  await chartFilter.fill('独立音乐榜')
  await w.waitForFunction(() => document.querySelectorAll('.discover-page .tile').length === 1)
  assert.equal(await cards.locator('.chart-preview-link').count(), 0)
  await chartFilter.fill('')
  await chartFilter.press('Escape')
  await cards.nth(7).waitFor()
  console.log('PASS More charts has no preview button or menu action, including filtered results')
  assert.deepEqual(await app.evaluate(() => globalThis.chartCalls), {})
  assert.doesNotMatch(await cards.first().innerText(), /只供参考/)
  await checkTargets()
  await snapshot('charts')
  await resize(960)
  await checkTargets()
  await resize(1280)
  await trigger(0).press('Enter')
  await list.nth(2).waitFor()
  assert.deepEqual(await ranks(list), ['1', '2', '3'])
  assert.deepEqual(await queue(), [])
  await w.mouse.move(12, 100)
  // Dwell hints need a visible anchor after the staggered entrance.
  await dialog.evaluate((el) => Promise.allSettled(el.getAnimations({ subtree: true })
    .filter((a) => Number.isFinite(a.effect?.getComputedTiming().endTime)).map((a) => a.finished)))
  await snapshot('top3')
  await w.keyboard.press('ArrowDown')
  await w.keyboard.press('End')
  assert.ok(await list.nth(2).locator('.leader-play').evaluate((el) => el === document.activeElement))
  await w.locator('.control-hint:popover-open').filter({ hasText: '第 3 名 · 候鸟' }).waitFor()
  await close()
  await w.locator('.control-hint:popover-open').filter({ hasText: '第 3 名 · 候鸟' }).waitFor({ state: 'detached' })
  assert.ok(await trigger(0).evaluate((el) => el === document.activeElement))
  await cards.nth(1).click({ button: 'right' })
  await w.getByRole('menuitem', { name: '查看榜单前三名' }).click()
  await dialog.getByText('重试').waitFor()
  assert.doesNotMatch(await dialog.innerText(), /只供参考/)
  assert.equal(await dialog.locator('.leader-play').count(), 0)
  await app.evaluate(() => { globalThis.chartRecovered = true })
  await dialog.getByText('重试').click()
  await list.nth(1).waitFor()
  assert.equal(await list.count(), 2)
  await close()
  await trigger(2).click()
  await list.nth(1).waitFor()
  assert.deepEqual(await ranks(list), ['1', '3'])
  await dialog.getByText('第 2 名暂缺详情').waitFor()
  await dialog.getByText('播放 2 首').waitFor()
  await snapshot('missing')
  console.log('PASS on-demand preview, no autoplay, keyboard, menu, short chart and missing position')
  await dialog.getByText('重新获取').click()
  await dialog.getByRole('status', { name: '正在读取榜单…' }).waitFor()
  assert.equal(await dialog.locator('.leaders-loading > div').count(), 3)
  await close()
  await trigger(2).click()
  await dialog.getByText('暂无前三名信息').waitFor()
  await app.evaluate(() => globalThis.releaseChart())
  assert.equal(await list.count(), 0)
  await close()
  console.log('PASS retry, cancellation, late reply and empty chart')
  await trigger(0).click()
  await list.nth(2).waitFor()
  await dialog.getByText('查看完整榜单').click()
  await rows.nth(4).waitFor()
  assert.deepEqual(await ranks(rows), ['1', '2', '3', '-', '-'])
  assert.equal(await app.evaluate(() => globalThis.chartCalls[1]), 1)
  await snapshot('full-chart')
  await w.keyboard.press('Control+f')
  const filter = w.locator('.page-filter input:visible').first()
  await filter.fill('钟楼')
  await w.waitForFunction(() => document.querySelectorAll('.catalogue-scroll .resource-song').length === 1)
  assert.equal(await rows.first().locator('.number').innerText(), '4')
  assert.deepEqual(await ranks(rows), ['-'])
  await filter.fill('候鸟')
  await rows.first().filter({ hasText: '候鸟' }).waitFor()
  assert.deepEqual(await ranks(rows), ['3'])
  await filter.press('Escape')
  await w.getByRole('button', { name: '返回', exact: true }).first().click()
  await trigger(0).waitFor()
  assert.ok(await trigger(0).evaluate((el) => el === document.activeElement))
  console.log('PASS full chart, shared cache, filter preserves original ranks, focus returns')
  await cards.first().getByRole('button', { name: '收藏资源' }).click()
  await cards.first().getByRole('button', { name: '取消收藏' }).waitFor()
  await prefs({ theme: 'day', reduce: true, language: 'en', compact: true, autoSwitch: false, skipFailed: false })
  await w.locator('main.light.reduce').waitFor()
  await resize(700, 2)
  await checkTargets()
  // Focusing an off-screen control can pan the root before its modal opens.
  await w.evaluate(() => { document.querySelector('main').scrollLeft = 156 })
  await trigger(0).click()
  await list.nth(2).waitFor()
  assert.ok(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1 &&
    [...el.querySelectorAll('li, .leaders-body, .leaders-foot')].every((node) => node.scrollWidth <= node.clientWidth + 1)))
  assert.ok(await dialog.locator('.leaders-body').evaluate((body) => body.scrollHeight <= body.clientHeight + 1))
  await snapshot('top3-en')
  assert.ok(await dialog.evaluate((el) => {
    const r = el.getBoundingClientRect()
    return r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight
  }), 'preview stays within the viewport even when the window scrolled horizontally')
  await list.first().getByRole('button', { name: 'Favorite' }).click()
  await list.first().getByRole('button', { name: 'Unlike' }).waitFor()
  await list.first().getByRole('button', { name: 'Append' }).click()
  await w.waitForFunction(async () => (await window.light.initial()).queue.length === 1)
  assert.deepEqual(await queue(), ['长夏的回声'])
  await list.nth(1).locator('.leader-play').click()
  await w.waitForFunction(async () => (await window.light.initial()).queue.length === 3)
  assert.deepEqual((await queue()).slice(0, 2), ['长夏的回声', '微光'])
  await expectCurrent(1)
  // Unhandled provider requests return 404 in this isolated fixture. A retry
  // must keep the queue entry and advance only the failed playback session.
  const retry = list.nth(1).getByRole('button', { name: /^Retry playback/ })
  await retry.waitFor()
  const playback = () => w.evaluate(async () => {
    const state = await window.light.initial()
    return { key: state.current, session: state.session, entries: state.queue.map((e) => e.key) }
  })
  const failed = await playback()
  await retry.click()
  await w.waitForFunction(async (last) => (await window.light.initial()).session > last, failed.session)
  const retried = await playback()
  assert.equal(retried.key, failed.key)
  assert.deepEqual(retried.entries, failed.entries)
  console.log('PASS failed song can retry in the same queue position')
  await dialog.getByRole('button', { name: 'Play 3 tracks' }).click()
  await expectCurrent(0)
  assert.equal((await queue()).length, 3)
  await prefs({ queuePlacement: 'insert' })
  await list.nth(2).getByRole('button', { name: 'Play next' }).click()
  await w.waitForFunction(async () => {
    const s = await window.light.initial()
    return s.tracks[s.queue[1]?.id]?.title.startsWith('候鸟')
  })
  await close()
  assert.ok(await trigger(0).evaluate((el) => el === document.activeElement))
  await resize(1200)
  console.log('PASS English light reduced motion at 200%, favorite, queue and playback scope')
  await prefs({ language: 'zh' })
  await w.getByLabel('推荐音源', { exact: true }).selectOption('BI')
  await cards.first().filter({ hasText: '音乐热榜' }).waitFor()
  await trigger(0).click()
  await list.nth(1).waitFor()
  assert.deepEqual(await ranks(list), ['1', '3'])
  assert.equal(await dialog.locator('.leader-play, .primary').count(), 0)
  assert.equal(await list.first().locator('.bili-actions button').count(), 2)
  await dialog.getByText('查看完整榜单').click()
  const entries = w.locator('.bili-chart li')
  await entries.nth(2).waitFor()
  assert.deepEqual(await ranks(entries), ['1', '3', '-'])
  console.log('PASS Bilibili preserves video actions and display-only positions')
  await w.locator('aside .nav[aria-label="我的收藏"]').click()
  await w.getByPlaceholder('搜索全部收藏').fill('飙升榜')
  const favorite = w.locator('.fav-result').filter({ hasText: '飙升榜' })
  await favorite.locator('.resource-more').click()
  await w.getByRole('menuitem', { name: '查看榜单前三名' }).click()
  await list.nth(2).waitFor()
  assert.deepEqual(await ranks(list), ['1', '2', '3'])
  await close()
  assert.ok(await favorite.evaluate((el) => el.contains(document.activeElement)))
  assert.deepEqual(errors, [])
  console.log('PASS saved chart preview and focus return from mixed favorites')
} finally {
  await app?.close()
  profile.remove()
}
