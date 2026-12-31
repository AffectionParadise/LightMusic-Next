import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'

const profile = mkdtempSync(join(tmpdir(), 'lm-settings-index-'))
const env = { ...process.env, LIGHTMUSIC_TEST_WINDOWS: 'hidden', LIGHTMUSIC_PROFILE: profile }
delete env.ELECTRON_RUN_AS_NODE
writeFileSync(
  join(profile, 'library.json'),
  JSON.stringify({
    version: 1,
    lists: [],
    data: {},
    prefs: {
      autoCheckUpdates: false,
      hotSearch: false,
      suggest: false,
      reduce: true,
      diskCache: true,
      streamCacheLimit: 64,
      skipFailed: true,
      transition: 'crossfade',
      desktopIndependent: true,
      volumeMode: 'fixed',
      smoothPause: true,
      fadeStop: true
    }
  })
)
const app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
try {
  const w = await app.firstWindow()
  w.setDefaultTimeout(8000)
  const errors = []
  w.on('pageerror', (error) => errors.push(error.message))
  await w.locator('main').waitFor()
  await w.getByRole('button', { name: '设置', exact: true }).click()
  const tabs = w.locator('.pref-grid nav [data-page]')
  await tabs.first().waitFor()
  const ids = await tabs.evaluateAll((buttons) => buttons.map((b) => b.dataset.page))
  const groups = await w.locator('.pref-grid nav').evaluate((nav) => {
    const result = {}
    let current
    for (const item of nav.children) {
      if (item.matches('.pref-category')) current = item.textContent
      if (item.dataset.page) result[item.dataset.page] = current
    }
    return result
  })
  assert.deepEqual(Object.keys(groups), ids)
  assert.deepEqual(groups, {
    appearance: '界面',
    lyrics: '界面',
    themes: '界面',
    mini: '界面',
    desktop: '界面',
    graphics: '界面',
    playback: '音乐',
    output: '音乐',
    local: '音乐',
    sources: '音乐',
    search: '音乐',
    downloads: '音乐',
    general: '应用',
    shortcuts: '应用',
    network: '应用',
    connections: '应用',
    storage: '应用',
    about: '应用',
    engine: '高级',
    developer: '高级'
  })
  const owners = new Map()
  const change = (patch) => w.evaluate((patch) => window.light.send({ type: 'settings', patch }), patch)
  const find = w.locator('.pref-search input')
  const shot = async (name) => {
    if (!process.env.LIGHTMUSIC_SHOTS) return
    await w.mouse.move(1, 1)
    await w.locator('.settings .dialog').screenshot({
      path: join(process.env.LIGHTMUSIC_SHOTS, name + '.png'),
      mask: [w.locator('.storage-path')]
    })
  }
  for (const language of ['zh', 'en']) {
    if (language === 'en') {
      await app.evaluate(({ BrowserWindow }) => {
        BrowserWindow.getAllWindows()
          .find((w) => w.webContents.getURL().endsWith('#main'))
          .setContentSize(690, 490)
      })
      await change({ language, transition: 'normal', theme: 'day', followOS: false, autoRate: false })
      await w.getByRole('navigation', { name: 'Settings categories' }).waitFor()
    }
    const current = new Set()
    for (const id of ids) {
      await w.locator('.pref-grid nav [data-page="' + id + '"]').click()
      const panel = w.locator('.pref-page[data-page="' + id + '"]')
      await panel.waitFor()
      const resetPage = w.locator('.pref-page-reset')
      assert.equal(await resetPage.count(), id === 'engine' ? 0 : 1, id)
      if (id !== 'engine') {
        assert.equal(await resetPage.getAttribute('aria-label'), language === 'zh' ? '恢复本页默认值' : 'Reset this page')
        assert(await w.locator('.pref-page-heading').evaluate(el => el.scrollWidth <= el.clientWidth + 1), id)
      }
      if (language === 'zh' && id === 'themes') await shot('settings-themes')
      const rows = await panel
        .locator('[data-pref]')
        .evaluateAll((nodes) => nodes.map((el) => el.dataset.pref))
      for (const key of rows) {
        assert(
          !current.has(key),
          key + ' appears twice in ' + language + ' on ' + owners.get(key) + ' and ' + id
        )
        current.add(key)
        if (owners.has(key)) assert.equal(owners.get(key), id, key)
        owners.set(key, id)
      }
      if (id === 'desktop') {
        assert.deepEqual(
          await panel.locator('.desk-zoom [data-icon]').evaluateAll((icons) => icons.map((el) => el.dataset.icon)),
          ['zoomOut', 'zoomIn', 'zoomReset']
        )
      }
      if (id === 'storage') {
        const row = panel.locator('[data-pref="streamCacheLimit"]')
        await row.locator('input[type="number"]').waitFor()
        assert(await row.locator('input[type="checkbox"]').isChecked())
        assert(await row.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
      }
    }
    await find.fill(language === 'zh' ? '显示' : 'Desktop')
    const reset = w.locator('.pref-search button:visible')
    await reset.locator('[data-icon=clearInput]').waitFor()
    await reset.hover()
    const inset = await reset.evaluate((button) => {
      const icon = button.querySelector('[data-icon]')
      return Math.min(button.clientWidth - icon.offsetWidth, button.clientHeight - icon.offsetHeight) / 2
    })
    assert.ok(inset >= 5, 'Search clear hover inset: ' + inset)
    await reset.click()
    assert.equal(await find.inputValue(), '')
    if (language === 'zh') {
      await find.fill('显示')
      const labels = await w.locator('.pref-results strong').allTextContents()
      assert(labels.includes('显示桌面歌词') && labels.includes('显示侧栏文字'))
      await find.press('Escape')
    } else {
      await find.fill('Desktop')
      await find.press('Enter')
      await w.locator('.pref-page[data-page="desktop"]').waitFor()
    }
    const explanation = language === 'zh' ? '取消拖动' : 'cancels a drag'
    await find.fill(explanation)
    const hint = w.locator('.pref-results .pref-match-help').filter({ hasText: explanation })
    await hint.filter({ hasText: '2048' }).click()
    const lift = w.locator('.pref-page [data-pref=barLift] input[type=range]')
    await lift.waitFor()
    assert.ok(await lift.evaluate(el => el === document.activeElement))
    await find.fill('barLift')
    const direct = w.locator('.pref-results button').first()
    assert.ok((await direct.getAttribute('aria-description')).includes(explanation))
    assert.equal(await direct.getAttribute('data-tip'), await direct.getAttribute('aria-description'))
    await find.press('Escape')
    for (const [key, zh, en, regular] of [
      ['close', '关闭主窗口', 'On close'],
      ['reduce', '减少动画', 'Reduce motion'],
      ['reduceListMotion', '减少列表动画', 'Reduce list motion'],
      ['desktop', '显示桌面歌词', 'Show desktop lyrics'],
      ['material', '系统背景材质', 'Window material'],
      ['glassTint', '材质通透度', 'Material transparency'],
      ['blur', '背景模糊', 'Backdrop blur'],
      ['shade', '背景遮罩', 'Backdrop shade'],
      ['streamCacheLimit', '单独限制在线音频容量', 'Separate online limit'],
      ['preloadSeconds', '提前准备下一曲（秒）', 'Prepare next track (s)'],
      ['miniLyricSize', '迷你歌词字号', 'Mini lyric size'],
      ['fontSize', '歌词字号', 'Font size', true],
      ['lyricAlign', '歌词对齐', 'Lyric alignment', true],
      ['lyricReadingFirst', '罗马音优先显示', 'Larger romanization', true],
      ['lyricHideOriginal', '有译文或罗马音时隐藏原文', 'Hide original when a translation or reading is shown', true],
      ['follow', '恢复跟随', 'Follow delay', true],
      ['stagger', '相邻行延迟', 'Row stagger', true],
      ['soft', '轻柔长音', 'Gentle sustained notes', true]
    ]) {
      const title = language === 'zh' ? zh : en
      await w.keyboard.press('Control+f')
      assert(await find.evaluate((el) => document.activeElement === el))
      if (key === 'glassTint') {
        await find.fill(language === 'zh' ? '材质底色浓度' : 'Material tint')
        assert.deepEqual(await w.locator('.pref-results strong').allTextContents(), [title])
      }
      await find.fill(title)
      assert.deepEqual(await w.locator('.pref-results strong').allTextContents(), [title])
      if (key === 'lyricAlign') await w.locator('.pref-results strong').click()
      else await find.press('Enter')
      if (regular) {
        assert.ok(!owners.has(key), key + ' must not remain in global settings')
        const panel = w.frameLocator('.fx-parameters iframe[data-ready]')
        const row = panel.locator('.st-row:has([data-regular="' + key + '"])')
        // 隐藏 Electron 窗口不匹配 :focus，检查两处实际焦点归属。
        await w.waitForFunction(() => document.activeElement === document.querySelector('.fx-parameters iframe[data-ready]'))
        if (key === 'fontSize' || key === 'follow')
          assert.ok(await row.locator('input[type=range]').evaluate(el => document.activeElement === el), title)
        assert.ok(await row.evaluate(el => {
          const box = el.getBoundingClientRect()
          return el.contains(document.activeElement) && box.top >= -1 && box.bottom <= innerHeight + 1 &&
            el.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2))
        }), title + ' must be focused in the regular inspector')
        await w.locator('.fx-close').click()
        // 从搜索直达歌词参数时，关闭编辑器应回到原设置弹层。
        await w.locator('.fx-parameters').waitFor({ state: 'hidden' })
        await find.waitFor()
        assert.ok(await find.evaluate(field => !field.closest('[inert]')))
        continue
      }
      const row = w.locator('.pref-page[data-page="' + owners.get(key) + '"] [data-pref="' + key + '"]')
      await row.waitFor()
      assert(
        await row.evaluate((el) => {
          const frame = el.closest('.pref-page').getBoundingClientRect()
          const box = el.getBoundingClientRect()
          const visible = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
          return (
            el.contains(document.activeElement) &&
            el.contains(visible) &&
            box.top >= frame.top - 1 &&
            box.bottom <= frame.bottom + 1
          )
        }),
        title + ' must be focused and in view'
      )
      if (['close', 'streamCacheLimit', 'blur'].includes(key)) await shot(language + '-' + key)
    }
  }
  for (const [tab, keys] of Object.entries({
    graphics: ['reduce', 'reduceListMotion', 'powerSave'],
    themes: ['material', 'glassTint', 'blur', 'shade'],
    appearance: ['showMotto', 'rememberWindow'],
    desktop: ['close'],
    lyrics: ['desktop', 'foliaProfiles'],
    mini: ['miniLyricSize'],
    playback: ['preloadSeconds', 'preload', 'crossfadeSeconds', 'trackTools'],
    storage: ['streamCacheLimit']
  })) {
    for (const key of keys) assert.equal(owners.get(key), tab, key)
  }
  for (const [query, owner, label] of [
    ['Show spectrum', 'appearance', 'Spectrum settings'],
    ['Enable audio effects', 'output', 'Effects & equalizer']
  ]) {
    await find.fill(query)
    assert.deepEqual(await w.locator('.pref-results strong').allTextContents(), [label])
    await find.press('Enter')
    const link = w.locator('.pref-page[data-page="' + owner + '"]').getByRole('button', { name: label })
    assert(await link.evaluate((el) => el === document.activeElement))
  }
  for (const pref of ['lyricAlign', 'fontSize', 'lyricReadingFirst', 'lyricHideOriginal', 'follow'])
    assert.equal(owners.has(pref), false, pref + ' belongs in the regular inspector')
  assert(!owners.has('effectsOn') && !owners.has('spectrum'))
  await checkCompactSettings(app, w, ids, change)
  console.log(
    'PASS',
    ids.length,
    'settings pages and',
    owners.size,
    'unique rows across two configurations'
  )
  assert.deepEqual(errors, [])
} finally {
  await app.close()
  rmSync(profile, { recursive: true, force: true, maxRetries: 3 })
}

