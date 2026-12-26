import { recommendationTab } from './recommendation-tab.mjs'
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
  await w.evaluate(() => window.light.send({ type: 'settings', patch: { pageSize: 30 } }))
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
      if (kind === 'xmLatest') {
        const songs = ['重回八零前夫他不香了 -45', '特别节目 · ' + 'Long episode name '.repeat(10)].map(
          (title, i) => ({
            source,
            id: 'XM' + i,
            resourceId: String(21 + i),
            title,
            artist: '主播',
            duration: 122
          })
        )
        return {
          items: [],
          songs,
          more: false,
          xm: {
            groups: [
              {
                label: '更新',
                en: 'Updates',
                selected: '',
                options: [
                  { term: '', label: '最新声音', en: 'New episodes' },
                  { term: 'albums', label: '最新专辑', en: 'New albums' }
                ]
              },
              {
                label: '分类',
                en: 'Category',
                selected: term,
                options: [
                  { term: '', label: '全部', en: 'All' },
                  ...Array.from({ length: 10 }, (_, i) => ({ term: String(i), label: '有声书 ' + i }))
                ]
              }
            ]
          }
        }
      }
      const radar = kind === 'qqRadar' && globalThis.shortBatch
      if (radar && page === 2 && !globalThis.resumeRadar) {
        await new Promise((resolve) => {
          globalThis.resumeRadar = resolve
        })
      }
      const items = Array.from({ length: radar ? 28 : 24 }, (_, i) => ({
        source,
        kind: 'rank',
        id: String(i + 1 + (page - 1) * 28),
        name: source + ' · ' + kind + ' ' + (i + 1),
        by: ''
      }))
      return { items, songs: [], notes: [], more: !!radar && page === 1 }
    })
  })
  const requests = () => app.evaluate(() => globalThis.requests)
  await resize(1100)
  await w.locator('aside .nav').filter({ hasText: '推荐' }).click()
  const page = w.locator('.discover-page:visible')
  const station = page.locator('select.station')
  const nav = page.locator('.browse-nav')
  const active = nav.locator('[aria-current=page]')
  const back = page.locator('.result-back')
  const scroll = page.locator('.catalogue-scroll')
  const ready = () => page.locator('.catalogue-scroll[aria-busy=false]').waitFor()
  const fits = (el) => el.scrollWidth <= el.clientWidth + 1
  const sources = await station.locator('option').evaluateAll((els) => els.map((el) => el.value))
  const labels = Object.values(entries)
    .flat()
    .map(([name]) => name)
  for (const source of sources) {
    if (source === 'manage-account') {
      const current = await station.inputValue()
      await station.selectOption(source)
      const settings = w.locator('.settings .dialog')
      await settings.waitFor()
      await w.keyboard.press('Escape')
      await settings.waitFor({ state: 'hidden' })
      assert.equal(await station.inputValue(), current)
      continue
    }
    await station.selectOption(source)
    await ready()
    assert.equal(await page.locator('.source-features').count(), 0)
    const all = await nav.locator('.choice-item').allTextContents()
    if (await nav.locator('.browse-more').isVisible()) {
      await nav.locator('.browse-more').click()
      const menu = w.getByRole('menuitemradio')
      await menu.first().waitFor()
      all.push(...(await menu.allTextContents()))
      await w.keyboard.press('Escape')
      await menu.first().waitFor({ state: 'detached' })
    }
    assert.deepEqual(
      all.filter((name) => labels.includes(name)).sort(),
      (entries[source] || []).map(([name]) => name).sort(),
      source
    )
    assert.ok(await page.locator('.explore-heading').evaluate(fits), source)
  }
  console.log('PASS source visibility and no duplicate destinations for', sources.length, 'source choices')
  const icons = new Set()
  for (const [source, actions] of Object.entries(entries)) {
    await station.selectOption(source)
    await ready()
    if (source === 'XM') {
      assert.equal(await active.innerText(), '精选与频道')
      assert.deepEqual((await requests()).at(-1), ['XM', 'xmHome', '', 1])
      await recommendationTab(w, '热门电台')
      await ready()
    }
    const original = await active.innerText()
    const y = await scroll.evaluate((el) => {
      el.scrollTop = 155
      return el.scrollTop
    })
    assert.ok(y > 0)
    for (const [label, kind, term] of actions) {
      const before = (await requests()).length
      await recommendationTab(w, label)
      await ready()
      assert.equal(await back.count(), 0)
      assert.ok(await station.isVisible())
      assert.equal(await active.innerText(), label)
      assert.equal(await nav.locator('.choice-icon').count(), 1)
      assert.ok(await nav.evaluate(fits), label)
      const icon = await active.locator('.choice-icon').getAttribute('data-icon')
      assert.ok(icon)
      icons.add(icon)
      // The provider landing page was loaded before switching to radio.
      assert.deepEqual((await requests()).slice(before), kind === 'xmHome' ? [] : [[source, kind, term, 1]])
    }
    await shot(source)
    const before = (await requests()).length
    await recommendationTab(w, original)
    await ready()
    assert.equal(await scroll.evaluate((el) => el.scrollTop), y)
    assert.equal((await requests()).length, before)
  }
  assert.equal(icons.size, labels.length)
  console.log('PASS fourteen primary destinations, distinct icons, initial terms and cached scroll')
  await app.evaluate(() => { globalThis.empty = 'hotSongs' })
  await station.selectOption('HF')
  const message = page.getByText('没有可用内容', { exact: true })
  await message.waitFor()
  const filters = page.locator('.recommendation-filter-slot')
  await filters.waitFor()
  for (const width of [460, 246]) {
    await page.evaluate((el, width) => {
      Object.assign(el.style, { flex: 'none', boxSizing: 'content-box', width: width + 'px' })
    }, width)
    assert.ok(await message.evaluate(fits), 'empty feed message at ' + width)
    assert.ok(await filters.evaluate(fits), 'empty feed filters at ' + width)
    assert.ok(await message.evaluate(el => {
      const filters = el.parentElement.querySelector('.recommendation-filter-slot')
      return filters.getBoundingClientRect().bottom <= el.getBoundingClientRect().top
    }), 'filters and empty feed message overlap')
  }
  await page.getByRole('button', { name: '重试', exact: true }).click()
  await message.waitFor({ state: 'hidden' })
  await ready()
  assert.deepEqual((await requests()).at(-1), ['HF', 'hotSongs', '', 1])
  await page.evaluate(el => {
    for (const prop of ['flex', 'box-sizing', 'width']) el.style.removeProperty(prop)
  })
  console.log('PASS empty song feed keeps filters and status readable')
  await app.evaluate(() => {
    globalThis.hold = 'rank'
  })
  await station.selectOption('QI')
  await page.locator('.catalogue-scroll[aria-busy=true]').waitFor()
  await recommendationTab(w, '随机电台')
  await app.evaluate(() => globalThis.release())
  await ready()
  assert.equal(await active.innerText(), '随机电台')
  await recommendationTab(w, '榜单')
  await scroll.locator('.chart-feature').first().waitFor()
  await app.evaluate(() => {
    globalThis.empty = 'rank'
  })
  await station.selectOption('KG')
  await page.getByText('没有可用内容', { exact: true }).waitFor()
  await recommendationTab(w, '推荐榜单')
  await ready()
  await recommendationTab(w, '榜单')
  await scroll.locator('.chart-feature').first().waitFor()
  await app.evaluate(() => {
    globalThis.fail = 'qqRadar'
    globalThis.shortBatch = true
  })
  await station.selectOption('QQ')
  await ready()
  await recommendationTab(w, '音乐雷达')
  await page.getByRole('button', { name: '重试', exact: true }).click()
  await scroll.locator('.tile').first().waitFor()
  await scroll.locator('.lazy-tail[data-state=busy]').waitFor()
  assert.deepEqual((await requests()).slice(-2), [
    ['QQ', 'qqRadar', '', 1],
    ['QQ', 'qqRadar', '', 2]
  ])
  await recommendationTab(w, '热门歌曲')
  await ready()
  await app.evaluate(() => globalThis.resumeRadar())
  const prior = (await requests()).length
  await recommendationTab(w, '音乐雷达')
  await ready()
  await w.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
  assert.deepEqual((await requests()).slice(prior), [], 'return must not restart an interrupted prefill')
  assert.equal(await scroll.locator('.tile').count(), 28)
  await scroll.evaluate((el) => (el.scrollTop = el.scrollHeight))
  await scroll.locator('.tile').nth(29).waitFor()
  assert.deepEqual((await requests()).slice(prior), [['QQ', 'qqRadar', '', 2]])
  console.log('PASS partial radar batch resumes its cursor on scroll, without a request on return')
  await scroll.evaluate((el) => (el.scrollTop = el.scrollHeight))
  await scroll.locator('.tile').nth(55).waitFor()
  const unchanged = (await requests()).length
  const depth = await scroll.evaluate((el) => el.scrollTop)
  await active.click()
  await ready()
  assert.equal((await requests()).length, unchanged)
  assert.equal(await scroll.evaluate((el) => el.scrollTop), depth)
  assert.equal(await scroll.locator('.tile').count(), 56)
  console.log('PASS reselect keeps the batch, position and request count')
  await recommendationTab(w, '热门歌曲')
  await ready()
  await resize(720)
  await w.evaluate(() =>
    window.light.send({ type: 'settings', patch: { language: 'en', theme: 'day', reduce: true } })
  )
  await page.getByRole('button', { name: 'Filter page' }).click()
  await page.getByLabel('Filter current page').fill('QQ')
  await recommendationTab(w, 'Recommended playlists')
  await ready()
  await shot('narrow')
  for (const node of [page.locator('.explore-heading'), nav, active.locator('span')])
    assert.ok(await node.evaluate(fits))
  await w.evaluate(() =>
    window.light.send({ type: 'settings', patch: { language: 'zh', theme: 'default' } })
  )
  await active.filter({ hasText: /^更多推荐歌单$/ }).waitFor()
  await recommendationTab(w, '热门歌曲')
  assert.equal(await page.getByLabel('筛选当前页').inputValue(), 'QQ')
  console.log('PASS pending, empty, retry, narrow English overflow, language and filter at scale', scale)
  await station.selectOption('XM')
  await ready()
  await recommendationTab(w, '最近更新')
  await ready()
  const panel = page.locator('.xm-panel')
  const verify = async (name) => {
    await panel.locator('.episode-actions').waitFor()
    await w.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
    const result = await panel.evaluate((panel) => {
      const controls = [...panel.querySelectorAll('select,.episode-actions button,.segment-nav')]
      const [a, b] = [...panel.querySelectorAll('.episode-actions button')].map((el) =>
        el.getBoundingClientRect()
      )
      const boxes = controls.map((el) => el.getBoundingClientRect())
      return {
        row: Math.abs(a.top - b.top) < 1 && Math.abs(a.bottom - b.bottom) < 1,
        fits:
          panel.scrollWidth <= panel.clientWidth + 1 &&
          boxes.every(
            (r) =>
              r.left >= panel.getBoundingClientRect().left - 1 &&
              r.right <= panel.getBoundingClientRect().right + 1
          ),
        separate: boxes.every((r, i) =>
          boxes
            .slice(i + 1)
            .every(
              (b) =>
                r.right + 5 <= b.left ||
                b.right + 5 <= r.left ||
                r.bottom + 5 <= b.top ||
                b.bottom + 5 <= r.top
            )
        )
      }
    })
    await shot(name)
    assert.deepEqual(result, { row: true, fits: true, separate: true }, name)
  }
  await verify('episode-narrow')
  await resize(1140)
  await verify('episode')
  await panel.getByLabel('分类', { exact: true }).selectOption('4')
  await ready()
  await panel.getByLabel('选择单期').selectOption('22')
  await panel.getByRole('button', { name: '相邻节目' }).click()
  await ready()
  assert.deepEqual((await requests()).at(-1), ['XM', 'xmContext', '22', 1])
  await back.click()
  await ready()
  assert.equal(await panel.getByLabel('分类', { exact: true }).inputValue(), '4')
  assert.equal(await panel.getByLabel('选择单期').inputValue(), '22')
  await recommendationTab(w, '主播榜')
  await ready()
  await recommendationTab(w, '最近更新')
  await ready()
  assert.equal(await panel.getByLabel('选择单期').inputValue(), '22')
  await panel.getByRole('button', { name: '单期相关推荐' }).click()
  await ready()
  assert.deepEqual((await requests()).at(-1), ['XM', 'xmRelated', '2_22', 1])
  await back.click()
  await resize(720)
  await w.evaluate(() => window.light.send({ type: 'settings', patch: { language: 'en', theme: 'day' } }))
  await panel.getByLabel('Select episode').waitFor()
  await verify('episode-english')
  const episode = panel.getByLabel('Select episode')
  await episode.hover()
  const longTitle = await episode.locator('option:checked').innerText()
  assert.ok(longTitle.length > 100)
  await w.locator('.control-hint:popover-open').filter({ hasText: longTitle }).waitFor()
  await w.keyboard.press('Escape')
  console.log('PASS episode and category groups, actions, detail return and narrow English')
  await w.evaluate(() =>
    window.light.send({ type: 'settings', patch: { rememberLibraryPage: true, language: 'zh' } })
  )
  await page.getByLabel('推荐音源', { exact: true }).selectOption('KG')
  await ready()
  await recommendationTab(w, '曲谱目录')
  await ready()
  await w.reload()
  await page.locator('.browse-nav [aria-current]').filter({ hasText: '曲谱目录' }).waitFor()
  await ready()
  assert.equal(await station.inputValue(), 'KG')
  assert.deepEqual((await requests()).at(-1), ['KG', 'kgSheetsId', 'rank_1_0', 1])
  console.log('PASS remembered category restores the correct provider and initial term')
  assert.deepEqual(errors, [])
} finally {
  await app.close()
  profile.remove()
}
