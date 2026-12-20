// Run after npm run build. Only catalogue responses are fixtures.
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempDisposableSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'

const entries = {
  XM: [
    ['FM 直播电台', 'xmFm', ''],
    ['精选与频道', 'xmHome', ''],
    ['分类专辑', 'xmCategory', ''],
    ['最近更新', 'xmLatest', ''],
    ['主播榜', 'xmAnchors', '']
  ],
  QI: [
    ['随机电台', 'qiRadio', ''],
    ['首页推荐', 'qiBanners', ''],
    ['推荐歌手', 'qiArtists', ''],
    ['精选视频', 'qiVideos', '']
  ],
  KG: [
    ['推荐榜单', 'kgChartsId', 'recommended'],
    ['免费听书', 'kgBooksId', '906'],
    ['曲谱目录', 'kgSheetsId', 'rank_1_0']
  ],
  QQ: [
    ['音乐雷达', 'qqRadar', ''],
    ['更多推荐歌单', 'qqFeed', '']
  ]
}
const profile = mkdtempDisposableSync(join(tmpdir(), 'lm-features-'))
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
        path: join(shots, 'features-' + scale + '-' + name + '.png'),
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
    ipcMain.handle('discover', async (_, kind, term, page, source) => {
      globalThis.requests.push([source, kind, term, page])
      if (globalThis.hold === kind) {
        globalThis.hold = ''
        await new Promise((resolve) => {
          globalThis.release = resolve
        })
      }
      if (globalThis.fail === kind) {
        globalThis.fail = ''
        throw Error('catalog-offline')
      }
      if (globalThis.empty === kind) {
        globalThis.empty = ''
        return { items: [], songs: [], more: false }
      }
      const items = Array.from({ length: 24 }, (_, i) => ({
        source,
        kind: 'rank',
        id: String(i + 1),
        name: source + ' · ' + kind + ' ' + (i + 1),
        by: ''
      }))
      return { items, songs: [], notes: [], more: false }
    })
  })
  const requests = () => app.evaluate(() => globalThis.requests)
  await resize(1100)
  await w.locator('aside .nav').filter({ hasText: '推荐' }).click()
  const page = w.locator('.discover-page:visible')
  const station = page.locator('select.station')
  const trigger = page.locator('.source-features')
  const menu = w.getByRole('menu', { name: '音源特色' })
  const back = page.locator('.result-back')
  const scroll = page.locator('.catalogue-scroll')
  const ready = () => page.locator('.catalogue-scroll[aria-busy=false]').waitFor()
  const focused = (selector) => w.waitForFunction((css) => document.activeElement?.matches(css), selector)
  const fits = (el) => el.scrollWidth <= el.clientWidth + 1
  const sources = await station.locator('option').evaluateAll((els) => els.map((el) => el.value))
  for (const source of sources) {
    await station.selectOption(source)
    await ready()
    assert.equal(await trigger.count(), entries[source] ? 1 : 0, source)
    assert.equal(await scroll.locator('.categories, .kg-extras, .qq-actions').count(), 0, source)
    assert.ok(await page.locator('.explore-heading').evaluate(fits), source)
  }
  console.log('PASS source visibility and clean results for', sources.length, 'source choices')
  const icons = new Set()
  for (const [source, actions] of Object.entries(entries)) {
    await station.selectOption(source)
    await ready()
    await scroll.locator(source === 'XM' ? '.tile' : '.chart-feature').first().waitFor()
    if (source === 'QI') await shot('charts')
    const y = await scroll.evaluate((el) => {
      el.scrollTop = 155
      return el.scrollTop
    })
    assert.ok(y > 0)
    await trigger.press('ArrowDown')
    const items = menu.getByRole('menuitem')
    assert.deepEqual(
      await items.allTextContents(),
      actions.map(([label]) => label)
    )
    for (const value of await menu
      .locator('[data-icon]')
      .evaluateAll((els) => els.map((el) => el.dataset.icon)))
      icons.add(value)
    await focused('.source-feature-menu button:first-of-type')
    await w.keyboard.press('ArrowUp')
    await focused('.source-feature-menu button:last-of-type')
    await shot(source)
    await w.keyboard.press('Escape')
    await focused('.source-features')
    for (const [label, kind, term] of actions) {
      const before = (await requests()).length
      await trigger.click()
      await menu.getByRole('menuitem', { name: label, exact: true }).press('Enter')
      await back.waitFor()
      await ready()
      assert.equal(await trigger.count(), 0)
      assert.equal(await menu.count(), 0)
      assert.equal(await page.locator('.discoveryTitle strong').first().innerText(), label)
      await focused('.result-back')
      if (term) await back.click()
      else await w.keyboard.press('Alt+ArrowLeft')
      await focused('.source-features')
      await ready()
      assert.equal(await scroll.evaluate((el) => el.scrollTop), y)
      assert.deepEqual((await requests()).slice(before), [[source, kind, term, 1]])
    }
  }
  assert.equal(icons.size, Object.values(entries).flat().length)
  console.log('PASS fourteen destinations, distinct icons, keyboard, history, focus and scroll')
  await app.evaluate(() => {
    globalThis.hold = 'rank'
  })
  await station.selectOption('QI')
  await page.locator('.catalogue-scroll[aria-busy=true]').waitFor()
  await trigger.click()
  await menu.getByRole('menuitem', { name: '随机电台' }).click()
  await back.waitFor()
  await app.evaluate(() => globalThis.release())
  await ready()
  assert.equal(await page.locator('.discoveryTitle strong').first().innerText(), '随机电台')
  await back.click()
  await scroll.locator('.chart-feature').first().waitFor()
  await app.evaluate(() => {
    globalThis.empty = 'rank'
  })
  await station.selectOption('KG')
  await page.getByText('没有可用内容', { exact: true }).waitFor()
  await trigger.click()
  await menu.getByRole('menuitem', { name: '推荐榜单' }).click()
  await back.click()
  await scroll.locator('.chart-feature').first().waitFor()
  for (const source of ['QQ', 'QI', 'KG', 'NC']) {
    await trigger.click()
    await menu.waitFor()
    await station.selectOption(source)
    await menu.waitFor({ state: 'detached' })
    assert.equal(await page.locator('.source-features[aria-expanded=true]').count(), 0)
  }
  assert.equal(await trigger.count(), 0)
  await app.evaluate(() => {
    globalThis.fail = 'qqRadar'
  })
  await station.selectOption('QQ')
  await ready()
  await trigger.click()
  await menu.getByRole('menuitem', { name: '音乐雷达' }).click()
  await page.getByRole('button', { name: '重试', exact: true }).click()
  await scroll.locator('.tile').first().waitFor()
  assert.deepEqual((await requests()).slice(-1), [['QQ', 'qqRadar', '', 1]])
  await back.click()
  await focused('.source-features')
  await page.locator('.browse-nav').getByRole('button', { name: '热门歌曲' }).click()
  await ready()
  assert.equal(await scroll.locator('.qq-actions').count(), 0)
  await resize(720)
  await w.evaluate(() =>
    window.light.send({ type: 'settings', patch: { language: 'en', theme: 'day', reduce: true } })
  )
  await page.getByRole('button', { name: 'Filter page' }).click()
  await page.getByLabel('Filter current page').fill('QQ')
  const heading = page.locator('.discoveryTitle strong').first()
  assert.equal(await heading.innerText(), 'Popular tracks')
  await trigger.click()
  const english = w.getByRole('menu', { name: 'Source highlights' })
  await english.getByRole('menuitem', { name: 'Recommended playlists' }).waitFor()
  await shot('narrow')
  for (const node of [english, page.locator('.explore-heading'), page.locator('.browse-nav')])
    assert.ok(await node.evaluate(fits))
  assert.ok(
    await english
      .locator('button span')
      .evaluateAll((els) => els.every((el) => el.scrollWidth <= el.clientWidth + 1))
  )
  await english.getByRole('menuitem', { name: 'Recommended playlists' }).click()
  await ready()
  assert.equal(await heading.innerText(), 'Recommended playlists')
  await w.evaluate(() => window.light.send({ type: 'settings', patch: { language: 'zh' } }))
  await heading.filter({ hasText: /^更多推荐歌单$/ }).waitFor()
  await back.click()
  await focused('.source-features')
  assert.equal(await page.getByLabel('筛选当前页').inputValue(), 'QQ')
  assert.equal(await page.locator('.browse-nav [aria-current=page]').innerText(), '热门歌曲')
  assert.equal(await heading.innerText(), '热门歌曲')
  assert.deepEqual(errors, [])
  console.log('PASS pending/empty, rapid switching, retry, narrow English view and filter at scale', scale)
} finally {
  await app.close()
  profile.remove()
}