// 使用真实最小窗口并单独设置页面缩放。与设置索引和深链接检查共用数据，含依赖行。
async function checkCompactSettings(app, w, ids, change) {
  const win = await app.browserWindow(w)
  const scale = await w.evaluate(() => devicePixelRatio)
  await win.evaluate((b) => b.webContents.setZoomFactor(2))
  await w.waitForFunction((scale) => Math.abs(devicePixelRatio - scale * 2) < 0.02, scale)
  const panel = w.locator('.settings .pref-page')
  const search = w.locator('.settings .pref-search input')
  const visit = async (id) => {
    await w.locator('.pref-grid nav [data-page="' + id + '"]').click()
    await w.locator('.pref-page[data-page="' + id + '"][data-ready]').waitFor()
  }
  for (const language of ['zh', 'en']) {
    await change({ language, transition: 'crossfade' })
    await w.getByRole('navigation', { name: language === 'zh' ? '设置分类' : 'Settings categories' }).waitFor()
    for (const id of ids) {
      await visit(id)
      const issues = await panel.evaluate((page) => {
        const errors = []
        const content = page.closest('.pref-content')
        const nav = page.closest('.pref-grid').querySelector('nav [aria-current="page"]')
        if (nav.getAttribute('aria-label') !== content.querySelector('h3').textContent) errors.push('category name')
        if (page.clientHeight < 46 || page.scrollWidth > page.clientWidth + 1) errors.push('page bounds')
        for (const item of content.querySelectorAll('.pref-page-heading, h4, .setting-line, .segment-setting button, .cx-actions')) {
          if (item.offsetWidth && item.scrollWidth > item.clientWidth + 1) errors.push(item.className || item.tagName)
        }
        for (const line of page.querySelectorAll('.setting-line')) {
          const title = line.querySelector(':scope > label > span, :scope > .segment-setting > span')
          const info = line.querySelector(':scope > .setting-info')
          if (!title?.offsetWidth || !info?.offsetWidth) continue
          const a = title.getBoundingClientRect()
          const b = info.getBoundingClientRect()
          const key = line.parentElement.dataset.pref
          if (a.right > b.left + 1 || a.top >= b.bottom || a.bottom <= b.top) errors.push(key + ' help')
          const toggle = line.querySelector('input[type="checkbox"]')
          if (toggle && toggle.getBoundingClientRect().left < b.right) errors.push(key + ' switch')
          const track = line.querySelector('input[type="range"]')
          if (track && track.clientWidth < 80) errors.push(key + ' slider')
        }
        return errors
      })
      assert.deepEqual(issues, [], language + ' ' + id)
      if (id === 'lyrics') {
        const slider = panel.locator('[data-pref="offset"] input[type="range"]')
        const before = await slider.boundingBox()
        await slider.press('Home')
        assert.equal(await slider.inputValue(), '-60000')
        const after = await slider.boundingBox()
        assert.equal(after.width, before.width, '读数变长不应挤压偏移轨道')
        assert.equal(after.x, before.x, '偏移轨道起点应保持不变')
        await panel.locator('.choice-studio:has([data-pref="offset"])').getByRole('button', {
          name: language === 'zh' ? '取消' : 'Cancel', exact: true
        }).click()
        assert.equal(await slider.inputValue(), '0')
      }
    }
  }
  await visit('shortcuts')
  const field = panel.locator('.shortcut-field').first()
  await field.scrollIntoViewIfNeeded()
  assert(await field.evaluate((el) => {
    const name = el.querySelector('span').getBoundingClientRect()
    const input = el.querySelector('input').getBoundingClientRect()
    return name.width > 80 && input.top >= name.bottom && input.right <= el.getBoundingClientRect().right + 1
  }), 'shortcut name and editor must fit before the global toggle')
  const last = panel.locator('.shortcut-entry input.hotkey').last()
  assert(await last.evaluate(async (el) => {
    el.scrollIntoView({ block: 'center', behavior: 'instant' })
    // 等待前方使用 content-visibility 的行取得实际高度。
    for (let i = 0; i < 3; i++) await new Promise((resolve) => requestAnimationFrame(resolve))
    const box = el.getBoundingClientRect()
    return document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2) === el
  }), 'the last shortcut must stay clickable after lazy layout')

  const focused = async (selector) => {
    const target = panel.locator(selector)
    await target.waitFor()
    assert(await target.evaluate((node) => {
      const frame = node.closest('.pref-page').getBoundingClientRect()
      const r = node.getBoundingClientRect()
      return node === document.activeElement && r.top >= frame.top - 1 && r.bottom <= frame.bottom + 1 &&
        node.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))
    }), selector + ' must be focused, fully visible and clickable')
    return target
  }
  const jump = async (label, selector) => {
    await w.keyboard.press('Control+f')
    assert(await search.evaluate((el) => el === document.activeElement))
    await search.fill(label)
    await w.locator('.pref-results').getByText(label, { exact: true }).first().waitFor()
    await search.press('Enter')
    return focused(selector)
  }
  const track = await jump('Results per batch', '[data-pref="pageSize"] input[type="range"]')
  const initial = Number(await track.inputValue())
  await track.press('ArrowLeft')
  await w.waitForFunction((value) => document.querySelector('[data-pref="pageSize"] input').valueAsNumber === value, initial - 5)
  const help = panel.locator('[data-pref="pageSize"] .setting-info')
  await help.click()
  const note = panel.locator('[data-pref="pageSize"] .setting-description')
  await note.waitFor()
  assert(await note.locator('p').evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
  await help.press('Space')
  await note.waitFor({ state: 'hidden' })
  const source = await jump('Default search source', '[data-pref="defaultSource"] select')
  assert(await source.evaluate((el) => el.clientWidth >= el.closest('.setting-line').clientWidth - 4))
  await source.selectOption('KG')
  await w.waitForFunction(() => document.querySelector('[data-pref="defaultSource"] select').value === 'KG')
  await jump('Track transition', '[data-pref="transition"] button[data-value="crossfade"]')
  for (const [key, value] of [['Home', 'normal'], ['ArrowRight', 'gapless'], ['ArrowRight', 'crossfade']]) {
    await w.keyboard.press(key)
    await focused('[data-pref="transition"] button[data-value="' + value + '"][aria-pressed="true"]')
  }
}
