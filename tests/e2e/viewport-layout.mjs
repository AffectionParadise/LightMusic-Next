import { _electron as electron } from 'playwright'
import { join, resolve } from 'node:path'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
import { checkFieldInsets } from '../helpers/browser-ui.mjs'
import { checkEffectsLayout } from '../helpers/effects-layout.mjs'
import { checkCompactDialogs } from '../helpers/viewport-dialogs.mjs'
import { launchDebugApplication } from '../helpers/debug-transport.mjs'

// 传入 --interrupt 可用相同样本验证运动中的过渡。
const interrupt = process.argv.includes('--interrupt')
const desktop = process.env.LIGHTMUSIC_UI_DESKTOP

// 合成元数据，不写账号或播放。分别调整设备缩放与页面缩放，超过 fitZoom 的取值属于压力测试。
const panels = [
  'settings:network',
  'info',
  'effects',
  'queue',
  'playbackTools',
  'sleepTimer',
  'create',
  'saveQueue',
  'sourceChoice',
  'theme',
  'style',
  'lyricFile',
  'spectrum',
  'guide',
  'homeLibrary',
  'podcast',
  'commands'
]
async function checkPlaybackLayout(root, tab, label) {
  if (tab === 'study') {
    const edges = await root.evaluate(el => [
      '[data-pref="practiceStart"] .tool-primary',
      '[data-pref="practiceTempo"] .lm-spinner',
      '[data-pref="practiceBeats"] .segments'
    ].map(selector => el.querySelector(selector).getBoundingClientRect().right))
    assert.ok(Math.max(...edges) - Math.min(...edges) <= 1, label + ' count-in edges ' + edges)
  }
  if (tab === 'timer') {
    const gaps = await root.evaluate(el => {
      const box = selector => el.querySelector(selector).getBoundingClientRect()
      const quick = box('.sleep-quick')
      return [quick.top - box('.sleep-modes').bottom,
        box('[data-pref="sleepTimer"] .lm-spinner').top - quick.bottom]
    })
    assert.ok(gaps.every(gap => gap >= 8 && gap <= 16), label + ' timer spacing ' + gaps)
  }
}
async function run(dpi, sizes, dock = false) {
  using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-layout-'))
  const rows = Array.from({ length: dock ? 55 : 12 }, (_, i) => ({
    id: 'NC-' + (8100 + i),
    title: '晚风 · A long track title with no break ' + '云上来信'.repeat(9) + i,
    artist: dock && i === 1 ? 'LightMusic Studio / 歌手乙 / 歌手丙' : 'LightMusic Studio',
    album: dock && i === 1 ? '测试专辑 · Long album '.repeat(5) : '测试专辑',
    source: 'NC',
    format: 'NC',
    sampleRate: 192000,
    bitDepth: 24,
    channels: 2,
    bitrate: 1125000,
    bytes: 516356487,
    duration: dock && i === 1 ? 11150 : 150 + i,
    remote: { id: String(8100 + i) }
  }))
  const yesterday = new Date()
  yesterday.setDate(yesterday.getDate() - 1)
  yesterday.setHours(12, 0, 0, 0)
  const prefs = {
    autoCheckUpdates: false,
    autoResume: false,
    onlineLyrics: false,
    hotSearch: false,
    suggest: false,
    reduce: !interrupt,
    language: sizes[0][3],
    appearanceMode: sizes[0][3] === 'en' ? 'light' : 'dark',
    rememberLibraryPage: false,
    followOS: false
  }
  for (const name of ['annual', 'recommend', 'rank', 'playlist', 'album', 'artist', 'radio', 'mv', 'user'])
    prefs[name + 'TabEnabled'] = true
  writeFileSync(
    join(profile.path, 'library.json'),
    JSON.stringify({
      version: 1,
      prefs,
      lists: [
        { id: 'local', kind: 'local', title: '本地音乐', ids: rows.map((t) => t.id) },
        { id: 'liked', kind: 'collection', title: '我喜欢', ids: dock ? rows.map(t => t.id) : [] },
        ...(dock ? Array.from({ length: 12 }, (_, i) => ({
          id: 'test' + i,
          kind: 'user',
          title: i ? 'Playlist ' + i + ' · ' + '长标题'.repeat(4) : 'Playlist · 日落',
          ids: rows.map(t => t.id)
        })) : [])
      ],
      history: dock ? rows.map(t => t.id) : [],
      historyLegacy: dock ? rows.filter((_, i) => i !== 1).map(t => t.id) : undefined,
      historyLog: dock ? [0, 1].map(i => {
        const { id, title, artist, album, source, duration } = rows[1]
        const started = yesterday.getTime() + i * 120000
        return {
          id, title, artist, album, source, duration, key: 'e' + (i + 1), started,
          updated: started + 90000, position: 90, covered: 90, ms: 90000,
          quality: 'FLAC', origin: 'Playlist', end: 'changed', slots: {}
        }
      }) : undefined,
      favoriteViews: dock ? { song: 'recent' } : undefined,
      jobs: dock ? rows.map((t, i) => ({
        id: (i + 1).toString(16).padStart(64, '0'), state: '已完成', kind: 'music',
        title: t.title, actualSource: t.source, bytes: 9000, total: 9000, fileName: i + '.mp3'
      })) : [],
      queue: rows.map(({ id }, i) => ({ id, key: 'k' + i })),
      current: 'k0',
      data: Object.fromEntries(rows.map((t) => [t.id, t]))
    })
  )
  const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: desktop ? 'visible' : 'hidden' }
  delete env.ELECTRON_RUN_AS_NODE
  const args = [resolve('.'), '--mute-audio', '--disable-audio-output']
  if (desktop === 'wayland' || desktop === 'x11') args.push('--ozone-platform=' + desktop)
  if (!desktop || !interrupt) args.push('--force-device-scale-factor=' + dpi)
  const app = await launchDebugApplication(() => electron.launch({ env, args }))
  try {
    const w = await app.firstWindow()
    const win = await app.browserWindow(w)
    const workArea = await app.evaluate(({ screen }) => screen.getPrimaryDisplay().workAreaSize)
    console.log('Simulated device scale', dpi, 'work area (DIP)', workArea)
    const open = (name) => win.evaluate((b, n) => b.webContents.send('track-tool', n), name)
    const errors = []
    w.on('pageerror', (e) => errors.push(e.message))
    w.on('crash', () => console.error('Renderer crashed during viewport audit'))
    // 桌面冷启动时窗口已创建，主文档可能仍未挂载。先等应用外壳，再按原时限验证导航与尺寸。
    await w.waitForSelector('main')
    w.setDefaultTimeout(5000)
    await app.evaluate(({ ipcMain }) => {
      globalThis.fetch = async (url) => String(url).includes('/releases?')
        ? Response.json([{
            tag_name: 'v1.0.0',
            body: [
              '| Area | Behaviour | Notes | Version |',
              '| --- | --- | --- | --- |',
              '| Songs | ' + 'LongReleaseIdentifier'.repeat(4) + ' | 测试长段说明 | v1.0.0 |',
              '| Album | [Details](https://github.com/AffectionParadise/LightMusic-Next) | Notes | v2 |'
            ].join('\n')
          }])
        : new Response(null, { status: 503 })
      ipcMain.removeHandler('discover')
      ipcMain.handle('discover', () => ({ items: [], songs: [], more: false }))
    })
    const nav = w.locator('.library > aside button.nav:not(.playlist-nav)')
    await nav.first().waitFor()
    if (interrupt) {
      const { exerciseTransitions } = await import('../helpers/viewport-transitions.mjs')
      await exerciseTransitions({ w, win, nav, open, panels, dpi, en: sizes[0][3] === 'en' })
      assert.deepEqual(errors, [])
      return
    }
    const minimum = await win.evaluate(b => b.getMinimumSize())
    for (const [width, height, zoom, language, barLift = 0] of sizes) {
      const bounds = await win.evaluate((b, [x, y, minimum]) => {
        // 复原上一个样本的边界，分别核验每个缩放档位。
        const [minWidth, minHeight] = b.getMinimumSize()
        if (minWidth !== minimum[0] || minHeight !== minimum[1]) b.setMinimumSize(...minimum)
        b.setContentSize(x, y)
        return { outer: b.getSize(), client: b.getContentSize() }
      }, [width, height, minimum])
      // 强制 DPI 下客户区可能比最小外框多出几像素。先核验产品原始外框，再只为此布局样本
      // 按实测差值缩小测试窗口。保持页面缩放和下方视口断言不变，避免漏测最窄的布局。
      if (process.platform === 'win32' && dpi > 1 && width === minimum[0] && height === minimum[1]) {
        assert.ok(Math.abs(bounds.outer[0] - width) < 4 && Math.abs(bounds.outer[1] - height) < 4, JSON.stringify(bounds))
        const dx = bounds.client[0] - width, dy = bounds.client[1] - height
        if ((dx > 0 || dy > 0) && dx <= 5 && dy <= 5) {
          const size = [width - Math.max(0, dx), height - Math.max(0, dy)]
          await win.evaluate((b, size) => {
            b.setMinimumSize(...size)
            b.setContentSize(...size)
          }, size)
          console.log('Minimum viewport', { minimum, ...bounds, size })
        }
      }
      await w.evaluate(
        ([language, barLift]) =>
          window.light.send({
            type: 'settings',
            patch: {
              language,
              barLift,
              appearanceMode: language === 'en' ? 'light' : 'dark'
            }
          }),
        [language, barLift]
      )
      await w.locator(language === 'en' ? 'main.light' : 'main.dark').waitFor()
      // 先等原生尺寸处理应用用户缩放策略，再刻意验证较小的 CSS 视口。
      await w.waitForTimeout(330)
      await win.evaluate((b, zoom) => b.webContents.setZoomFactor(zoom), zoom)
      await w.waitForFunction((n) => Math.abs(devicePixelRatio - n) < 0.02, dpi * zoom)
      const [x, y, ratio] = await w.evaluate(() => [innerWidth, innerHeight, devicePixelRatio])
      const label = [dpi, zoom, x, y, language].join('-')
      const actual = await win.evaluate(b => [b.getContentSize(), b.webContents.getZoomFactor()])
      console.log('Viewport', label, 'DPR', ratio, 'content (DIP), zoom', actual)
      assert.ok(Math.abs(actual[1] - zoom) < 0.01)
      const frame = () =>
        w.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))))
      const audit = async (name, selector) => {
        await frame()
        const area = w.locator(selector).first()
        const problems = await area.evaluate(checkLayout)
        assert.deepEqual(problems, [], label + ' ' + name + ' ' + problems.join(', '))
        await checkFieldInsets(area, label + ' ' + name)
      }
      assert.equal(await nav.count(), 15)
      assert.ok(
        Math.abs(x * zoom - width) < 4 && Math.abs(y * zoom - height) < 4,
        'unexpected native size ' + label
      )
      if (dock) {
        const { checkDock } = await import('../helpers/viewport-dock.mjs')
        const { checkFlyouts } = await import('../helpers/viewport-flyouts.mjs')
        await checkDock(w, nav, frame, rows.length, label, zoom === 1)
        await checkFlyouts({ w, win, nav, frame, open, label, language, resize: zoom === 1 })
        const { checkToolbars } = await import('../helpers/viewport-toolbars.mjs')
        await checkToolbars({ app, w, nav, frame, label })
        if (zoom === 2) await checkReleaseTable(w, open, label)
        if (zoom === 2) await checkCompactDialogs({ app, w, win, open, zoom, label, frame })
        continue
      }
      let i = 0,
        checkedHistory = false
      for (const el of await nav.all()) {
        await el.click()
        await audit('nav' + i++, 'main')
        if (await w.locator('.history-content:visible').count()) {
          checkedHistory = true
          const action = w.locator('.hist-empty button').first()
          await action.waitFor()
          await action.evaluate((el) => el.scrollIntoView({ block: 'center' }))
          await action.click({ trial: true })
        }
      }
      assert.ok(checkedHistory, 'history entry unavailable')
      await nav.first().click()
      for (const name of panels) {
        const selector =
          name === 'commands' ? 'dialog.command-palette[open]' : '.backdrop > [role="dialog"]'
        await open(name)
        const root = w.locator(selector).first()
        await root.waitFor()
        await audit(name, selector)
        if (name === 'sleepTimer') await checkPlaybackLayout(root, 'timer', label + ' standalone')
        if (name === 'info') {
          const panel = root.locator('.track-info')
          assert.equal(await panel.locator('.info-specs dd').count(), 5)
          assert.ok(await panel.evaluate((el) => {
            const cells = el.querySelectorAll('.info-record h3, .info-specs dd, .info-origin button')
            const slider = el.querySelector('.info-sync .lm-slider')
            return el.scrollWidth <= el.clientWidth + 1 && slider.clientWidth >= 80 &&
              [...cells].every(n => n.scrollWidth <= n.clientWidth + 1 && n.scrollHeight <= n.clientHeight + 1)
          }), label + ' track details')
        }
        if (name === 'settings:network' || name === 'effects' || name === 'playbackTools') {
          const tabs = w.locator(
            name === 'effects'
              ? '.studio-tabs button'
              : name === 'playbackTools'
                ? '.playback-tools nav button'
                : '.pref-side button[data-page]'
          )
          for (let j = 0; j < (await tabs.count()); j++) {
            const tab = tabs.nth(j)
            if (!(await tab.isVisible())) continue
            const target = (await tab.getAttribute('data-page')) || j
            await tab.click()
            await audit(name + '-' + target, selector)
            if (name === 'playbackTools') await checkPlaybackLayout(root, await tab.getAttribute('data-value'), label)
            if (name === 'effects') await checkEffectsLayout(root, label + ' ' + target)
            if (name === 'settings:network' && target === 'appearance') {
              const anchors = root.locator('.pref-anchors button')
              // 末端标签可在首屏外，但键盘导航后必须完整进入可见区域。
              for (const [start, key, end] of [
                [anchors.first(), 'End', anchors.last()],
                [anchors.last(), 'Home', anchors.first()]
              ]) {
                await start.press(key)
                await frame()
                assert.ok(await end.evaluate(el => {
                  const rect = el.getBoundingClientRect()
                  const rail = el.parentElement.getBoundingClientRect()
                  return document.activeElement === el && rect.left >= rail.left - 1 && rect.right <= rail.right + 1
                }), label + ' section focus ' + key)
              }
            }
            if (name === 'effects' && target === 'space') {
              const layout = await root.locator('.studio-grid').evaluate(grid => {
                const card = pref => grid.querySelector('[data-pref="' + pref + '"]')
                  .closest('.fx-module').getBoundingClientRect()
                const channels = card('pan'), seat = card('seatMode')
                const gap = parseFloat(getComputedStyle(grid).rowGap)
                return matchMedia('(max-width: 620px)').matches
                  ? Math.abs(seat.top - channels.bottom - gap) <= 1 && Math.abs(seat.left - channels.left) <= 1
                  : seat.left >= channels.right && Math.abs(seat.top - channels.top) <= 1
              })
              assert.ok(layout, label + ' channel and seat cards')
            }
            if (name === 'effects' && target === 'viper') {
              const bar = root.locator('.viper-bar')
              const info = bar.locator('[data-pref=viperEnabled] .setting-info')
              const position = () => info.evaluate(b => {
                const line = b.closest('.setting-line')
                const rect = b.getBoundingClientRect()
                const bounds = line.parentElement.closest('.viper-bar').getBoundingClientRect()
                return [rect.x - bounds.x, rect.y - bounds.y]
              })
              const before = await position()
              await info.click()
              await frame()
              const after = await position()
              assert.ok(before.every((n, k) => Math.abs(n - after[k]) <= 1), label + ' ViPER help moved')
              await info.click()
              await frame()
              const issues = await bar.evaluate(el => {
                const failures = []
                for (const b of el.querySelectorAll('.setting-line, .setting-line label span, .segment-label, .viper-actions, .viper-profiles')) {
                  if (b.scrollWidth > b.clientWidth + 1) failures.push(b.textContent)
                  if (b.matches('.segment-label') && b.offsetHeight > parseFloat(getComputedStyle(b).lineHeight) + 1)
                    failures.push('split ' + b.textContent)
                }
                return failures
              })
              assert.deepEqual(issues, [], label + ' ViPER controls ' + issues)
            }
          }
        }
        if (name === 'sourceChoice') {
          const cancel = root.locator('.source-actions .pill:not(.primary)')
          await cancel.click()
          await w.locator('.info .dialog').waitFor()
        }
        if (name === 'queue') {
          await root.locator('.queue-list .track').first().waitFor()
          const firstRowFits = await root.locator('.queue-entry').first().evaluate((row) => {
            const list = row.closest('.queue-list')
            return row.getBoundingClientRect().bottom <= list.getBoundingClientRect().bottom + 1
          })
          assert.ok(firstRowFits, label + ' first track is clipped by the queue footer')
          const input = root.locator('.queue-bar .filter input')
          await input.click()
          assert.ok(await input.evaluate((el) => document.activeElement === el))
        }
        if (name === 'commands') {
          await root.locator('.command-list [role=option]').first().click({ trial: true })
        }
        await open('')
        await root.waitFor({ state: 'hidden' })
      }
      console.log('Checked', label, i, 'pages', panels.length, 'panels')
    }
    assert.deepEqual(errors, [])
  } finally {
    await app.close()
  }
}

