// Run after npm run build. Real public catalogues, isolated test profile, no playback.
import { recommendationTab } from '../e2e/recommendation-tab.mjs'
import assert from 'node:assert/strict'
import { mkdtempDisposableSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
const profile = mkdtempDisposableSync(join(tmpdir(), 'lm-onlinememory-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const file = join(profile.path, 'library.json')
writeFileSync(file, JSON.stringify({
  version: 1, data: {}, lists: [
    { id: 'local', kind: 'local', title: '本地音乐', ids: [] },
    { id: 'liked', kind: 'collection', title: '我的收藏', ids: [] }
  ],
  prefs: { followOS: false, language: 'zh', autoCheckUpdates: false, rememberLibraryPage: true,
    rememberSources: true, rememberScroll: true, rememberFilters: true, rememberTabs: true,
    hotSearch: false, suggest: false, showMotto: false, onlineLyrics: false, pageSize: 30 }
}))
let app, w
const errors = []
const launch = async () => {
  app = await electron.launch({ env, args: [resolve('.'), '--mute-audio', '--disable-audio-output'] })
  await app.evaluate(({ ipcMain }) => {
    const log = (globalThis.catalogueReplies = [])
    function observe() {
      const handler = ipcMain._invokeHandlers.get('discover')
      if (!handler) return setImmediate(observe)
      ipcMain.removeHandler('discover')
      ipcMain.handle('discover', async (event, ...args) => {
        const [kind, term, page, source] = args
        const entry = { source, kind, term, page }
        log.push(entry)
        const data = await handler(event, ...args)
        entry.ids = data.items.map((t) => (t.source && t.source !== 'NC' ? t.source + '-' : '') + t.kind + '-' + t.id)
        entry.tracks = data.songs.map((t) => t.id)
        return data
      })
    }
    observe()
  })
  w = await app.firstWindow()
  w.setDefaultTimeout(18000)
  w.on('pageerror', (error) => errors.push(error.name))
  await w.locator('aside .nav').first().waitFor()
}
const close = async () => {
  await app?.close()
  app = undefined
}

const station = () => w.locator('select.station:visible')
const list = () => w.locator('.catalogue-scroll:visible')
const filter = (label) => w.locator('.recommendation-filters:visible').getByRole('button', { name: label, exact: true })
const ready = async () => {
  await w.locator('.catalogue-scroll[aria-busy=false]:visible').waitFor()
  await w.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
}
const peek = () => w.evaluate(() => {
  const read = (selector) => document.querySelector(selector)?.textContent.trim()
  const pane = document.querySelector('.catalogue-scroll')
  return {
    source: document.querySelector('select.station')?.value,
    tab: read('.browse-nav [aria-current]'),
    filter: read('.recommendation-filters [aria-pressed=true]'),
    y: pane?.scrollTop,
    rows: [...(pane?.querySelectorAll('[data-result-id]') || [])].map((n) => n.dataset.resultId)
  }
})
const check = async (site, tag) => {
  await ready()
  const state = await peek()
  // Returning to a cached tab need not issue a new request. Match its
  // content against the most recent completed reply for this exact filter.
  const replies = await app.evaluate((_, [source, term]) => globalThis.catalogueReplies.filter(
    (e) => e.source === source && e.kind === 'singers' && e.term === term && e.ids
  ), [site, tag])
  const start = replies.findLastIndex((e) => e.page === 1)
  const reply = replies[start]
  assert.deepEqual([state.source, state.tab, state.filter], [site, '热门歌手', tag])
  assert.deepEqual([reply?.source, reply?.kind, reply?.term], [site, 'singers', tag])
  assert.ok(reply.ids?.length && state.rows.length, 'artist results required')
  const expected = [...reply.ids]
  for (const next of replies.slice(start + 1)) {
    const earlier = new Set(expected)
    expected.push(...next.ids.filter((id) => !earlier.has(id)))
  }
  assert.deepEqual(state.rows, expected.slice(0, state.rows.length))
  return state
}
const restart = async () => {
  await close()
  const saved = JSON.parse(readFileSync(file, 'utf8'))
  await launch()
  return [saved.navigation?.page, saved.navigation?.section, saved.sourceMemory?.discover]
}
const sites = ['NC', 'QQ', 'KG', 'KW']
const failures = []
try {
  await launch()
  await w.locator('aside .nav').filter({ hasText: '推荐' }).first().click()
  for (const site of sites) {
    try {
      const other = sites[(sites.indexOf(site) + 1) % sites.length]
      for (const id of [other, site, other, site]) await station().selectOption(id)
      await recommendationTab(w, '热门歌手')
      await ready()
      await filter('组合').click()
      const saved = await restart()
      assert.deepEqual(saved, ['discover', 'singers', site])
      const initial = await check(site, '组合')
      console.log('PASS', site, 'restart with filter, verified IDs:', initial.rows.length)
      const y = await list().evaluate((el) => {
        el.scrollTop = Math.min(430, (el.scrollHeight - el.clientHeight) / 2)
        return el.scrollTop
      })
      assert.ok(y > 0, 'scrollable catalogue')
      const target = await list().evaluate((el) => {
        const rect = el.getBoundingClientRect()
        return [...el.querySelectorAll('.tile')].find((t) => {
          const r = t.getBoundingClientRect()
          return r.top > rect.top && r.bottom < rect.bottom
        })?.dataset.resultId
      })
      assert.ok(target, 'one fully visible artist')
      await list().locator('[data-result-id="' + target + '"] button').first().click()
      await w.locator('.result-back:visible').first().waitFor()
      await ready()
      const detail = await app.evaluate(() => globalThis.catalogueReplies.at(-1))
      assert.equal(detail.kind, 'artistId')
      assert.equal(detail.source, site)
      assert.equal(target, (site === 'NC' ? '' : site + '-') + 'artist-' + detail.term)
      assert.ok(detail.tracks?.length || detail.ids?.length, 'artist detail required')
      const visible = await peek()
      assert.ok(visible.rows.length && [...detail.tracks, ...detail.ids].includes(visible.rows[0]))
      if (sites.indexOf(site) % 2) await w.keyboard.press('Alt+ArrowLeft')
      else await w.locator('.result-back:visible').first().click()
      await station().waitFor()
      await ready()
      const returned = await peek()
      assert.ok(Math.abs(returned.y - y) <= 1, 'Back scroll ' + returned.y + ' expected ' + y)
      assert.deepEqual({ ...returned, y: 0 }, { ...initial, y: 0 })
      console.log('PASS', site, 'artist, Back, offset', y)
      const last = await list().evaluate((el) => (el.scrollTop += 75, el.scrollTop))
      await restart()
      const restored = await check(site, '组合')
      assert.ok(Math.abs(restored.y - last) <= 1, 'restart scroll ' + restored.y + ' expected ' + last)
      console.log('PASS', site, 'restart scroll', last)
      const quick = site === 'KW' ? '华语' : '男'
      await w.locator('.recommendation-filters').evaluate(async (bar, other) => {
        for (const name of [other, '默认分类', other, '组合']) {
          const button = [...bar.querySelectorAll('.choice-item')].find((n) => n.dataset.tip === name)
          if (!button || button.disabled) throw Error('unavailable filter ' + name)
          button.click()
          await Promise.resolve()
          if (bar.querySelector('[aria-pressed=true]')?.dataset.tip !== name) throw Error('stale selection ' + name)
        }
      }, quick)
      await recommendationTab(w, '榜单')
      await recommendationTab(w, '热门歌手')
      await check(site, '组合')
      console.log('PASS', site, 'rapid filter reversal and category round trip')
      if (site === 'QQ' || site === 'KG') {
        const endOfFirst = await list().evaluate((el) => (el.scrollTop = el.scrollHeight, el.scrollTop))
        await list().locator('.tile').nth(32).waitFor()
        const deeper = await list().evaluate((el, y) => (el.scrollTop = y + 310, el.scrollTop), endOfFirst)
        assert.ok(deeper > endOfFirst + 100)
        await restart()
        const deep = await check(site, '组合')
        assert.ok(Math.abs(deep.y - deeper) <= 1, 'deep restart scroll ' + deep.y + ' expected ' + deeper)
        console.log('PASS', site, 'beyond first batch', deep.rows.length, 'offset', deeper)
      }
    } catch (error) {
      const state = await peek()
      const response = await app.evaluate(() => globalThis.catalogueReplies.at(-1))
      console.log('FAIL', site, state.source, state.tab, state.filter, state.rows.length, state.y,
        response?.kind, response?.term, response?.ids?.length, error.message.slice(0, 155))
      failures.push(site)
      if (!state.source) {
        await w.locator('aside .nav').filter({ hasText: '推荐' }).first().click()
      }
    }
  }
  // Each source was left on its own filtered Artists tab. Do not wait
  // for any of the following provider changes to finish loading.
  for (const id of ['NC', 'KG', 'KW', 'QQ']) await station().selectOption(id)
  assert.deepEqual(await restart(), ['discover', 'singers', 'QQ'])
  await check('QQ', '组合')
  console.log('PASS immediate exit after four source changes')
  await recommendationTab(w, '榜单')
  assert.deepEqual(await restart(), ['discover', 'rank', 'QQ'])
  await ready()
  const charts = await peek()
  assert.deepEqual([charts.source, charts.tab], ['QQ', '榜单'])
  const rank = await app.evaluate(() => globalThis.catalogueReplies.findLast((e) => e.kind === 'rank'))
  assert.equal(rank?.source, 'QQ')
  assert.ok(charts.rows.length && rank.ids.length)
  assert.deepEqual(charts.rows, rank.ids.slice(0, charts.rows.length))
  console.log('PASS immediate exit after category change, verified charts:', charts.rows.length)
  const different = [['NC', '女'], ['KG', '男'], ['KW', '华语'], ['QQ', '组合']]
  for (const [site, tag] of different) {
    await station().selectOption(site)
    await recommendationTab(w, '热门歌手')
    await filter(tag).click()
  }
  await restart()
  for (const [site, tag] of [...different].reverse()) {
    if (await station().inputValue() !== site) await station().selectOption(site)
    const restored = await check(site, tag)
    console.log('PASS independent source filter', site, tag, restored.rows.length)
  }
  await station().selectOption('KG')
  await recommendationTab(w, '曲谱目录')
  await ready()
  await w.getByLabel('乐器', { exact: true }).selectOption('3')
  await ready()
  await w.getByRole('button', { name: '推荐曲谱', exact: true }).click()
  assert.deepEqual(await restart(), ['discover', 'kgSheetsId', 'KG'])
  await ready()
  assert.equal(await station().inputValue(), 'KG')
  assert.equal(await w.getByLabel('乐器', { exact: true }).inputValue(), '3')
  assert.equal(await w.getByRole('group', { name: '曲谱排序' }).locator('[aria-pressed=true]').innerText(), '推荐曲谱')
  const scores = await app.evaluate(() => globalThis.catalogueReplies.findLast((e) => e.kind === 'kgSheetsId'))
  assert.equal(scores.term, 'rec_3_0')
  const sheetRows = (await peek()).rows
  assert.ok(sheetRows.length && scores.tracks.length)
  assert.deepEqual(sheetRows, scores.tracks.slice(0, sheetRows.length))
  console.log('PASS nested KG instrument and sort after immediate restart', sheetRows.length)
  assert.deepEqual(errors, [])
  assert.deepEqual(failures, [])
} finally {
  await close()
  profile.remove()
}
