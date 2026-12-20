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
        { length: 31 },
        (_, i) => source + ' 热门歌曲' + i + ' · Live Acoustic Session'
      )
      return { items: [], songs: [], notes: [...notes, '', notes[0]] }
    })
  })
  await w.locator('aside .nav').filter({ hasText: '搜索' }).click()
  const picker = w.locator('.search-page .source-picker select')
  await picker.selectOption('QS')
  const grid = w.locator('.trending-terms')
  const group = w.locator('.search-caption .segments')
  const layout = async (columns) => {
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
    const lengths = columns === 2 ? [16, 15] : [11, 10, 10]
    assert.deepEqual(
      actual.columns,
      lengths.flatMap((n, i) => Array(n).fill(i))
    )
    assert.ok(actual.fits)
  }
  await layout(2)
  await w.locator('.trending-section small').filter({ hasText: '汽水音乐 · 31 条' }).waitFor()
  const twoColumnHeight = await grid.evaluate((el) => el.offsetHeight)
  const count = await app.evaluate(() => globalThis.trendRequests)
  await group.getByRole('button', { name: '2 列' }).press('ArrowRight')
  await layout(3)
  assert.equal(await app.evaluate(() => globalThis.trendRequests), count)
  assert.ok((await grid.evaluate((el) => el.offsetHeight)) < twoColumnHeight)
  const win = await app.browserWindow(w)
  await win.evaluate((win) => win.setContentSize(690, 490))
  const [width, height] = await win.evaluate((win) => win.getContentSize())
  await win.dispose()
  // Windows can round the requested minimum to 692 × 492 on scaled displays.
  assert.ok(Math.abs(width - 690) <= 2 && Math.abs(height - 490) <= 2, [width, height].join(' × '))
  // The main window fits the UI by adjusting the webContents zoom at this size.
  await w.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  )
  await grid.evaluate((el) => {
    el.style.width = '350px'
  })
  assert.equal(await grid.evaluate((el) => el.clientWidth), 350)
  await layout(3)
  await grid.evaluate((el) => {
    el.style.removeProperty('width')
  })
  await layout(3)
  await w.getByRole('button', { name: '设置', exact: true }).click()
  await w.locator('.pref-grid nav').getByText('搜索与推荐', { exact: true }).click()
  const prefs = w.locator('.pref-grid').getByRole('group', { name: '热搜列数' })
  await prefs.locator('[data-value="3"][aria-pressed="true"]').waitFor()
  await prefs.getByRole('button', { name: '2 列' }).click()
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
  await picker.selectOption('NC')
  await w.getByText('No trending searches yet').waitFor()
  await picker.selectOption('QQ')
  assert.equal(
    await app.evaluate(() =>
      Promise.race([globalThis.qqStarted, new Promise((resolve) => setTimeout(() => resolve(false), 3000))])
    ),
    true
  )
  await picker.selectOption('KG')
  await w.getByText('Could not load trends').waitFor()
  await w.locator('.trending-status button').click()
  await layout(3)
  await app.evaluate(() => globalThis.releaseQQ())
  await w.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  )
  assert.ok((await grid.locator('button span').first().innerText()).startsWith('KG 热门歌曲0'))
  await settings({ hotSearch: false })
  await grid.waitFor({ state: 'detached' })
  await settings({ hotSearch: true })
  await layout(3)
  assert.ok((await grid.locator('button span').last().innerText()).startsWith('KG 热门歌曲30'))
  await app.close()
  app = await launch()
  const next = await app.firstWindow()
  await next.waitForSelector('main')
  assert.equal(await next.evaluate(async () => (await window.light.initial()).prefs.hotSearchColumns), 3)
  console.log('PASS 2/3 columns, keyboard, narrow window, settings sync, English and restart')
} finally {
  await app.close()
}
