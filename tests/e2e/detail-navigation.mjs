// 使用构建出的 Electron 渲染进程和真实控件，仅替换目录 IPC 应答。
import assert from 'node:assert/strict'
import { mkdtempDisposableSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import { profileTabs } from '../../src/shared/profiles.ts'
import { recommendationTab } from './recommendation-tab.mjs'

const entries = []
for (const dir of readdirSync('src/services/sources', { withFileTypes: true })) {
  if (!dir.isDirectory()) continue
  const source = dir.name.toUpperCase()
  for (const kind of ['user', 'artist', 'playlist', 'radio']) {
    const id = source === 'ME' && kind === 'artist' ? 'org_124' : '123'
    const tabs = profileTabs(source, kind + 'Id', id)
    if (tabs.length) entries.push({ source, kind, id, name: source + ' ' + kind, by: '', tabs })
  }
}
entries.push({ source: 'KG', kind: 'rank', id: '33911', name: 'KG chart', by: '' })
entries.push({ source: 'KG', kind: 'rank', id: '888', name: 'KG periods', by: '' })
entries.push({ source: 'NC', kind: 'album', id: '321', name: 'NC album', by: '' })
const profile = mkdtempDisposableSync(join(tmpdir(), 'lm-detail-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const scale = process.env.LIGHTMUSIC_TEST_SCALE || '1'
let app,
  step = 'launch'
try {
  app = await electron.launch({
    env,
    args: [resolve('.'), '--mute-audio', '--force-device-scale-factor=' + scale]
  })
  const w = await app.firstWindow()
  w.setDefaultTimeout(7000)
  const errors = []
  w.on('pageerror', (e) => errors.push(e.message))
  await w.waitForSelector('main')
  await app.evaluate(({ ipcMain }, entries) => {
    globalThis.hits = 0
    for (const type of ['artist', 'playlist', 'user', 'radio', 'rank']) {
      ipcMain.removeHandler(type + '-info')
      ipcMain.handle(type + '-info', (_, source, id) => {
        globalThis.hits++
        if (globalThis.compactHeader && source === 'NC' && type === 'playlist') return {
          item: { source, id, kind: type, name: '长标题 · ' + 'MountainAndSea'.repeat(5), by: 'Studio'.repeat(9) },
          ownerId: '123',
          tracks: 1234,
          plays: 123456789012345,
          saves: 1234567,
          comments: 9895,
          likes: 456789,
          tags: ['现场', 'NoBreak'.repeat(7)],
          description: '第一段简介 · Music of the summer\n第二段简介 · Live recording\n'.repeat(5),
          partial: true
        }
        return {
          item: { source, id, kind: type, name: source + ' ' + type, by: '' },
          tags: [],
          description: '第一段简介\n第二段简介\n第三段简介\n第四段简介'
        }
      })
    }
    ipcMain.removeHandler('recommendation-tags')
    ipcMain.handle('recommendation-tags', () => ({ tags: [], failed: [] }))
    ipcMain.removeHandler('discover')
    ipcMain.handle('discover', async (_, kind, term) => {
      const result = { items: [], songs: [], more: false }
      if (kind === 'rank') return { ...result, items: entries }
      if (globalThis.hold === kind) {
        globalThis.hold = ''
        await new Promise((r) => {
          globalThis.release = r
        })
      }
      if (globalThis.rejectView === kind) {
        globalThis.rejectView = ''
        throw Error('catalog-timeout')
      }
      if (kind === 'userFansId') {
        if (globalThis.longFans) {
          result.items = Array.from({ length: 240 }, (_, i) => ({
            source: 'ME', kind: 'user', id: String(50000 + i),
            name: '听众 · ' + 'MountainAndSea'.repeat(i % 5) + i, by: '',
            userStats: { fans: 100 + i, works: i }
          }))
        }
        return result
      }
      if (kind === 'artistId' && globalThis.longSongs) {
        result.songs = Array.from({ length: 240 }, (_, i) => ({
          id: 'NC-long-' + i, source: 'NC', title: '录音室特别版 · Acoustic Session ' + i,
          artist: '合作歌手', album: '长专辑名', releaseId: '1234', duration: 246, format: 'NC',
          credits: [{ id: '101', name: 'I' }, { id: '102', name: '合作歌手' }],
          mvId: i % 2 ? '123' : undefined, catalogueMatch: i % 3 === 0
        }))
        return result
      }
      if (kind === 'albumId') {
        result.songs = [2, 4, 1].map((count) => ({
          id: 'NC' + count,
          source: 'NC',
          title: count === 1 ? '\u200c\u2060' : '录音室特别版 · Acoustic Session',
          artist: '合作歌手',
          album: 'A very long album name that must fit the row',
          releaseId: term,
          mvId: count === 1 ? undefined : '123',
          credits: Array.from({ length: count }, (_, i) => ({
            id: String(100 + i),
            name: count === 1 ? 'I' : '合作歌手 ' + i
          })),
          duration: 246,
          format: 'NC'
        }))
        // 单字链接可能位于长署名前后或紧邻歌手菜单。
        for (const [i, names] of [['I', '合作歌手'], ['合作歌手', 'I'], ['I', '甲', '乙']].entries()) {
          result.songs.push({
            ...result.songs[0],
            id: 'NC-short-' + i,
            mvId: undefined,
            credits: names.map((name, index) => ({ id: String(100 + index), name }))
          })
        }
      }
      if (kind === 'artistVideosId') result.categories = ['0 全部', '22 现场']
      if (kind === 'rankId')
        result.kg =
          term === '888' ? { periods: [{ id: '888_202501', name: '202501' }] } : { special: 'uni' }
      const count = kind === 'userWeekId' ? 1 : 42
      const firstId = kind === 'albumId' ? 8000 : 9000
      result.items = Array.from({ length: count }, (_, i) => ({
        source: 'NC',
        kind: 'album',
        id: String(firstId + i),
        name: kind + ' row ' + i,
        by: '示例'
      }))
      return result
    })
  }, entries)
  const win = await app.browserWindow(w)
  const resize = async (width, height = 720) => {
    const { outer, client } = await win.evaluate((b, size) => {
      b.setContentSize(...size)
      return { outer: b.getSize(), client: b.getContentSize() }
    }, [width, height])
    // Windows 强制缩放时客户区可能比无边框窗口大几像素。先核实外框，再按实测偏差校准测试视口。
    if (process.platform === 'win32' && Number(scale) > 1) {
      const dx = client[0] - width, dy = client[1] - height
      if ((dx > 0 || dy > 0) && dx >= 0 && dy >= 0 && dx <= 5 && dy <= 5) {
        assert.ok(Math.abs(outer[0] - width) < 4 && Math.abs(outer[1] - height) < 4, JSON.stringify({ outer, client }))
        await win.evaluate((b, [x, y]) => {
          const [minWidth, minHeight] = b.getMinimumSize()
          if (x < minWidth || y < minHeight) b.setMinimumSize(Math.min(x, minWidth), Math.min(y, minHeight))
          b.setContentSize(x, y)
        }, [width - dx, height - dy])
      }
    }
    await w.waitForFunction(([x, y]) => Math.abs(innerWidth - x) < 3 && Math.abs(innerHeight - y) < 3, [width, height])
  }
  await resize(1120)
  await w.locator('aside .nav').filter({ hasText: '推荐' }).click()
  const page = w.locator('.discover-page:visible')
  const scroll = page.locator('.catalogue-scroll')
  const ready = () => page.locator('.catalogue-scroll[aria-busy=false]').waitFor()
  await page.locator('select.station').selectOption('NC')
  await ready()
  await recommendationTab(w, '榜单')
  await ready()
  const card = scroll.locator('.playlist-summary')
  const bar = scroll.locator('.detail-navigation')
  const tabs = scroll.locator('.profile-tabs button')
  const first = scroll.locator('.tile').first()
  const back = async () => {
    await page.locator('.result-back').first().click()
    await ready()
  }
  const open = async (name) => {
    step = 'open ' + name
    await scroll.locator('.tile').getByText(name, { exact: true }).click()
    await card.waitFor()
    await ready()
    await scroll.locator('.playlist-summary[aria-busy=false]').waitFor()
  }
  const geometry = () =>
    scroll.evaluate((el) => {
      const rect = (s) => el.querySelector(s)?.getBoundingClientRect()
      const viewport = el.getBoundingClientRect(),
        nav = rect('.detail-navigation'),
        info = rect('.playlist-summary'),
        row = rect('.tile')
      // 喜马拉雅将主播推荐置于第一张专辑之上。
      const content = rect('.xm-panel, .detail-navigation ~ .kg-extras:not(:empty), .tile')
      return {
        y: el.scrollTop,
        top: nav.top - viewport.top,
        left: nav.left - viewport.left,
        right: viewport.right - nav.right,
        gap: nav.top - info.bottom,
        below: row ? row.top - nav.bottom : null,
        card: info.top - viewport.top,
        content: content ? content.top - nav.bottom : null,
        height: viewport.bottom - nav.bottom,
        overflow: el.scrollWidth - el.clientWidth
      }
    })
  const shot = async (name) => {
    if (process.env.LIGHTMUSIC_SHOTS)
      await w.screenshot({
        path: join(process.env.LIGHTMUSIC_SHOTS, 'detail-' + name + '.png'),
        animations: 'disabled'
      })
  }
  const pin = async () => {
    await scroll.evaluate((el) => {
      el.scrollTop = el.scrollHeight / 2
    })
    await w.waitForFunction(() => {
      const nav = document.querySelector('.discover-page .detail-navigation')
      return (
        nav &&
        Math.abs(nav.getBoundingClientRect().top - nav.closest('.scroll').getBoundingClientRect().top) < 2
      )
    })
  }
  const pinned = async () => {
    const g = await geometry()
    assert.ok(Math.abs(g.top) < 2 && g.overflow <= 1 && g.left >= -1 && g.right >= -1, JSON.stringify(g))
    if (g.content != null) assert.ok(g.content >= -1 && g.content < 24, JSON.stringify(g))
    if (g.below != null) assert.ok(g.below >= -1 && g.below < g.height, JSON.stringify(g))
  }
  const hits = () => app.evaluate(() => globalThis.hits)
  const narrowBody = async (selector) => {
    const issues = await scroll.evaluate(async (el, selector) => {
      // 封面从点击的卡片飞入，待动画结束后测量目标位置，再调整内容区可用宽度。
      const flights = document.getAnimations().filter((animation) => animation.id === 'entity-cover')
      await Promise.allSettled(flights.map((animation) => animation.finished))
      const style = el.style.cssText
      const errors = []
      const before = getComputedStyle(el)
      const gutter = el.offsetWidth - el.clientWidth
      const padding = parseFloat(before.paddingLeft) + parseFloat(before.paddingRight)
      try {
        el.style.boxSizing = 'border-box'
        el.style.flex = 'none'
        for (const width of [169, 176, 229, 249, 250, 309, 310, 311, 349, 350, 575]) {
          el.style.width = width + padding + gutter + 'px'
          const rows = el.querySelectorAll(selector)
          if (!rows.length || el.scrollWidth > el.clientWidth + 1)
            errors.push([width, selector, el.scrollWidth, el.clientWidth])
          const summary = el.querySelector('.playlist-summary')
          if (summary.clientWidth < 260) {
            const cover = summary.querySelector('.playlist-cover').getBoundingClientRect()
            const name = summary.querySelector('.playlist-name').getBoundingClientRect()
            if (name.top < cover.bottom - 1 || name.width < summary.clientWidth * 0.75)
              errors.push([width, 'title beside cover', name.width])
          }
          for (const row of rows) {
            const rect = row.getBoundingClientRect()
            const cells = row.querySelectorAll(
              '.track-name strong, .bound-mv, .track-mark, .track-credits > :not(.credit-divider), .track-actions button, .track-numbers small, h2, p'
            )
            const boxes = []
            for (const cell of cells) {
              const box = cell.getBoundingClientRect()
              if (cell.matches('.artists > button.credit') && box.width < 24)
                errors.push([width, 'artist hit area', row.dataset.resultId, box.width])
              if (box.width < 12 || box.left < rect.left - 1 || box.right > rect.right + 1 ||
                  box.top < rect.top - 1 || box.bottom > rect.bottom + 1 ||
                  boxes.some((b) => Math.min(b.right, box.right) - Math.max(b.left, box.left) > 1 &&
                    Math.min(b.bottom, box.bottom) - Math.max(b.top, box.top) > 1))
                errors.push([width, cell.className || cell.tagName, box.width])
              boxes.push(box)
            }
          }
        }
      } finally {
        el.style.cssText = style
      }
      return errors
    }, selector)
    assert.deepEqual(issues, [])
  }
  const active = async (kind) => {
    await ready()
    await first.getByText(kind + ' row 0', { exact: true }).waitFor()
  }
  await open('NC user')
  const header = await card.elementHandle()
  const finish = async (cardMaterial) => {
    await w.evaluate(cardMaterial => window.light.send({ type: 'settings', patch: { cardMaterial } }), cardMaterial)
    await w.locator('main[data-card-material="' + cardMaterial + '"]').waitFor()
    return card.locator('.playlist-data').evaluate(el => {
      const { backgroundImage, backdropFilter, boxShadow } = getComputedStyle(el)
      return { backgroundImage, backdropFilter, boxShadow }
    })
  }
  const classic = await finish('classic')
  assert.equal(classic.backgroundImage, 'none')
  assert.equal(classic.backdropFilter, 'none')
  const solid = await finish('solid')
  assert.notEqual(classic.boxShadow, solid.boxShadow)
  assert.equal(solid.backgroundImage, 'none')
  assert.equal(solid.backdropFilter, 'none')
  assert.match((await finish('aurora')).backgroundImage, /radial-gradient.*radial-gradient/)
  const liquid = await finish('liquid')
  const frosted = await finish('frosted')
  assert.match(frosted.backdropFilter, /blur/)
  assert.match(liquid.backdropFilter, /blur/)
  assert.notEqual(liquid.boxShadow, frosted.boxShadow)
  const initial = await geometry()
  assert.ok(initial.gap >= 9 && initial.below >= 9 && initial.y < 2, JSON.stringify(initial))
  const spacing = await bar.evaluate((el) => {
    const r = (s) => el.parentElement.querySelector(s).getBoundingClientRect()
    return [
      r('.profile-tabs').top - r('.playlist-summary').bottom,
      r('.tile').top - r('.profile-tabs').bottom
    ]
  })
  assert.ok(
    spacing.every((n) => n >= 15 && n <= 21),
    JSON.stringify(spacing)
  )
  await shot('initial')
  await card.locator('.playlist-description button').click()
  await card.locator('.playlist-description button[aria-expanded=true]').waitFor()
  await card.evaluate(
    async (el) => await Promise.allSettled(el.getAnimations({ subtree: true }).map((a) => a.finished))
  )
  await scroll.evaluate((el) => (el.scrollTop = 65))
  const partial = await geometry()
  await tabs.nth(2).click()
  await active('userAllId')
  const afterSwitch = await geometry()
  assert.ok(Math.abs(afterSwitch.top - partial.top) < 2, JSON.stringify({ partial, afterSwitch }))
  assert.equal(await card.getAttribute('data-expanded'), 'true')
  await pin()
  await shot('pinned')
  step = 'short result and delayed response'
  await app.evaluate(() => {
    globalThis.hold = 'userWeekId'
  })
  await tabs.nth(1).click()
  await scroll.locator('.detail-feedback').waitFor()
  await pinned()
  assert.equal(await scroll.locator('.tile').count(), 0)
  await app.evaluate(() => globalThis.release())
  await active('userWeekId')
  await pinned()
  assert.equal(await scroll.locator('.tile').count(), 1)
  step = 'empty result'
  await tabs.last().click()
  await ready()
  await pinned()
  assert.equal(await scroll.locator('.tile').count(), 0)
  await narrowBody('.empty-state-card, :scope > p')
  step = 'failure and retry'
  await app.evaluate(() => {
    globalThis.rejectView = 'userAllId'
  })
  await tabs.nth(2).click()
  await scroll.locator('.detail-feedback button').waitFor()
  await pinned()
  await scroll.locator('.detail-feedback button').click()
  await active('userAllId')
  await pinned()
  step = 'rapid switching and stale reply'
  await app.evaluate(() => {
    globalThis.hold = 'userWeekId'
  })
  await tabs.nth(1).click()
  await scroll.locator('.detail-feedback').waitFor()
  await tabs.nth(4).click()
  await active('userFollowsId')
  await app.evaluate(() => globalThis.release())
  await w.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  await active('userFollowsId')
  assert.ok(await header.evaluate((el) => el.isConnected))
  assert.equal(await hits(), 1)
  await pinned()
  step = 'back from a child'
  await first.locator('button').first().click()
  await active('albumId')
  assert.equal(await bar.count(), 0)
  assert.equal(await scroll.locator('.track-line .bound-mv').count(), 2)
  const untitled = scroll.locator('.resource-song[data-result-id="NC1"]')
  const title = untitled.locator('.track-name strong')
  assert.equal(await title.textContent(), '未命名曲目')
  assert.equal(await title.getAttribute('data-tip'), '未命名曲目')
  assert.equal(await untitled.getByRole('button', { name: /未命名曲目/ }).count(), 1)
  await narrowBody('.resource-song.track-line')
  await back()
  await active('userFollowsId')
  await card.locator('.playlist-name').waitFor()
  await pinned()
  await scroll.evaluate((el) => (el.scrollTop = 0))
  assert.equal((await geometry()).gap, initial.gap)
  await back()
  console.log(
    'PASS card stability, partial scroll, sticky tabs, short/empty/error, retry, stale replies and Back'
  )
  for (const entry of entries) {
    if (entry.name === 'NC user') continue
    if (entry.name === 'BI user') await w.emulateMedia({ reducedMotion: 'reduce' })
    await open(entry.name)
    if (!entry.tabs) {
      if (entry.kind === 'rank') {
        const original = await card.elementHandle()
        const requests = await hits()
        await pin()
        if (entry.name === 'KG periods') {
          await bar.getByLabel('切换期号').selectOption('888_202501')
          await active('kgPeriodId')
          assert.equal(await bar.getByLabel('切换期号').locator('option').count(), 2)
        } else {
          await bar.getByRole('button', { name: '浪潮榜' }).click()
          await active('kgChartsId')
        }
        await pinned()
        assert.equal(await card.count(), 1)
        assert.ok(await original.evaluate((el) => el.isConnected))
        assert.equal(await hits(), requests)
      } else assert.equal(await bar.count(), 0)
      await back()
      continue
    }
    const original = await card.elementHandle()
    const requests = await hits()
    assert.equal(await scroll.locator('.profile-tabs > button:not(.page-tab-more)').count(), entry.tabs.length)
    const g = await geometry()
    assert.ok(g.gap >= 9 && g.below >= 9 && g.overflow <= 1, JSON.stringify(g))
    if (entry.tabs.length > 1) {
      await pin()
      await tabs.nth(1).click()
      await ready()
      await pinned()
      assert.equal(await tabs.nth(1).getAttribute('aria-pressed'), 'true')
      assert.ok(await original.evaluate((el) => el.isConnected))
      assert.equal(await hits(), requests)
    }
    if (entry.name === 'BI user') {
      await resize(840, 660)
      await w.evaluate(() =>
        window.light.send({ type: 'settings', patch: { language: 'en', theme: 'day' } })
      )
      await bar.getByRole('group', { name: 'Resource views' }).waitFor()
      const more = scroll.locator('.profile-tabs > button.page-tab-more')
      const row = scroll.locator('.profile-tabs')
      const selected = row.locator('[aria-pressed=true]')
      const outside = page.locator('.result-back').first()
      // 即使屏宽不足以并排容纳全部英文标签，也给标签条留足空间。
      const expand = async () => {
        await row.evaluate((el) => el.style.setProperty('min-width', '3000px'))
        await more.waitFor({ state: 'detached' })
      }
      const collapse = async () => {
        await row.evaluate((el) => el.style.removeProperty('min-width'))
        await more.waitFor()
      }
      await more.waitFor()
      await selected.focus()
      await w.keyboard.press('End')
      assert.ok(await more.evaluate((el) => el === document.activeElement))
      await expand()
      assert.ok(await selected.evaluate((el) => el === document.activeElement))
      await collapse()
      await more.click()
      await w.getByRole('menuitem', { name: 'Fans' }).focus()
      await expand()
      assert.ok(await selected.evaluate((el) => el === document.activeElement))
      await collapse()
      await outside.focus()
      await expand()
      assert.ok(await outside.evaluate((el) => el === document.activeElement))
      await collapse()
      assert.equal(await hits(), requests)
      await more.click()
      await w.getByRole('menuitem', { name: 'Fans' }).click()
      await ready()
      await pinned()
      const visible = await tabs.last().evaluate((el) => {
        const t = el.getBoundingClientRect(),
          b = el.parentElement.getBoundingClientRect()
        return document.activeElement === el && t.right <= b.right + 1 && t.left >= b.left - 1
      })
      assert.ok(visible)
      await shot('narrow')
      await w.evaluate(() =>
        window.light.send({ type: 'settings', patch: { language: 'zh', theme: 'default' } })
      )
      await w.emulateMedia({ reducedMotion: 'no-preference' })
      await resize(1120)
    }
    await back()
  }
  step = 'long song rows at the middle and end after resize'
  await app.evaluate(() => { globalThis.longSongs = true })
  await open('NC artist')
  await scroll.locator('.resource-song').last().waitFor({ state: 'attached' })
  const moreTabs = scroll.locator('.profile-tabs .page-tab-more')
  for (const compact of [true, false]) {
    await w.evaluate(compact => window.light.send({ type: 'settings', patch: { compact } }), compact)
    await w.waitForFunction(compact => document.querySelector('main').classList.contains('compact') === compact, compact)
    for (const width of [425, 249, 350, 169, 250, 349]) {
      step = 'long songs ' + width + ' compact=' + compact
      const check = await scroll.evaluate(async (el, width) => {
        const frame = () => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))
        const list = el.querySelector('.song-results')
        const tracks = list.querySelectorAll('.resource-song')
        el.style.width = width + el.offsetWidth - list.clientWidth + 'px'
        el.style.boxSizing = 'border-box'
        await frame()
        const height = el.scrollHeight
        const issues = []
        for (const i of [120, 239]) {
          const row = tracks[i]
          row.scrollIntoView({ block: 'center', behavior: 'instant' })
          await frame()
          const button = row.querySelector('.resource-more')
          const r = button.getBoundingClientRect()
          if (!button.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))) issues.push('hit ' + i)
          if (Math.abs(el.scrollHeight - height) > 1) issues.push('height ' + i)
          if (row.scrollWidth > row.clientWidth + 1 || row.scrollHeight > row.clientHeight + 1) issues.push('overflow ' + i)
          const title = row.querySelector('.trackTitle').getBoundingClientRect()
          if (title.top < row.getBoundingClientRect().top - 1) issues.push('title ' + i)
        }
        // 直接拖动滚动条与 scrollIntoView 的绘制时机不同，先检查首帧，再检查恢复自动绘制。
        for (const i of [0, 120, 239]) {
          const row = tracks[i]
          const box = el.getBoundingClientRect()
          const y = row.getBoundingClientRect().top - box.top - (box.height - row.offsetHeight) / 2
          el.scrollTo({ top: el.scrollTop + y, behavior: 'instant' })
          await new Promise(done => requestAnimationFrame(done))
          const button = row.querySelector('.resource-more')
          const r = button.getBoundingClientRect()
          if (!button.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))) issues.push('jump ' + i)
        }
        await frame()
        if ([...tracks].some(row => getComputedStyle(row).contentVisibility !== 'auto')) issues.push('jump cleanup')
        el.scrollTo({ top: 0, behavior: 'instant' })
        await frame()
        return { count: tracks.length, width: list.clientWidth, issues }
      }, width)
      assert.deepEqual(check, { count: 240, width, issues: [] }, step)
      if (width === 249) {
        await moreTabs.click()
        const menu = w.locator('.page-tab-menu')
        await menu.waitFor({ timeout: 1400 })
        await menu.getByRole('menuitem').first().click({ trial: true })
        await w.keyboard.press('Escape')
        await menu.waitFor({ state: 'detached' })
      }
    }
  }
  await scroll.evaluate(el => {
    for (const name of ['width', 'box-sizing']) el.style.removeProperty(name)
  })
  await back()
  await app.evaluate(() => { globalThis.longSongs = false })
  step = 'long list of followers and folded tabs'
  await app.evaluate(() => { globalThis.longFans = true })
  await open('ME user')
  await scroll.evaluate(el => {
    // 页面按列布局，只改变宽度。保留可收缩的滚动区，避免整页随卡片一起滚动。
    el.style.width = '246px'
    el.style.boxSizing = 'border-box'
  })
  await moreTabs.click()
  await w.locator('.page-tab-menu').getByRole('menuitem', { name: '粉丝' }).click()
  await scroll.locator('.tile').nth(239).waitFor({ state: 'attached' })
  for (const width of [246, 425, 760, 246]) {
    step = 'follower cards at ' + width
    const issues = await scroll.evaluate(async (el, width) => {
      const frame = () => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))
      el.style.width = width + 'px'
      await frame()
      const height = el.scrollHeight
      const cards = el.querySelectorAll('.tiles > .tile')
      const issues = []
      if (el.clientHeight >= height || el.getBoundingClientRect().top < 0) issues.push('viewport')
      // 被跳过的行要预留封面和两行文字。逐排进入视口，核对按钮没有被吸顶区或底栏遮住。
      for (let i = 0; i < cards.length;) {
        cards[i].scrollIntoView({ block: 'center', behavior: 'instant' })
        await frame()
        const top = cards[i].offsetTop
        while (i < cards.length && cards[i].offsetTop === top) {
          const tile = cards[i]
          const art = tile.querySelector('.tile-art').getBoundingClientRect()
          const label = tile.querySelector('strong').getBoundingClientRect()
          const sub = tile.querySelector('small').getBoundingClientRect()
          const rect = tile.getBoundingClientRect()
          if (getComputedStyle(tile).contentVisibility !== 'auto') issues.push('eager ' + i)
          if (art.width < 1 || Math.abs(art.height - art.width) > 1) issues.push('cover ' + i)
          if (label.y < art.bottom - 1 || sub.y < label.bottom - 1 || sub.bottom > rect.bottom + 1) issues.push('text ' + i)
          if (Math.abs(height - el.scrollHeight) > 1) issues.push('height ' + i)
          const more = tile.querySelector('.resource-more')
          const b = more.getBoundingClientRect()
          if (!more.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2))) issues.push('hit ' + i)
          i++
        }
      }
      // 直接改变滚动位置会先移入外框。首帧和下一帧都要能操作，不能靠再次滚动唤醒按钮。
      const inset = el.getBoundingClientRect().top + el.querySelector('.detail-navigation').getBoundingClientRect().height + 19
      const checkJump = async i => {
        const tile = cards[i]
        el.scrollTo({ top: el.scrollTop + tile.getBoundingClientRect().top - inset, behavior: 'instant' })
        for (let n = 1; n <= 2; n++) {
          await new Promise(done => requestAnimationFrame(done))
          const buttons = tile.querySelectorAll(':scope > button:not(.tile-play)')
          if (buttons.length !== 3) issues.push('actions ' + i)
          for (const button of buttons) {
            const r = button.getBoundingClientRect()
            if (!button.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)))
              issues.push('jump ' + i + ' frame ' + n + ' ' + button.className)
          }
          if (Math.abs(height - el.scrollHeight) > 1) issues.push('jump height ' + i)
        }
      }
      for (const i of [0, Math.floor(cards.length / 2), cards.length - 1, 0]) await checkJump(i)
      await frame()
      if ([...cards].some(tile => getComputedStyle(tile).contentVisibility !== 'auto')) issues.push('jump cleanup')
      el.scrollTo({ top: 0, behavior: 'instant' })
      await frame()
      // 收起窄屏菜单后恢复原位置，紧接着定位首行。两次滚动可能只发一次短距离事件。
      if (width <= 425) {
        await frame()
        el.scrollTo({ top: height, behavior: 'instant' })
        await new Promise(done => setTimeout(done, 0))
        await checkJump(0)
        await frame()
        if ([...cards].some(tile => tile.style.contentVisibility)) issues.push('merged jump cleanup')
        el.scrollTo({ top: 0, behavior: 'instant' })
        await frame()
      }
      return issues
    }, width)
    assert.deepEqual(issues, [], step)
    if (width === 246) {
      await moreTabs.click()
      const menu = w.locator('.page-tab-menu')
      await menu.waitFor({ timeout: 1400 })
      assert.equal(await menu.getByRole('menuitem').count(), await scroll.locator('.profile-tabs > button[data-hidden=true]').count())
      await menu.getByRole('menuitem').last().click({ trial: true })
      await w.keyboard.press('Escape')
      await menu.waitFor({ state: 'detached' })
    }
  }
  await scroll.evaluate(el => {
    for (const name of ['width', 'box-sizing']) el.style.removeProperty(name)
  })
  await back()
  await app.evaluate(() => { globalThis.longFans = false })
  console.log('PASS follower card geometry, scrolling and folded tabs')
  step = 'cover round trips'
  await w.emulateMedia({ reducedMotion: 'no-preference' })
  // 再按键盘逐个往返，覆盖横向榜单、圆形头像、不同音源与滚动后的目标。
  const box = locator => locator.evaluate(el => {
    const { x, y, width, height } = el.getBoundingClientRect()
    return [x, y, width, height]
  })
  // 在触发导航前监听实际飞入节点，避免跨进程等待卡片期间动画已经自然结束。
  // 只暂停当前资源的真实动画，滚动取消、错误目标和未启动仍由下方断言报告。
  const observeFlight = key => w.evaluate(key => {
    const observer = new MutationObserver(() => {
      const animation = document.getAnimations().find(a =>
        a.id === 'entity-cover' && a.effect.target.dataset.coverFlight === key
      )
      if (!animation) return
      observer.disconnect()
      animation.pause()
    })
    observer.observe(document.body, { childList: true })
  }, key)
  const flight = async (key, from, selector) => {
    const result = await w.evaluate(async ({ key, from, selector }) => {
      const animation = document.getAnimations().find(a => a.id === 'entity-cover')
      const dest = document.querySelector(selector)
      if (!dest) return 'missing destination'
      if (!animation) return 'missing flight'
      const visual = animation.effect.target
      const rect = el => {
        const { x, y, width, height } = el.getBoundingClientRect()
        return [x, y, width, height]
      }
      const matches = target => rect(visual).every((value, i) => Math.abs(value - target[i]) < 2)
      const paint = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      animation.pause()
      animation.currentTime = 0
      if (!matches(from)) return 'wrong origin'
      animation.currentTime = animation.effect.getTiming().duration / 2
      await paint()
      if (document.querySelectorAll('[data-cover-flight]').length !== 1 || !visual.inert ||
          visual.dataset.coverFlight !== key || getComputedStyle(dest).opacity !== '0' ||
          !visual.naturalWidth || visual.closest('.tile-art, .catalogue-scroll'))
        return 'missing, duplicate or clipped frame'
      animation.currentTime = animation.effect.getTiming().duration
      if (!matches(rect(dest))) return 'wrong destination'
      animation.finish()
      await paint()
      return visual.isConnected || dest.style.opacity ? 'stale frame' : 'ok'
    }, { key, from, selector })
    assert.equal(result, 'ok', key + ' → ' + selector + ' ' + result)
  }
  for (const entry of entries) {
    const row = scroll.locator('.tile').filter({ has: w.getByText(entry.name, { exact: true }) })
    const img = row.locator('img[data-entity-key]')
    await img.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
    await img.evaluate(el => el.decode())
    const key = await img.getAttribute('data-entity-key')
    const start = await box(img)
    await observeFlight(key)
    await row.locator('button').first().press('Enter')
    await card.waitFor()
    await flight(key, start, '.playlist-cover')
    await ready()
    const end = await box(card.locator('.playlist-cover'))
    await observeFlight(key)
    await back()
    await flight(key, end, '.tile img[data-entity-key="' + key + '"]')
  }
  console.log('PASS', entries.length, 'cover round trips at scale', scale)
  step = 'compact header, actions and disclosure focus'
  await app.evaluate(() => { globalThis.compactHeader = true })
  await w.evaluate(() => window.light.send({ type: 'settings', patch: { language: 'en', reduce: true } }))
  await open('NC playlist')
  await resize(690, 490)
  await w.waitForTimeout(330) // 调整尺寸会先重新应用保存的缩放比例。
  for (const zoom of [1.25, 1.5, 1.75, 2]) {
    await win.evaluate((b, z) => b.webContents.setZoomFactor(z), zoom)
    await w.waitForFunction((ratio) => Math.abs(devicePixelRatio - ratio) < 0.02, Number(scale) * zoom)
    await w.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    const issues = await card.evaluate((el) => {
      const rect = (selector) => el.querySelector(selector).getBoundingClientRect()
      const cover = rect('.playlist-cover')
      const title = rect('h2')
      const meta = rect('.playlist-meta')
      const view = el.closest('.catalogue-scroll')
      const nav = view.querySelector('.detail-navigation')
      const issues = []
      const heading = el.closest('.content').querySelector('.entity-detail > strong')
      if (heading.scrollWidth > heading.clientWidth + 1) issues.push('toolbar title')
      if (el.scrollWidth > el.clientWidth + 1 || view.scrollWidth > view.clientWidth + 1) issues.push('width')
      if (el.clientWidth <= 520 && (meta.top < cover.bottom || meta.width < el.clientWidth - 28))
        issues.push('stats')
      if (el.clientWidth <= 340 ? title.top < cover.bottom : title.left < cover.right)
        issues.push('title position')
      for (const n of el.querySelectorAll('h2, .playlist-meta > *, .playlist-tags span, button')) {
        if (n.scrollWidth > n.clientWidth + 1 || n.scrollHeight > n.clientHeight + 1)
          issues.push(n.className || n.tagName)
      }
      if (view.clientHeight - nav.offsetHeight < 70 && getComputedStyle(nav).position === 'sticky')
        issues.push('covered rows')
      return issues
    })
    assert.deepEqual(issues, [], 'zoom ' + zoom + ' ' + issues)
  }
  for (const action of await card.locator('.playlist-actions button, .playlist-retry').all())
    await action.click({ trial: true })
  const toggle = card.locator('.playlist-description button')
  await toggle.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  await toggle.focus()
  for (const expanded of [true, false]) {
    await w.keyboard.press('Enter')
    await toggle.and(card.locator('[aria-expanded=' + expanded + ']')).waitFor()
    assert.ok(await toggle.evaluate((el) => {
      const box = el.getBoundingClientRect()
      const text = el.parentElement.querySelector('p')
      return el === document.activeElement &&
        el.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)) &&
        (text.scrollHeight <= text.clientHeight + 1) === (el.getAttribute('aria-expanded') === 'true')
    }))
  }
  await back()
  assert.deepEqual(errors, [])
  console.log(
    'PASS',
    entries.length,
    'detail routes across',
    new Set(entries.map((e) => e.source)).size,
    'sources at scale',
    scale
  )
} catch (error) {
  console.error('FAIL', step)
  throw error
} finally {
  await app?.close()
  profile.remove()
}
