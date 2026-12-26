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
    for (const [key, zh, en, regular] of [
      ['close', '关闭主窗口', 'On close'],
      ['reduce', '减少动画', 'Reduce motion'],
      ['reduceListMotion', '减少列表动画', 'Reduce list motion'],
      ['desktop', '显示桌面歌词', 'Show desktop lyrics'],
      ['material', '系统背景材质', 'Window material'],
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
      await find.fill(title)
      assert.deepEqual(await w.locator('.pref-results strong').allTextContents(), [title])
      if (key === 'lyricAlign') await w.locator('.pref-results strong').click()
      else await find.press('Enter')
      if (regular) {
        assert.ok(!owners.has(key), key + ' must not remain in global settings')
        const panel = w.frameLocator('.fx-parameters iframe[data-ready]')
        const row = panel.locator('.st-row:has([data-regular="' + key + '"])')
        // Hidden Electron windows don't match :focus. Check both focus owners.
        await w.waitForFunction(() => document.activeElement === document.querySelector('.fx-parameters iframe[data-ready]'))
        if (key === 'fontSize' || key === 'follow')
          assert.ok(await row.locator('input[type=range]').evaluate(el => document.activeElement === el), title)
        assert.ok(await row.evaluate(el => {
          const box = el.getBoundingClientRect()
          return el.contains(document.activeElement) && box.top >= -1 && box.bottom <= innerHeight + 1 &&
            el.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2))
        }), title + ' must be focused in the regular inspector')
        await w.locator('.fx-close').click()
        await w.getByRole('button', { name: language === 'zh' ? '设置' : 'Settings', exact: true }).click()
        await find.waitFor()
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
    themes: ['material', 'blur', 'shade'],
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
