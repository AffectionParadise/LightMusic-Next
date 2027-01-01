import { recommendationTab } from './recommendation-tab.mjs'
// 在 npm run build 后运行，仅替换目录响应。
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempDisposableSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'

const profile = mkdtempDisposableSync(join(tmpdir(), 'lm-segments-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const shots = process.env.LIGHTMUSIC_SHOTS
if (shots) mkdirSync(shots, { recursive: true })
const scale = env.LIGHTMUSIC_TEST_SCALE || '1'
const app = await electron.launch({
  env,
  args: [resolve('.'), '--mute-audio', '--force-device-scale-factor=' + scale]
})
try {
  const w = await app.firstWindow()
  w.setDefaultTimeout(6000)
  const errors = []
  w.on('pageerror', (error) => errors.push(error.message))
  await w.waitForSelector('main')
  const shot = async (name) => {
    if (shots)
      await w.screenshot({
        path: join(shots, 'segments-' + scale + '-' + name + '.png'),
        animations: 'disabled'
      })
  }
  const resize = (width) =>
    app.evaluate(
      ({ BrowserWindow }, width) =>
        BrowserWindow.getAllWindows()
          .find((win) => win.webContents.getURL().includes('index.html'))
          .setContentSize(width, 660),
      width
    )
  await app.evaluate(({ ipcMain }) => {
    globalThis.requests = []
    ipcMain.removeHandler('recommendation-tags')
    ipcMain.handle('recommendation-tags', () => ({ tags: [], failed: [] }))
    ipcMain.removeHandler('discover')
    for (const channel of ['artist-info', 'rank-info']) {
      ipcMain.removeHandler(channel)
      ipcMain.handle(channel, () => undefined)
    }
    ipcMain.handle('discover', async (_, kind, term, page, source) => {
      globalThis.requests.push([source, kind, term])
      if (term === globalThis.hold) {
        globalThis.hold = undefined
        await new Promise((resolve) => {
          globalThis.resume = resolve
        })
      }
      const item = (kind, id, name) => ({ source, kind, id, name, by: '' })
      const result = { items: [item('album', '42', kind + ' · ' + term)], songs: [], more: false }
      if (kind === 'rank')
        result.items = [
          item('artist', '123', '示例歌手'),
          item('rank', '67149', '数字专辑'),
          item('rank', '33911', '由你榜'),
          item('rank', '44687', '铃声'),
          item('rank', '141931', '实体')
        ]
      if (kind === 'kgSheetsId') {
        result.items = [item('album', '42', '练习曲 · 示例曲谱')]
        if (term === 'rec_3_9') {
          result.items = Array.from({ length: 35 }, (_, i) => item('album', String(100 + i), '练习曲 ' + i))
          result.songs = Array.from({ length: 8 }, (_, i) => ({
            id: 'KG' + i, source, title: (i ? '练习曲 ' : '前奏 ') + i, artist: '乐手', duration: 120,
            resourceId: String(i + 1), mvId: i % 2 ? '22' : undefined, catalogueMatch: true
          }))
        }
        result.kg = term.startsWith('pick')
          ? { collections: [{ id: '83', title: '乐谱示例', sample: ['练习曲'] }] }
          : { tags: [{ id: '9', name: '流行' }] }
      }
      if (kind === 'kgBooksId')
        result.kg = {
          tags: term === '906' ? [{ id: '906', name: '小说' }, { id: '907', name: '故事' }] : [],
          bookRanks: term === '906' ? [
            { id: 'rank_1', name: '热度榜' },
            { id: 'rank_2', name: '人气榜' }
          ] : []
        }
      if (kind === 'qqVideosId') result.categories = []
      if (kind === 'artistVideosId') result.categories = ['0 全部', '22 现场', '23 官方', '22 重复']
      return result
    })
  })
  await resize(1050)
  await w.locator('aside .nav').filter({ hasText: '推荐' }).click()
  const page = w.locator('.discover-page:visible')
  const station = page.locator('select.station')
  const ready = () => page.locator('.catalogue-scroll[aria-busy=false]').waitFor()
  const button = (host, name) => host.getByRole('button', { name, exact: true })
  const control = (label) => page.getByRole('group', { name: label, exact: true })
  const last = () => app.evaluate(() => globalThis.requests.at(-1))
  const choose = async (title) => {
    await station.selectOption('KG')
    await ready()
    await recommendationTab(w, title)
    await ready()
  }
  const check = async (label, expected) => {
    const row = control(label)
    await row.locator('[aria-pressed="true"]').waitFor()
    assert.equal(await row.locator('[aria-pressed="true"]').innerText(), expected)
    const good = await row.evaluate(async (el) => {
      await Promise.allSettled(el.getAnimations({ subtree: true }).map((a) => a.finished))
      const active = el.querySelector('[aria-pressed="true"]')
      const mark = getComputedStyle(el, '::before')
      const x = parseFloat(mark.translate) || 0
      const dx = mark.translate.includes('%') ? (x * parseFloat(mark.width)) / 100 : x
      const width = el.offsetWidth
      const previous = el.style.cssText
      el.style.width = 'max-content'
      el.style.minWidth = '0'
      const natural = el.offsetWidth
      el.style.cssText = previous
      return (
        width <= natural + 1 &&
        !active.disabled &&
        active.tabIndex === 0 &&
        el.querySelectorAll('[tabindex="0"]').length === 1 &&
        Math.abs(parseFloat(mark.left) + dx - active.offsetLeft) <= 1 &&
        Math.abs(parseFloat(mark.width) - active.offsetWidth) <= 1 &&
        Array.from(el.querySelectorAll('button')).every((b) => b.scrollWidth <= b.clientWidth + 1)
      )
    })
    assert.ok(good, label + ' selection geometry')
  }
  // 即使桌面很宽，短来源列表也应止于最后一个按钮。
  await resize(1366)
  await station.selectOption('KW')
  await recommendationTab(w, '新歌')
  await ready()
  const filters = control('筛选推荐分类')
  await button(filters, '首页新单曲').waitFor()
  const sections = page.locator('.browse-nav')
  const checkCompact = async (bar) => {
    assert.equal(await bar.locator('.browse-more').count(), 0)
    const sizes = await bar.evaluate((row) => {
      const style = getComputedStyle(row)
      const buttons = row.querySelectorAll(':scope > button')
      const labels = row.querySelectorAll('.choice-measure i')
      const last = buttons[buttons.length - 1]
      const padding = parseFloat(style.paddingRight)
      return {
        tail: row.clientWidth - last.offsetLeft - last.offsetWidth - padding,
        growth: Math.max(...Array.from(buttons, (b, i) => b.offsetWidth - labels[i].offsetWidth))
      }
    })
    assert.ok(Math.abs(sizes.tail) <= 2, JSON.stringify(sizes))
    assert.ok(sizes.growth <= 2, JSON.stringify(sizes))
  }
  await checkCompact(filters)
  await checkCompact(sections)
  await button(filters, '默认分类').press('ArrowRight')
  await ready()
  assert.equal(await filters.locator('[aria-pressed=true]').innerText(), '首页新单曲')
  await shot('short-choices')
  await resize(690)
  await sections.locator('.browse-more').waitFor()
  await resize(1366)
  await sections.locator('.browse-more').waitFor({ state: 'detached' })
  await checkCompact(filters)
  await checkCompact(sections)
  await resize(1050)
  await choose('曲谱目录')
  const main = control('曲谱分类')
  const order = control('曲谱排序')
  await check('曲谱分类', '按乐器找谱')
  await check('曲谱排序', '曲谱榜')
  await shot('scores')
  await page.getByLabel('乐器', { exact: true }).selectOption('3')
  await ready()
  await page.getByLabel('曲谱风格').selectOption('9')
  await ready()
  const switcher = await order.elementHandle()
  await button(order, '曲谱榜').press('ArrowRight')
  await ready()
  assert.deepEqual(await last(), ['KG', 'kgSheetsId', 'rec_3_9'])
  assert.ok(await switcher.evaluate((el) => el.contains(document.activeElement)))
  await check('曲谱排序', '推荐曲谱')
  await page.locator('.page-filter button[aria-expanded]').click()
  const filter = page.locator('.page-filter input')
  const clear = page.locator('.page-filter .field-clear')
  assert.ok(await clear.isDisabled())
  const rows = page.locator('.resource-song')
  const total = await rows.count()
  const scoreLayout = await rows.nth(1).evaluate(async (row) => {
    const list = row.closest('.song-results')
    const previous = list.style.cssText
    const scroller = list.closest('.catalogue-scroll')
    const top = scroller.scrollTop
    const issues = []
    try {
      for (const width of [445, 406, 405, 350, 349, 250, 249, 169]) {
        list.style.width = width + 'px'
        list.style.flex = 'none'
        row.scrollIntoView({ block: 'center', behavior: 'instant' })
        await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))
        if (list.clientWidth !== width || row.scrollHeight > row.clientHeight + 1 ||
            row.scrollWidth > row.clientWidth + 1) issues.push([width, 'overflow'])
        for (const selector of ['.track-name strong', '.kg-open-score', '.bound-mv', '.track-mark']) {
          const el = row.querySelector(selector)
          const box = el.getBoundingClientRect()
          const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)
          if (!el.contains(hit) || (el.tagName === 'STRONG' && box.width < 40)) issues.push([width, selector, box.width])
        }
      }
    } finally {
      list.style.cssText = previous
      scroller.scrollTo({ top, behavior: 'instant' })
    }
    return issues
  })
  assert.deepEqual(scoreLayout, [])
  // 首次组字和已有筛选时都要清掉预编辑。下一次输入不能接在旧草稿之后。
  const ime = await w.context().newCDPSession(w)
  try {
    for (const prefix of ['', '不存在的曲目']) {
      await filter.fill(prefix)
      await ime.send('Input.imeSetComposition', { text: 'pin', selectionStart: 3, selectionEnd: 3 })
      assert.equal(await filter.inputValue(), prefix + 'pin')
      assert.equal(await rows.count(), prefix ? 0 : total)
      await clear.click()
      assert.ok(await filter.evaluate((el) => !el.value && el === document.activeElement))
      assert.equal(await rows.count(), total)
      await ime.send('Input.insertText', { text: '新' })
      assert.equal(await filter.inputValue(), '新')
      await clear.click()
    }
  } finally {
    await ime.detach()
  }
  await filter.fill('不存在的曲目')
  assert.equal(await rows.count(), 0)
  await clear.click()
  assert.equal(await filter.inputValue(), '')
  assert.equal(await rows.count(), total)
  assert.ok(await filter.evaluate((el) => el === document.activeElement))
  assert.ok(await clear.isDisabled())
  await filter.fill('1')
  await filter.press('Tab')
  assert.ok(await clear.evaluate((el) => el === document.activeElement))
  await clear.press('Space')
  assert.equal(await filter.inputValue(), '')
  assert.ok(await filter.evaluate((el) => el === document.activeElement))
  await filter.fill('练习曲')
  assert.equal(await rows.count(), 7)
  for (const i of [0, 3]) await rows.nth(i).dispatchEvent('click', { ctrlKey: true })
  const selected = page.locator('.resource-song.selected')
  assert.equal(await selected.count(), 2)
  const tile = page.locator('.tile').nth(20).locator('button').first()
  const scroll = () => page.locator('.catalogue-scroll').evaluate((el) => el.scrollTop)
  await tile.scrollIntoViewIfNeeded()
  const top = await scroll()
  assert.ok(top > 0)
  await tile.click()
  await ready()
  assert.deepEqual(await last(), ['KG', 'albumId', '120'])
  await page.locator('.result-back').click()
  await ready()
  await check('曲谱排序', '推荐曲谱')
  assert.equal(await page.getByLabel('乐器', { exact: true }).inputValue(), '3')
  assert.equal(await page.getByLabel('曲谱风格').inputValue(), '9')
  assert.equal(await filter.inputValue(), '练习曲')
  assert.ok(Math.abs((await scroll()) - top) <= 1, 'restore catalogue scroll')
  assert.ok(await tile.evaluate((el) => el === document.activeElement))
  assert.equal(await selected.count(), 2)
  await rows.nth(5).dispatchEvent('click', { shiftKey: true })
  assert.deepEqual(await rows.evaluateAll((els) =>
    els.flatMap((el, i) => el.classList.contains('selected') ? [i] : [])
  ), [3, 4, 5])
  await page.locator('.page-filter button[aria-expanded]').click()
  assert.equal(await selected.count(), 0)
  console.log('PASS album back restores segment, genre, filter, scroll, focus and multi-selection anchor')
  const track = await main.elementHandle()
  await app.evaluate(() => {
    globalThis.hold = 'pick_2_0'
  })
  await button(main, '精选谱单').click()
  await page.locator('.catalogue-scroll[aria-busy=true]').waitFor()
  await w.keyboard.press('ArrowRight')
  await w.keyboard.press('End')
  await w.keyboard.press('ArrowLeft')
  await ready()
  await app.evaluate(() => globalThis.resume())
  assert.ok(await track.evaluate((el) => el.contains(document.activeElement)))
  await check('曲谱分类', '钢琴教材')
  assert.equal(await order.count(), 0)
  await button(main, '精选谱单').click()
  await button(page, '查看示例曲目').click()
  await ready()
  await check('曲谱分类', '精选谱单')
  await button(main, '精选谱单').click()
  await button(page, '查看示例曲目').waitFor()
  await button(page, '查看示例曲目').click()
  await ready()
  await button(main, '钢琴教材').click()
  await ready()
  await button(main, '按乐器找谱').click()
  await ready()
  await resize(720)
  await w.evaluate(() =>
    window.light.send({ type: 'settings', patch: { language: 'en', theme: 'day', reduce: true } })
  )
  await check('Sheet music sections', 'Instruments')
  await check('Score order', 'Featured scores')
  assert.deepEqual(await last(), ['KG', 'kgSheetsId', 'rec_3_9'])
  await button(control('Score order'), 'Top scores').click()
  await ready()
  await check('Score order', 'Top scores')
  assert.deepEqual(await last(), ['KG', 'kgSheetsId', 'rank_3_9'])
  assert.equal(await page.locator('.discoveryTitle strong').first().innerText(), 'Sheet music')
  assert.ok(await page.locator('.kg-extras').evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
  await shot('narrow')
  await w.evaluate(() => window.light.send({ type: 'settings', patch: { language: 'zh', reduce: false } }))
  await resize(960)
  const back = () => page.locator('.result-back').click()
  const exitDetail = async () => {
    const before = await app.evaluate(() => globalThis.requests.length)
    await back()
    assert.ok(await station.isVisible(), 'one Back must restore the source, not the previous filter')
    assert.equal(await app.evaluate(() => globalThis.requests.length), before)
  }
  assert.equal(await page.locator('.result-back').count(), 0)
  await app.evaluate(() => { globalThis.hold = '906' })
  await recommendationTab(w, '免费听书')
  await page.locator('.catalogue-scroll[aria-busy=true]').waitFor()
  const shelf = control('听书栏目')
  const marker = () => shelf.evaluate((el) => parseFloat(getComputedStyle(el, '::before').width))
  const initialWidth = await marker()
  assert.ok(await button(shelf, '听书榜单').isDisabled())
  await app.evaluate(() => globalThis.resume())
  await ready()
  assert.ok(await button(shelf, '听书榜单').isEnabled())
  assert.equal(await marker(), initialWidth)
  await check('听书栏目', '分类听书')
  await page.getByLabel('免费听书分类').selectOption('907')
  await ready()
  assert.equal(await page.getByLabel('免费听书分类').inputValue(), '907')
  await button(control('听书栏目'), '本周新书').click()
  await ready()
  await button(control('听书栏目'), '每日书单').click()
  await ready()
  assert.equal(await page.locator('.discoveryTitle strong').first().innerText(), '免费听书')
  await button(control('听书栏目'), '听书榜单').click()
  await button(control('听书榜单'), '人气榜').click()
  await ready()
  await check('听书榜单', '人气榜')
  await page.locator('.tile').first().locator('button').first().click()
  await ready()
  await back()
  await check('听书榜单', '人气榜')
  const search = page.locator('.kg-extras').getByRole('searchbox')
  await search.fill('故事')
  await search.press('Enter')
  await ready()
  await button(page, '免费听书').click()
  await check('听书榜单', '人气榜')
  await recommendationTab(w, '曲谱目录')
  await check('曲谱排序', '曲谱榜')
  await recommendationTab(w, '免费听书')
  await check('听书榜单', '人气榜')
  await app.evaluate(() => { globalThis.hold = 'week' })
  await button(control('听书栏目'), '本周新书').click()
  await page.locator('.catalogue-scroll[aria-busy=true]').waitFor()
  await check('听书栏目', '本周新书')
  await recommendationTab(w, '榜单')
  await app.evaluate(() => globalThis.resume())
  await ready()
  assert.equal(await page.locator('.browse-nav [aria-current]').innerText(), '榜单')
  assert.equal(await page.locator('.result-back').count(), 0)
  const openTile = (name) =>
    page.locator('.tile').filter({ hasText: name }).first().locator('button').first().click()
  for (const [tile, label, choice] of [
    ['数字专辑', '数字专辑销量', '数字专辑总榜'],
    ['由你榜', '音乐榜单', '浪潮榜'],
    ['铃声', '铃声榜单', '短信铃声原曲'],
    ['实体', '实体榜单', '实体专辑年榜']
  ]) {
    await openTile(tile)
    await button(control(label), choice).click()
    await ready()
    await check(label, choice)
    await exitDetail()
  }
  for (const source of ['KG', 'QQ']) {
    await station.selectOption(source)
    await ready()
    await openTile('示例歌手')
    const views = page.locator('.profile-tabs')
    if (source === 'KG') {
      await button(control('歌手作品'), '最新歌曲').click()
      await check('歌手作品', '最新歌曲')
    }
    await button(views, '专辑').click()
    const label = source === 'KG' ? '专辑排序' : '专辑类型'
    const album = source === 'KG' ? '热门专辑' : '现场专辑'
    await button(control(label), album).click()
    await check(label, album)
    assert.equal(await button(views, '专辑').getAttribute('aria-pressed'), 'true')
    await button(views, 'MV').click()
    await ready()
    if (source === 'QQ')
      assert.deepEqual(await control('视频分类').getByRole('button').allTextContents(), ['全部视频', '现场', '官方'])
    await button(control('视频分类'), '现场').click()
    await check('视频分类', '现场')
    await button(control('视频分类'), '全部视频').click()
    await ready()
    assert.deepEqual(await last(), [source, 'artistVideosId', '123'])
    await exitDetail()
  }
  assert.deepEqual(errors, [])
  console.log(
    'PASS segmented controls: score levels, focus, delayed changes, books, charts and artist filters at',
    scale
  )
} finally {
  await app.close()
  profile.remove()
}
