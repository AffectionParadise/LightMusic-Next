import { recommendationTab } from '../e2e/recommendation-tab.mjs'
// Run after npm run build. Public catalogue only, with an isolated profile.
// Hold an actual reply after the source returns to force out-of-order delivery.
import assert from 'node:assert/strict'
import { mkdtempDisposableSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'

const profile = mkdtempDisposableSync(join(tmpdir(), 'lm-live-segments-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({
  env,
  args: [resolve('.'), '--mute-audio', '--force-device-scale-factor=' + (env.LIGHTMUSIC_TEST_SCALE || '1')]
})
try {
  const w = await app.firstWindow()
  w.setDefaultTimeout(15000)
  const errors = []
  w.on('pageerror', (e) => errors.push(e.name))
  await w.waitForSelector('main')
  await app.evaluate(({ ipcMain }) => {
    const original = ipcMain._invokeHandlers.get('discover')
    const log = (globalThis.responses = [])
    ipcMain.removeHandler('discover')
    ipcMain.handle('discover', async (e, ...args) => {
      const [kind, term, page, source] = args
      const record = { source, kind, term, page }
      log.push(record)
      const result = await original(e, ...args)
      record.ids = [
        ...result.items.map((t) => [t.source, t.kind, t.id].join('-')),
        ...result.songs.map((t) => t.id)
      ]
      if (globalThis.delay === term && page === 1) {
        globalThis.delay = undefined
        await new Promise((resolve) => {
          globalThis.release = resolve
        })
      }
      return result
    })
  })
  const ready = () => w.locator('.catalogue-scroll[aria-busy=false]:visible').waitFor()
  const root = w.locator('select.station:visible')
  const nav = (label) => w.locator('aside .nav').filter({ hasText: label }).click()
  const button = (name) => w.getByRole('button', { name, exact: true })
  const group = (name) => w.getByRole('group', { name, exact: true })
  const back = () => w.locator('.result-back:visible').first().click()
  const content = async (source, kind, term) => {
    await ready()
    const r = await app.evaluate(() => globalThis.responses.findLast((e) => e.page === 1))
    assert.deepEqual([r.source, r.kind, r.term], [source, kind, term])
    assert.ok(r.ids?.length, kind + ' must have public results')
    const ids = await w
      .locator('.catalogue-scroll:visible [data-result-id]')
      .evaluateAll((nodes) => nodes.slice(0, 5).map((x) => x.dataset.resultId))
    assert.deepEqual(ids, r.ids.slice(0, 5), kind + ' rows must match the returned page')
    console.log('PASS', source, kind, term, r.ids.length)
  }
  const hold = async (name, term) => {
    await app.evaluate((_, t) => {
      globalThis.delay = t
    }, term)
    await button(name).click()
    await w.locator('.catalogue-scroll[aria-busy=true]:visible').waitFor()
    await waitForReply(name)
  }
  async function waitForReply(name) {
    for (let i = 0; i < 150; i++) {
      if (await app.evaluate(() => !!globalThis.release)) return
      await new Promise((r) => setTimeout(r, 80))
    }
    throw Error('No source reply for ' + name)
  }
  const release = async () => {
    await app.evaluate(() => {
      globalThis.release()
      globalThis.release = undefined
    })
    await w.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    )
  }
  const check = async (label, name) => {
    const active = await group(label).evaluate(async (el) => {
      await Promise.allSettled(el.getAnimations({ subtree: true }).map((a) => a.finished))
      const btn = el.querySelector('[aria-pressed=true]')
      const css = getComputedStyle(el, '::before')
      const dx = parseFloat(css.translate) * (css.translate.includes('%') ? parseFloat(css.width) / 100 : 1)
      if (
        !btn ||
        !Number.isFinite(dx) ||
        Math.abs(parseFloat(css.left) + dx - btn.offsetLeft) > 1 ||
        Math.abs(parseFloat(css.width) - btn.offsetWidth) > 1
      )
        return null
      return btn.textContent
    })
    assert.equal(active, name, label)
  }
  const rapid = async (label, names) => {
    const track = await group(label).elementHandle()
    const stayed = await track.evaluate(async (el, keys) => {
      await Promise.allSettled(el.getAnimations({ subtree: true }).map((a) => a.finished))
      const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
      const samples = []
      let target = el.querySelector('[aria-pressed=true]')
      const record = () => {
        const style = getComputedStyle(el, '::before')
        const width = parseFloat(style.width)
        const box = el.getBoundingClientRect()
        const dx = parseFloat(style.translate) * (style.translate.includes('%') ? width / 100 : 1)
        const x = parseFloat(style.left) + dx
        samples.push([
          box.x,
          box.y,
          width,
          x,
          Array.from(el.children).indexOf(target) * width + parseFloat(style.left)
        ])
        if (el.isConnected) el.record = requestAnimationFrame(record)
      }
      el.samples = samples
      record()
      for (const name of keys) {
        const btn = Array.from(el.querySelectorAll('button')).find((b) => b.textContent === name)
        if (!btn || !el.isConnected) return false
        target = btn
        btn.click()
        await frame()
        await frame()
        await frame()
        if (!el.isConnected || btn.getAttribute('aria-pressed') !== 'true') return false
      }
      return true
    }, names)
    assert.ok(stayed, label + ' must remain mounted and follow each click')
    await ready()
    await check(label, names.at(-1))
    const samples = await track.evaluate((el) => {
      cancelAnimationFrame(el.record)
      if (!el.isConnected) throw Error('Segment track remounted')
      const frames = el.samples
      delete el.samples
      delete el.record
      return frames
    })
    const drift = [0, 1, 2].map((i) => Math.max(...samples.map((p) => Math.abs(p[i] - samples[0][i]))))
    let reverse = 0
    for (let i = 1; i < samples.length; i++) {
      const [, , , x, to] = samples[i]
      const from = samples[i - 1][3]
      reverse = Math.max(reverse, Math.min(from, to) - x, x - Math.max(from, to))
    }
    console.log(label, 'frames', samples.length, 'layout drift', drift, 'backtrack', reverse)
    assert.ok(Math.max(...drift, reverse) <= 1, label + ' moved during loading')
  }
  const feature = async (name) => {
    await recommendationTab(w, name)
    await ready()
  }
  await nav('推荐')
  await root.selectOption('KG')
  await ready()
  await app.evaluate(() => {
    globalThis.delay = '906'
  })
  await recommendationTab(w, '免费听书')
  await w.locator('.catalogue-scroll[aria-busy=true]:visible').waitFor()
  const chart = button('听书榜单')
  const size = () => group('听书栏目').evaluate((el) => getComputedStyle(el, '::before').width)
  const initial = await size()
  assert.ok(await chart.isDisabled())
  await waitForReply('免费听书')
  await release()
  await content('KG', 'kgBooksId', '906')
  assert.ok(await chart.isEnabled())
  assert.equal(await size(), initial)
  await hold('本周新书', 'week')
  await check('听书栏目', '本周新书')
  await rapid('听书栏目', ['每日书单', '分类听书', '本周新书', '每日书单'])
  await release()
  await check('听书栏目', '每日书单')
  await content('KG', 'kgBooksId', 'daily')
  await button('听书榜单').click()
  await ready()
  const ranks = group('听书榜单')
  const labels = await ranks.getByRole('button').allTextContents()
  assert.ok(labels.length >= 2)
  const rank = await ranks.getByRole('button').nth(1).getAttribute('data-value')
  await rapid('听书榜单', [labels[1], labels[0], labels[1]])
  await content('KG', 'kgBooksId', rank)
  await w.locator('.tile:visible').first().locator('button').first().click()
  await ready()
  await back()
  await check('听书榜单', labels[1])
  await button('分类听书').click()
  await ready()
  await w.getByLabel('免费听书分类').selectOption('907')
  await content('KG', 'kgBooksId', '907')
  assert.ok(await root.isVisible())
  assert.equal(await w.locator('.result-back:visible').count(), 0)
  console.log('PASS book hierarchy')
  await feature('曲谱目录')
  await content('KG', 'kgSheetsId', 'rank_1_0')
  await w.getByLabel('乐器', { exact: true }).selectOption('3')
  await ready()
  await rapid('曲谱排序', ['推荐曲谱', '曲谱榜', '推荐曲谱'])
  await content('KG', 'kgSheetsId', 'rec_3_0')
  await rapid('曲谱分类', ['精选谱单', '钢琴教材', '古典钢琴', '钢琴教材', '精选谱单'])
  await button('查看示例曲目').first().click()
  await ready()
  await back()
  await button('查看示例曲目').first().waitFor()
  await hold('按乐器找谱', 'rec_3_0')
  await check('曲谱排序', '推荐曲谱')
  assert.equal(await w.getByLabel('乐器', { exact: true }).inputValue(), '3')
  await recommendationTab(w, '榜单')
  await release()
  assert.equal(await w.locator('.browse-nav [aria-current]').innerText(), '榜单')
  assert.ok(await root.isVisible(), 'delayed result must not reopen the sheet catalogue')
  console.log('PASS sheet hierarchy')
  for (const [source, id] of [
    ['QQ', '0025NhlN2yWrP4'],
    ['KG', '6539']
  ]) {
    await nav('搜索')
    const tab = w.locator('button[data-kind="artistId"]:visible')
    if (await tab.count()) await tab.first().click()
    else await w.getByLabel('搜索类型', { exact: true }).selectOption('artistId')
    await w.getByLabel('搜索音源', { exact: true }).selectOption(source)
    const field = w.getByLabel('输入歌手 ID', { exact: true })
    await field.fill(id)
    await field.press('Enter')
    const views = w.locator('.profile-tabs:visible')
    await views.waitFor()
    await ready()
    await views.getByText('专辑', { exact: true }).click()
    await ready()
    const qq = source === 'QQ'
    const label = qq ? '专辑类型' : '专辑排序'
    const first = qq ? '录音室专辑' : '最新专辑'
    const second = qq ? '现场专辑' : '热门专辑'
    await hold(first, id + (qq ? '_0' : '_1'))
    await check(label, first)
    await rapid(label, [second, '全部专辑', first, second])
    await release()
    await check(label, second)
    await content(source, qq ? 'qqAlbumsId' : 'kgAlbumsId', id + (qq ? '_1' : '_3'))
    await views.getByText('MV', { exact: true }).click()
    await ready()
    const videos = group('视频分类').getByRole('button')
    const name = await videos.nth(1).textContent()
    const tag = await videos.nth(1).getAttribute('data-value')
    await rapid('视频分类', [name, '全部视频', name])
    await content(source, qq ? 'qqVideosId' : 'kgVideosId', id + '_' + tag)
    await back()
    await field.waitFor()
    console.log('PASS', source, 'one Back to search')
  }
  assert.deepEqual(errors, [])
} finally {
  await app.close()
  profile.remove()
}