async function checkReleaseTable(w, open, label) {
  await open('settings:about')
  await w.locator('.update-tools button[aria-expanded]').click()
  const table = w.locator('.update-history .release-table')
  await table.waitFor()
  const problems = await table.evaluate((el) => {
    const about = el.closest('.about-music')
    const failures = []
    if (about.scrollWidth > about.clientWidth + 1) failures.push('about card overflows')
    if ([...el.querySelectorAll('td')].some(td => td.offsetWidth > el.clientWidth || td.scrollWidth > td.clientWidth + 1))
      failures.push('unwrapped table cell')
    return failures
  })
  assert.deepEqual(problems, [], label)
  await w.locator('.update-history .release-notes').focus()
  await w.keyboard.press('Tab')
  assert.ok(await table.evaluate(el => el === document.activeElement), label + ' cannot focus wide table')
  await w.keyboard.press('ArrowRight')
  await w.waitForFunction(() => document.querySelector('.release-table').scrollLeft > 0)
  await open('')
  await table.waitFor({ state: 'hidden' })
  console.log('Checked release table and keyboard scrolling', label)
}

function checkLayout(root) {
  const problems = []
  const view = root.getBoundingClientRect()
  if (view.left < -1 || view.right > innerWidth + 1 || view.top < -1 || view.bottom > innerHeight + 1)
    problems.push('outside viewport')
  // 静态导航按不换行宽度比较，独立于工具栏可用空间。自适应行另测折叠行为。
  for (const el of root.querySelectorAll(
    '.pref-anchors, .studio-tabs, .report-tabs, .hist-dates .segments, .playback-tools nav .segments, .viper-nav .segments'
  )) {
    if (!el.checkVisibility({ visibilityProperty: true }) || el.closest('[inert]')) continue
    const width = el.offsetWidth
    const previous = el.style.cssText
    el.style.width = 'max-content'
    el.style.minWidth = '0'
    el.style.flex = 'none'
    const natural = el.offsetWidth
    el.style.cssText = previous
    if (width > natural + 1) problems.push(el.className + ' stretched by ' + (width - natural))
  }
  for (const el of root.querySelectorAll(
    'header .window-controls .btn, .library > aside .nav, .queue-bar .qb-tabs, .music-nav .music-tabs, .source-actions button, .studio-footer button, .recording-picker .source-version, .equalizer .eq-head'
  )) {
    if (!el.checkVisibility({ visibilityProperty: true }) || el.closest('[inert]')) continue
    const r = el.getBoundingClientRect()
    if (r.left < -1 || r.right > innerWidth + 1 || el.scrollWidth > el.clientWidth + 1)
      problems.push(el.className + ' exceeds inline bounds')
  }
  for (const el of root.querySelectorAll(
    '.pref-page, .queue-board .queue-list, .recording-picker, .studio-body, .command-list:not(:empty)'
  )) {
    if (!el.checkVisibility({ visibilityProperty: true }) || el.closest('[inert]')) continue
    if (el.clientHeight < 46)
      problems.push(el.className + ' has no room for a row (' + el.clientHeight + ')')
  }
  for (const el of root.querySelectorAll(
    '.pref-card :is(.folder-path, .style-tune-current, .lm-spinner, .slider-row, .setting-line, .reveal-block)'
  )) {
    if (!el.clientWidth || el.closest('[inert]') || !el.checkVisibility({ visibilityProperty: true }))
      continue
    if (el.scrollWidth > el.clientWidth + 1)
      problems.push(el.className + ' clips its content by ' + (el.scrollWidth - el.clientWidth))
  }
  return problems
}

// 宿主桌面先做真实窗口缩放，再按后端分配分数比例。无桌面参数时保留完整五档回归。
if (interrupt && desktop) {
  const dpi = { mac: 1.5, x11: 1.25, wayland: 1.75 }[desktop]
  assert.ok(dpi, 'unknown desktop ' + desktop)
  await run(dpi, [[1040, 680, 1, desktop === 'x11' ? 'en' : 'zh']])
} else {
  await run(1, [
    [1366, 768, 1, 'zh'],
    [690, 490, 1, 'en'],
    [690, 490, 1.5, 'zh'],
    [690, 490, 2, 'en']
  ])
  await run(1.25, [[1536, 864, 1, 'en']])
  await run(1.5, [[1280, 720, 1.25, 'zh']])
  await run(1.75, [[690, 490, 1, 'en']])
  await run(2, [[1280, 720, 1, 'zh']])
}
if (!interrupt) await run(1.25, [
  [690, 490, 1, 'zh', 96],
  [690, 490, 1.25, 'en', 32],
  [690, 490, 1.5, 'zh'],
  [690, 490, 1.75, 'en', 96],
  [690, 490, 2, 'zh'],
  [690, 490, 2, 'en', 96]
], true)
