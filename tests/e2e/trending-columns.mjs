import assert from 'node:assert/strict'
import { mkdtempDisposableSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'

using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-trends-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const launch = () =>
  electron.launch({ env, args: [resolve('.'), '--mute-audio', '--disable-audio-output'] })
let app = await launch()
try {
  const w = await app.firstWindow()
  w.setDefaultTimeout(6500)
  await w.waitForSelector('main')
  const settings = (patch) => w.evaluate((patch) => window.light.send({ type: 'settings', patch }), patch)
  await settings({ language: 'zh', reduce: true, followOS: false, hotSearch: true, suggest: false })

  await app.evaluate(({ ipcMain }) => {
    globalThis.trendRequests = 0
    globalThis.qqStarted = new Promise((resolve) => {
      globalThis.startQQ = resolve
    })
    ipcMain.removeHandler('discover')
    ipcMain.handle('discover', async (_, kind, term, page, source) => {
      if (kind === 'suggest') return { items: [], songs: [], notes: [source + ' 建议 ' + term] }
      if (kind !== 'trends') return { items: [], songs: [] }
      globalThis.trendRequests++
      if (source === 'NC') return { items: [], songs: [], notes: [] }
      if (source === 'KG' && !globalThis.retried) {
        globalThis.retried = true
        throw Error('offline')
      }
      if (source === 'QQ')
        await new Promise((resolve) => {
          globalThis.releaseQQ = resolve
          globalThis.startQQ(true)
        })
      const notes = Array.from(
        { length: source === 'ALL' ? 173 : source === 'KW' ? 15 : 31 },
        (_, i) => source + ' 热门歌曲' + i + ' · Live Acoustic Session'
      )
      const failed = source === 'ALL' ? ['NC'] : []
      return { items: [], songs: [], notes: [...notes, '', notes[0]], failed }
    })
  })
  await w.locator('aside .nav').filter({ hasText: '搜索' }).click()
  const picker = w.locator('.search-page .source-picker select')
  await settings({ defaultSource: 'KW', rememberSources: false })
  await w.waitForFunction(() => document.querySelector('.search-page .source-picker select').value === 'KW')
  await w.locator('.trending-terms button').first().waitFor()
  await settings({ hotSearch: false, defaultSource: 'NC', suggest: true })
  await w.waitForFunction(() => document.querySelector('.search-page .source-picker select').value === 'NC')
  await w.locator('.trending-section').waitFor({ state: 'hidden' })
  const term = w.locator('.search-page input[aria-label="搜索在线歌曲"]')
  await term.fill('验收')
  const hint = w.getByText('NC 建议 验收', { exact: true })
  await hint.waitFor()
  await settings({ suggest: false })
  await hint.waitFor({ state: 'hidden' })
  await term.fill('')
  await settings({ hotSearch: true, rememberSources: true, defaultSource: 'ALL' })
  console.log('PASS source selection, disabling suggestions while open and restoring hot search')
  await picker.selectOption('QS')
  const grid = w.locator('.trending-terms')
  const group = w.locator('.search-caption .segments')
  const section = w.locator('.trending-section')
  const toggle = section.locator('.search-caption button[aria-expanded]')
  const layout = async (columns, expanded = true) => {
    await w
      .locator('.trending-terms[data-columns="' + columns + '"] button')
      .last()
      .waitFor()
    const actual = await grid.evaluate((el) => {
      const buttons = Array.from(el.querySelectorAll('button'))
      const left = [...new Set(buttons.map((b) => b.offsetLeft))].sort((a, b) => a - b)
      return {
        columns: buttons.map((b) => left.indexOf(b.offsetLeft)),
        fits:
          el.scrollWidth <= el.clientWidth + 1 && buttons.every((b) => b.scrollWidth <= b.clientWidth + 1)
      }
    })
    const lengths = expanded ? (columns === 2 ? [16, 15] : [11, 10, 10]) : Array(columns).fill(5)
    assert.deepEqual(
      actual.columns,
      lengths.flatMap((n, i) => Array(n).fill(i))
    )
    assert.ok(actual.fits)
    assert.equal(await toggle.getAttribute('aria-expanded'), String(expanded))
    assert.equal(await toggle.getAttribute('aria-controls'), await grid.getAttribute('id'))
    assert.equal(await toggle.locator('svg').count(), 1)
    assert.equal(await toggle.evaluate(el => getComputedStyle(el, '::after').content), 'none')
  }
  await layout(2, false)
  const requests = await app.evaluate(() => globalThis.trendRequests)
  await section.getByText('汽水音乐 · 10 / 31 条').waitFor()
  await group.getByRole('button', { name: '3 列' }).click()
  await layout(3, false)
  await section.getByText('汽水音乐 · 15 / 31 条').waitFor()
  const preview = await grid.locator('button span').allTextContents()
  await section.getByRole('button', { name: '显示全部热搜' }).press('Enter')
  await layout(3)
  assert.deepEqual((await grid.locator('button span').allTextContents()).slice(0, 15), preview)
  await section.getByRole('button', { name: '收起热搜' }).click()
  await layout(3, false)
  await toggle.press('Space')
  await group.getByRole('button', { name: '2 列' }).click()
  await layout(2)
  await w.locator('.trending-section small').filter({ hasText: '汽水音乐 · 31 条' }).waitFor()
  await grid.locator('button').last().click({ button: 'right' })
  await w.getByRole('menuitem', { name: '搜索', exact: true }).waitFor()
  await w.keyboard.press('Escape')
  assert.ok(await grid.locator('button').last().evaluate((el) => document.activeElement === el))
  const twoColumnHeight = await grid.evaluate((el) => el.offsetHeight)
  await group.getByRole('button', { name: '2 列' }).press('ArrowRight')
  await layout(3)
  assert.equal(await app.evaluate(() => globalThis.trendRequests), requests)
  assert.ok((await grid.evaluate((el) => el.offsetHeight)) < twoColumnHeight)
  const win = await app.browserWindow(w)
  await win.evaluate((win) => win.setContentSize(690, 490))
  const [width, height] = await win.evaluate((win) => win.getContentSize())
  await win.dispose()
  // Windows 在缩放屏上可能把最小尺寸取整至 692 × 492。
  assert.ok(Math.abs(width - 690) <= 2 && Math.abs(height - 490) <= 2, [width, height].join(' × '))
  // 主窗口在此尺寸下通过调整 webContents 缩放适配界面。
  await w.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  )
  await section.evaluate((el) => {
    el.style.width = '350px'
  })
  assert.equal(await grid.evaluate((el) => el.clientWidth), 350)
  assert.ok(await section.evaluate((el) => el.scrollWidth <= el.clientWidth))
  await layout(3)
  await section.evaluate((el) => {
    el.style.removeProperty('width')
  })
  await layout(3)
  await w.getByRole('button', { name: '设置', exact: true }).click()
  await w.locator('.pref-grid nav').getByText('搜索与推荐', { exact: true }).click()
  const prefs = w.locator('.pref-grid').getByRole('group', { name: '热搜列数' })
  await prefs.locator('[data-value="3"][aria-pressed="true"]').waitFor()
  await prefs.getByRole('button', { name: '2 列' }).click()
  const findSetting = w.locator('.pref-search input')
  for (const term of ['关键词高亮', '关键词强调']) {
    await findSetting.fill(term)
    await w.locator('.pref-results').getByText('强调搜索结果中的关键词', { exact: true }).waitFor()
  }
  await findSetting.press('Enter')
  const emphasis = w.locator('[data-pref="highlightSearchResults"] input[type="checkbox"]')
  await emphasis.and(w.locator(':focus')).waitFor()
  assert.ok(await emphasis.isChecked())
  await emphasis.uncheck()
  await w.keyboard.press('Escape')
  await layout(2)
  await settings({ language: 'en', appearanceMode: 'light' })
  await group.getByRole('button', { name: '3 columns' }).click()
  await layout(3)
  await grid.locator('button').last().focus()
  await w.waitForFunction(() => {
    const row = document.activeElement
    const bar = document.querySelector('footer.playback-bar')
    return row?.closest('.trending-terms') && bar && row.getBoundingClientRect().bottom <= bar.getBoundingClientRect().top
  })
  assert.equal(await grid.locator('button b').last().innerText(), '31')
  await w.keyboard.press('Tab')
  const bottom = section.getByRole('button', { name: 'Collapse and return to top' })
  assert.ok(await bottom.evaluate((el) => document.activeElement === el))
  await w.keyboard.press('Enter')
  await layout(3, false)
  assert.ok(await toggle.evaluate((el) => document.activeElement === el))
  assert.ok(
    await toggle.evaluate((el) => el.getBoundingClientRect().top >= el.closest('.scroll').getBoundingClientRect().top)
  )
  const showAll = section.getByRole('button', { name: 'Show all trends' })
  await showAll.click()
  await picker.selectOption('ALL')
  await section.getByText('Some sources did not respond').waitFor()
  await layout(3, false)
  await showAll.click()
  assert.equal(await grid.locator('button b').last().innerText(), '173')
  await bottom.focus()
  assert.ok(
    await bottom.evaluate((el) =>
      el.getBoundingClientRect().bottom <= document.querySelector('footer.playback-bar').getBoundingClientRect().top
    )
  )
  await bottom.click()
  await layout(3, false)
  await picker.selectOption('KW')
  await section.getByText(/15 terms/).waitFor()
  assert.equal(await grid.locator('button').count(), 15)
  assert.equal(await toggle.count(), 0)
  await group.getByRole('button', { name: '2 columns' }).click()
  await layout(2, false)
  await group.getByRole('button', { name: '3 columns' }).click()
  await section.getByText(/15 terms/).waitFor()
  assert.equal(await toggle.count(), 0)
  await picker.selectOption('NC')
  await w.getByText('No trending searches yet').waitFor()
  assert.equal(await toggle.count(), 0)
  await picker.selectOption('QQ')
  assert.equal(
    await app.evaluate(() =>
      Promise.race([globalThis.qqStarted, new Promise((resolve) => setTimeout(() => resolve(false), 3000))])
    ),
    true
  )
  await picker.selectOption('KG')
  await w.getByText('Could not load trends').waitFor()
  assert.equal(await toggle.count(), 0)
  await w.locator('.trending-status button').click()
  await layout(3, false)
  await app.evaluate(() => globalThis.releaseQQ())
  await w.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  )
  assert.ok((await grid.locator('button span').first().innerText()).startsWith('KG 热门歌曲0'))
  await settings({ hotSearch: false })
  await grid.waitFor({ state: 'detached' })
  await settings({ hotSearch: true })
  await layout(3, false)
  await showAll.click()
  await layout(3)
  assert.ok((await grid.locator('button span').last().innerText()).startsWith('KG 热门歌曲30'))
  await app.close()
  app = await launch()
  const next = await app.firstWindow()
  await next.waitForSelector('main')
  const saved = await next.evaluate(async () => (await window.light.initial()).prefs)
  assert.equal(saved.hotSearchColumns, 3)
  assert.equal(saved.highlightSearchResults, false)
  console.log('PASS trend preview, expand/collapse, 2/3 columns, keyboard, sources, narrow window, English and restart')
} finally {
  await app.close()
}
