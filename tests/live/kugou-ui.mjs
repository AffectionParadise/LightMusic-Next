import { recommendationTab } from '../e2e/recommendation-tab.mjs'
import { _electron as electron } from 'playwright'
import { mkdtempSync, rmSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname, basename } from 'node:path'
import assert from 'node:assert/strict'
const root = realpathSync(tmpdir())
const profile = mkdtempSync(join(root, 'kg-check-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
let app
let step = 'launch'
try {
  app = await electron.launch({ env, args: [resolve('.'), '--mute-audio'] })
  const w = await app.firstWindow()
  w.setDefaultTimeout(20000)
  const errors = []
  w.on('pageerror', (e) => errors.push(e.name))
  await w.waitForSelector('main')
  const nav = (label) => w.locator('aside .nav').filter({ hasText: label }).first().click()
  const ready = () => w.locator('.catalogue-scroll[aria-busy="false"]').waitFor()
  const panel = w.locator('.kg-extras')
  const rows = w.locator('.resource-song')
  const cards = w.locator('.catalogue-scroll .tile')
  const button = (name) => panel.getByRole('button', { name, exact: true })
  async function lookup(kind, label, value) {
    if (kind === 'artistId') await nav('搜索')
    else {
      await w.locator('.result-back').first().click()
      await w.getByLabel('搜索音源', { exact: true }).waitFor({ state: 'attached' })
    }
    step = kind + ' type'
    const tab = w.locator('button[data-kind="' + kind + '"]:visible')
    if (await tab.count()) await tab.first().click()
    else await w.getByLabel('搜索类型', { exact: true }).selectOption(kind)
    step = kind + ' source'
    await w.getByLabel('搜索音源', { exact: true }).selectOption('KG')
    step = kind + ' submit'
    const field = w.getByLabel(label, { exact: true })
    await field.fill(value)
    await field.press('Enter')
    await rows.first().waitFor()
    await ready()
  }
  step = 'artist'
  await lookup('artistId', '输入歌手 ID', '6539')
  await button('最新歌曲').click()
  await ready()
  await rows.first().waitFor()
  assert.equal(await button('最新歌曲').getAttribute('aria-pressed'), 'true')
  assert.ok(await button('最新歌曲').isEnabled())
  console.log('PASS latest', await rows.count())
  step = 'playlist'
  await lookup(
    'playlistId',
    '输入歌单 ID',
    'https://activity.kugou.com/share/v-a00a45b0/index.html?specialid=0&global_specialid=collection_3_1863870844_4_0'
  )
  await panel.getByText(/位置暂不可用/).waitFor()
  await w.locator('.catalogue-scroll').evaluate((el) => (el.scrollTop = el.scrollHeight))
  await panel.getByText(/6 个位置暂不可用/).waitFor()
  await panel.getByText('查看原歌单序号').click()
  await panel.getByText('8、10、25、26、40、45').waitFor()
  assert.equal(await rows.count(), 41)
  console.log('PASS playlist', await rows.count())
  step = 'chart'
  await w.locator('.result-back').first().click()
  await nav('推荐')
  await w.getByLabel('推荐音源', { exact: true }).selectOption('KG')
  const charts = w.locator('.browse-nav').getByText('榜单', { exact: true })
  if (await charts.count()) await charts.click()
  else {
    await w.locator('.browse-nav .browse-more').click()
    await w.getByRole('menuitemradio', { name: '榜单', exact: true }).click()
  }
  await ready()
  step = 'scores'
  await recommendationTab(w, '曲谱目录')
  await ready()
  await rows.first().waitFor()
  step = 'guitar excerpt'
  const trigger = rows.first().locator('.kg-open-score')
  await trigger.click()
  const dialog = w.getByRole('dialog', { name: '曲谱' })
  const select = dialog.getByLabel('曲谱乐器')
  await select.waitFor()
  assert.equal(await select.inputValue(), '1')
  const filter = dialog.getByLabel('筛选曲谱')
  await filter.fill('no-such-edition')
  await dialog.getByText('没有匹配的曲谱').waitFor()
  await filter.press('Escape')
  assert.equal(await filter.inputValue(), '')
  await dialog.getByLabel('仅可预览').check()
  const excerpt = dialog.locator('.tool-row').first()
  await excerpt.click()
  const paper = dialog.locator('.kg-score-paper')
  async function rendered() {
    await paper.waitFor({ state: 'visible' })
    await paper.locator('.kg-engraving svg').first().waitFor()
    const count = await paper.locator('.kg-engraving svg path').count()
    assert.ok(count > 40)
    assert.match(await dialog.locator('.kg-score-summary').innerText(), /[1-9]\d* 小节/)
    assert.equal(await paper.locator('script, iframe, image, foreignObject').count(), 0)
    return count
  }
  console.log('PASS guitar SVG paths', await rendered())
  const zoom = () => paper.evaluate((el) => parseFloat(el.style.zoom))
  const startZoom = await zoom()
  await dialog.getByRole('button', { name: '放大', exact: true }).click()
  assert.ok(Math.abs((await zoom()) / startZoom - 1.25) < 0.001)
  await dialog.getByRole('button', { name: '重置缩放' }).click()
  assert.equal(await zoom(), startZoom)
  step = 'change score level'
  const levels = dialog.getByLabel('预览级别')
  assert.ok((await levels.locator('option').count()) > 1)
  const initial = await levels.inputValue()
  const original = await paper.elementHandle()
  const otherLevel = await levels
    .locator('option')
    .evaluateAll((options, value) => options.find((el) => el.value !== value).value, initial)
  await levels.selectOption(otherLevel)
  await w.waitForFunction((el) => !el.isConnected, original)
  assert.notEqual(await levels.inputValue(), initial)
  console.log('PASS second level paths', await rendered())
  step = 'back to guitar editions'
  await w.keyboard.press('Escape')
  await excerpt.waitFor()
  assert.ok(await excerpt.evaluate((e) => document.activeElement === e))
  for (const n of ['3', '4']) {
    step = 'instrument ' + n
    await select.selectOption(n)
    await excerpt.click()
    if (n === '4') {
      const bars = paper.locator('.score-bar')
      await bars.first().waitFor()
      assert.equal(await bars.count(), 20)
      assert.ok((await paper.locator('.score-pitch b').count()) > 50)
      assert.ok((await paper.locator('.score-syllable:not(:empty)').count()) > 10)
      assert.ok((await paper.locator('.score-chord:not(:empty)').count()) > 5)
      assert.match(await paper.locator('.score-key').first().innerText(), /1 = [A-G]/)
      const key = paper.locator('.score-key').first()
      const originalKey = await key.innerText()
      const chord = paper.locator('.score-chord:not(:empty)').first()
      const originalChord = await chord.innerText()
      const transpose = dialog.getByLabel('谱面移调')
      await transpose.selectOption('2')
      assert.notEqual(await key.innerText(), originalKey)
      assert.notEqual(await chord.innerText(), originalChord)
      await transpose.selectOption('0')
      assert.equal(await key.innerText(), originalKey)
      assert.equal(await chord.innerText(), originalChord)
      const focusView = dialog.getByRole('button', { name: '专注读谱' })
      await focusView.press('Enter')
      await select.waitFor({ state: 'hidden' })
      assert.equal(await focusView.getAttribute('aria-pressed'), 'true')
      await w.keyboard.press('Escape')
      await select.waitFor({ state: 'visible' })
      assert.ok(await focusView.evaluate(el => el === document.activeElement))
      await w.keyboard.press('Space')
      await select.waitFor({ state: 'hidden' })
      await dialog.getByRole('button', { name: '专注读谱', pressed: true }).click()
      await select.waitFor({ state: 'visible' })
      assert.ok(await focusView.evaluate(el => el === document.activeElement))
      await excerpt.click()
      await dialog.getByRole('button', { name: '原谱排版' }).click()
    }
    console.log('PASS instrument', n, 'paths', await rendered())
    await dialog.getByRole('button', { name: '返回曲谱列表' }).click()
    await excerpt.waitFor()
  }
  await select.selectOption('2')
  await dialog.getByText('没有匹配的曲谱').waitFor()
  await dialog.getByLabel('仅可预览').uncheck()
  await dialog.getByText('查看和弦', { exact: true }).first().click()
  await dialog.getByText('基础版', { exact: true }).first().waitFor()
  await dialog.getByText('进阶版', { exact: true }).first().waitFor()
  assert.ok((await dialog.locator('.kg-score-chords .score-shape svg').count()) > 0)
  assert.ok((await dialog.locator('.score-note').innerText()).includes('未提供时值'))
  step = 'ukulele arrangement'
  await dialog.getByRole('button', { name: '按同曲公开片段查看伴奏' }).click()
  await paper.locator('.score-uke .score-shape svg').first().waitFor()
  assert.equal(await paper.locator('.score-bar').count(), 20)
  const resize = ([width, height]) =>
    app.evaluate(
      ({ BrowserWindow }, size) => {
        const main = BrowserWindow.getAllWindows().find((t) =>
          t.webContents.getURL().includes('index.html')
        )
        const previous = main.getSize()
        main.setSize(...size)
        return previous
      },
      [width, height]
    )
  const previousSize = await resize([840, 670])
  await select.waitFor({ state: 'hidden' })
  await w.waitForFunction(() =>
    ['.score-library', '.score-stage', '.score-tools', '.score-view'].every((sel) => {
      const e = document.querySelector(sel)
      return e && e.scrollWidth <= e.clientWidth + 1
    })
  )
  await w.keyboard.press('Escape')
  await excerpt.waitFor()
  assert.ok(await excerpt.evaluate((e) => document.activeElement === e))
  await resize(previousSize)
  await w.keyboard.press('Escape')
  await dialog.waitFor({ state: 'detached' })
  await w.waitForFunction(() => document.activeElement?.matches('.kg-open-score'))
  console.log('PASS numbered notation, ukulele shapes and timed arrangement')
  step = 'score recommendations'
  await panel.getByLabel('乐器').selectOption('3')
  await ready()
  await trigger.click()
  await select.waitFor()
  assert.equal(await select.inputValue(), '3')
  step = 'English score controls'
  await w.evaluate(() => window.light.send({ type: 'settings', patch: { language: 'en', theme: 'day' } }))
  const english = w.getByRole('dialog', { name: 'Sheet music' })
  await english.getByLabel('With preview').check()
  await english.locator('.tool-row').first().click()
  await english.locator('.kg-score-paper svg').first().waitFor()
  await english.getByLabel('Preview level').waitFor()
  await english.getByRole('button', { name: 'Back to scores' }).click()
  await english.getByLabel('Score instrument').waitFor()
  await w.evaluate(() => window.light.send({ type: 'settings', patch: { language: 'zh' } }))
  await select.waitFor()
  await w.keyboard.press('Escape')
  await dialog.waitFor({ state: 'detached' })
  await button('推荐曲谱').click()
  await ready()
  await rows.first().waitFor()
  await panel.getByLabel('曲谱风格').waitFor()
  console.log('PASS scores', await rows.count())
  step = 'selections'
  await button('精选谱单').click()
  await button('查看示例曲目').first().click()
  await ready()
  assert.equal(await rows.count(), 3)
  await trigger.click()
  await select.waitFor()
  assert.equal(await select.inputValue(), '0')
  await w.keyboard.press('Escape')
  await dialog.waitFor({ state: 'detached' })
  await button('钢琴教材').click()
  await ready()
  await panel.locator('.kg-score-groups article').first().waitFor()
  assert.equal(await rows.count(), 0)
  assert.equal(await w.getByText('没有匹配的内容').count(), 0)
  await button('古典钢琴').click()
  await button('查看示例曲目').first().waitFor()
  const backToCharts = async () => {
    if (await w.locator('.result-back').first().isVisible())
      await w.locator('.result-back').first().click()
    else await recommendationTab(w, '榜单')
    await ready()
    await w.locator('.browse-nav [aria-current]').filter({hasText: /^榜单$/}).waitFor()
    assert.ok(await cards.count())
  }
  console.log('PASS collections, courses and classical piano')
  await backToCharts()
  for (const [name, text] of [
    ['铃声榜', '铃声榜摘要'],
    ['畅销实体榜', '实体商品榜摘要']
  ]) {
    step = name
    await w.locator('.catalogue-scroll').evaluate((el) => (el.scrollTop = el.scrollHeight))
    await cards.filter({ hasText: name }).first().locator('button').first().click()
    await panel.getByText(text).waitFor()
    assert.equal(await panel.locator('li').count(), 3)
    assert.equal(await rows.count(), 0)
    assert.equal(await w.getByText('没有匹配的内容').count(), 0)
    const ring = name === '铃声榜'
    await button(ring ? '热门铃声原曲' : '实体专辑周榜').click()
    await ready()
    if (ring) await rows.first().waitFor()
    else {
      await panel.getByLabel('榜单期号').waitFor()
      assert.equal(await panel.locator('li').count(), 20)
    }
    await backToCharts()
  }
  for (const [name, size] of [
    ['腾讯音乐榜', 200],
    ['AI音乐榜', 100]
  ]) {
    step = name
    await cards.filter({ hasText: name }).first().locator('button').first().click()
    await panel.getByText(size + ' 个榜位').waitFor()
    await ready()
    assert.ok((await rows.count()) >= 30)
    if (size === 200) {
      await button('浪潮榜').click()
      await panel.getByText('30 个榜位').waitFor()
      await ready()
    }
    const issues = panel.getByLabel('榜单期号')
    const issue = await issues.inputValue()
    const previous = await issues
      .locator('option')
      .evaluateAll((options, current) => options.find((t) => t.value !== current).value, issue)
    await issues.selectOption(previous)
    await ready()
    await rows.first().waitFor()
    assert.equal(await issues.inputValue(), previous)
    await backToCharts()
    console.log('PASS chart and issue', name)
  }
  step = 'album sales'
  await cards.filter({ hasText: '数字专辑畅销榜' }).first().locator('button').first().click()
  await button('数字专辑总榜').click()
  await button('数字专辑日榜').waitFor()
  await ready()
  assert.equal(await cards.count(), 20)
  await cards.first().locator('button').first().click()
  await rows.first().waitFor()
  console.log('PASS sales and excerpts')
  await w.locator('.result-back').first().click()
  await ready()
  assert.equal(await button('数字专辑总榜').getAttribute('aria-pressed'), 'true')
  await backToCharts()
  step = 'book categories'
  await recommendationTab(w, '免费听书')
  await ready()
  await cards.first().waitFor()
  console.log('PASS books', await cards.count())
  await panel.getByLabel('免费听书分类').selectOption('907')
  await ready()
  await button('本周新书').click()
  await ready()
  await cards.first().waitFor()
  console.log('PASS weekly shelf', await cards.count())
  step = 'search books'
  const search = panel.getByRole('searchbox')
  await search.fill('三国演义')
  await search.press('Enter')
  await ready()
  await button('免费听书').waitFor()
  await cards.first().waitFor()
  console.log('PASS book results', await cards.count())
  step = 'keyboard and language'
  await w.evaluate(() => window.light.send({ type: 'settings', patch: { language: 'en', theme: 'day' } }))
  await button('Search audiobooks').waitFor()
  await search.focus()
  await search.press('Tab')
  assert.ok(await button('Clear search').evaluate((e) => document.activeElement === e))
  await w.keyboard.press('Tab')
  assert.equal(await button('Search audiobooks').evaluate((e) => document.activeElement === e), true)
  await app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find(
      (w) => !w.isDestroyed() && w.webContents.getURL().includes('index.html')
    )
    if (!win) throw Error('main window')
    win.setSize(840, 670)
  })
  await w.waitForFunction(() => window.innerWidth <= 900)
  await w.waitForFunction(() => {
    const e = document.querySelector('.kg-extras')
    return e && e.scrollWidth <= e.clientWidth + 1
  })
  assert.deepEqual(errors, [])
  console.log('PASS English, keyboard and narrow layout', await w.evaluate(() => innerWidth))
} catch (error) {
  console.log('FAIL', step, error.name, error.code || '')
  process.exitCode = 1
} finally {
  await app?.close()
  if (dirname(realpathSync(profile)) === root && basename(profile).startsWith('kg-check-'))
    rmSync(profile, { recursive: true, force: true, maxRetries: 3 })
}
