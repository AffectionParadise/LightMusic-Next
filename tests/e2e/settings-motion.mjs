import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'

const profile = mkdtempSync(join(tmpdir(), 'lm-settings-motion-'))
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
      reduce: false,
      diskCache: true,
      skipFailed: true,
      transition: 'normal',
      smoothPause: true,
      fadeStop: true,
      miniLyric: true,
      miniHide: true,
      rememberSort: true,
      desktopIndependent: true,
      autoRate: false,
      romaji: true,
      traditionalLyric: false,
      verbatimTimeline: true,
      replay: false,
      smartGain: false,
      miniEdge: 'free',
      volumeMode: 'last',
      rememberLibraryPage: true,
      close: 'ask',
      consoleCapture: false,
      memoryMonitor: false,
      streamCacheLimit: -1,
      followSystemMotion: false
    }
  })
)
const app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
try {
  const w = await app.firstWindow()
  const errors = []
  w.on('pageerror', (err) => errors.push(err.message))
  w.setDefaultTimeout(6500)
  await w.locator('main').waitFor()
  await w.getByRole('button', { name: '设置', exact: true }).click()
  const change = (patch) => w.evaluate((patch) => window.light.send({ type: 'settings', patch }), patch)
  const open = async (tab) => {
    await w.locator('.pref-grid nav [data-page="' + tab + '"]').evaluate((b) => b.click())
    await w.locator('.pref-page[data-page="' + tab + '"]').waitFor()
    await w.waitForTimeout(275)
  }
  const size = async (width, height, zoom) => {
    await app.evaluate(
      ({ BrowserWindow }, [width, height]) => {
        const win = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('#main'))
        win.setContentSize(width, height)
      },
      [width, height]
    )
    await change({ uiZoomEnabled: zoom !== 1, uiZoomStep: Math.round(zoom * 100) })
    await w.waitForTimeout(250)
  }
  // 每对元素描述触发项和依赖设置，分段控件指定双向切换的按钮索引。单项保留自身布局。
  const groups = {
    appearance: [['showMotto']],
    graphics: [['reduceFeedback']],
    search: [['hotSearch']],
    shortcuts: [],
    network: [],
    engine: [],
    about: [],
    playback: [
      ['smoothPause', 'pauseFadeMs'],
      ['fadeStop', 'stopFadeMs'],
      ['replay', 'smartTarget', 1, 0],
      ['transition', 'crossfadeCurve', 2, 0]
    ],
    mini: [
      ['miniLyric', 'miniLyricSize'],
      ['miniHide', 'miniHideDelay'],
      ['miniEdge', 'miniPosition', 1, 0],
      ['islandLyricOnly', 'islandLyricAlign']
    ],
    local: [
      ['rememberSort', 'sort'],
      ['onlineLyrics', 'localLyricsPriority']
    ],
    lyrics: [
      ['romaji', '.reading-editor'],
      ['traditionalLyric', 'script'],
      ['desktopIndependent', 'desktopText'],
      ['deskBackground', 'deskShade', 1, 0]
    ],
    sources: [['skipFailed', 'skipLimit']],
    downloads: [['verbatimTimeline', 'lyricLrcCopy']],
    output: [['autoRate', 'rate']],
    general: [
      ['volumeMode', 'fixedVolume', 1, 0],
      ['rememberLibraryPage', 'fixedPage', 1, 0]
    ],
    themes: [['scene', '.picture-stage', 2, 0], ['source', 'color', 1, 0]],
    desktop: [['close', '.desk-close-hint', 1, 0]],
    storage: [
      ['diskCache', 'streamCacheLimit'],
      ['streamCacheLimit', '.storage-online-limit']
    ],
    connections: [['navidrome', '.cx-body']],
    developer: [
      ['consoleCapture', 'runtimeLogEnabled'],
      ['memoryMonitor', 'memoryInterval']
    ]
  }
  // 逐帧采样实际布局，含已停用的退场阶段。
  async function probe(key, child, index, still) {
    const result = await w.evaluate(
      async ({ key, child, index, still }) => {
        const page = document.querySelector('.pref-page')
        const row =
          page.querySelector('[data-pref="' + key + '"]') ||
          page.querySelector('[data-connection="' + key + '"] .cx-head')
        const find = () =>
          child && page.querySelector(child.startsWith('.') ? child : '[data-pref="' + child + '"]')
        const input =
          index === undefined
            ? row?.querySelector('input[type=checkbox]')
            : row?.querySelectorAll('.segments button')[index]
        if (!input || input.disabled) return { error: 'missing control' }
        if (input.getAttribute('aria-pressed') === 'true') return { error: 'already selected' }
        const frame = () => new Promise((r) => requestAnimationFrame(r))
        const initial = child ? !!find() : input.checked
        const area = page.getBoundingClientRect()
        page.scrollTop += row.getBoundingClientRect().top - area.top - 80
        input.focus({ preventScroll: true })
        await frame()
        await frame()
        const position = input.getBoundingClientRect(),
          width = page.clientWidth,
          start = page.scrollTop,
          extent = page.scrollHeight
        let drift = 0,
          overflow = 0,
          range = 0,
          animated = false,
          blocked = false
        // 新节点出现时上一项可能仍在展开。保留原有观测时限，待高度过渡结束再测下一个开关。
        const resizing = () => page.getAnimations({ subtree: true }).some((a) =>
          a instanceof CSSTransition && a.effect?.target?.matches('.reveal-block') &&
          ['height', 'block-size'].includes(a.transitionProperty)
        )
        const samples = new Set()
        const begin = performance.now()
        input.click()
        do {
          await frame()
          const childNode = find(),
            box = childNode?.closest('.reveal-block[inert]') || childNode?.closest('.reveal-block')
          const rect = input.getBoundingClientRect()
          drift = Math.max(
            drift,
            Math.abs(rect.top - position.top),
            Math.abs(rect.left - position.left),
            Math.abs(page.scrollTop - start),
            Math.abs(page.clientWidth - width)
          )
          overflow = Math.max(overflow, page.scrollWidth - page.clientWidth)
          range = Math.max(range, Math.abs(page.scrollHeight - extent))
          if (box) {
            if (box.inert && box.getAttribute('aria-hidden') === 'true') blocked = true
            if (
              box
                .getAnimations()
                .some(
                  (a) =>
                    a instanceof CSSTransition && ['height', 'block-size'].includes(a.transitionProperty)
                )
            )
              animated = true
            samples.add(Math.round(box.getBoundingClientRect().height))
          }
          if (
            performance.now() - begin > (still ? 90 : 295) &&
            (child ? !!childNode : input.checked) !== initial &&
            !page.querySelector('.reveal-block[inert]') && !resizing()
          )
            break
        } while (performance.now() - begin < 1100)
        return {
          initial,
          final: child ? !!find() : input.checked,
          drift,
          range,
          overflow,
          blocked,
          animated,
          frames: samples.size,
          stale: !!page.querySelector('.reveal-block[inert]'),
          resizing: resizing(),
          focus: document.activeElement === input
        }
      },
      { key, child, index, still }
    )
    return result
  }
  const profiles = [
    [1180, 820, 1, {}],
    [690, 490, 1, {}],
    [900, 640, 1.25, { language: 'en' }],
    [1250, 832, 1.5, { reduceOverlays: true }],
    [960, 670, 0.8, { reduce: true }],
    [1100, 750, 1.25, { reduceSettingsScroll: true }]
  ]
  const quick = !process.argv.includes('--matrix')
  for (const [width, height, zoom, flags] of profiles) {
    if (quick && width !== 690 && width !== 1250) continue
    await change({
      language: 'zh',
      reduce: false,
      reduceOverlays: false,
      reduceSettingsScroll: false,
      ...flags
    })
    await size(width, height, zoom)
    const still = !!(flags.reduce || flags.reduceOverlays)
    const screen = await w.evaluate(() => [innerWidth, innerHeight, devicePixelRatio])
    assert.ok(Math.abs(screen[0] * zoom - width) < 6, 'unexpected zoom ' + screen)
    let checks = 0
    for (const [tab, items] of Object.entries(groups)) {
      await open(tab)
      const layout = await w.evaluate(() => {
        const pane = document.querySelector('.pref-page')
        return Math.max(
          ...[pane, ...pane.querySelectorAll('.pref-card')].map((e) => e.scrollWidth - e.clientWidth)
        )
      })
      assert.ok(layout <= 1, tab + ' overflow ' + layout)
      for (const [key, child, a, b] of items) {
        for (const index of [a, b]) {
          const result = await probe(key, child, index, still)
          const message = [width, zoom, tab, key, JSON.stringify(result)].join(' ')
          assert.ok(!result.error && !result.stale && !result.resizing && result.focus, message)
          assert.notEqual(result.initial, result.final, message)
          assert.ok(result.drift <= 1.2 && result.overflow <= 1, message)
          assert.equal(result.animated, !!child && !still, message)
          if (child && !still) {
            assert.ok(result.frames > 1, message)
            if (result.initial) assert.ok(result.blocked, message)
          }
          // 较短的末尾卡片可放入视口。折叠时 scrollHeight 不应只缩小一帧又恢复。
          if (width === 1180 && ['autoRate', 'skipFailed', 'verbatimTimeline'].includes(key))
            assert.ok(result.range <= 1, message)
          checks++
        }
      }
    }
    console.log('PASS', screen, flags, checks, 'changes')
  }
  // 验证真实指针和键盘激活，不能仅用程序改状态。
  await change({ language: 'zh', reduce: false, reduceOverlays: false, reduceSettingsScroll: false })
  await size(1180, 820, 1)
  await open('downloads')
  const page = w.locator('.pref-page')
  const timing = page.locator('[data-pref=verbatimTimeline] input')
  const copy = page.locator('[data-pref=lyricLrcCopy]')
  await page.evaluate((el) => {
    el.scrollTop = el.scrollHeight
  })
  const top = await timing.evaluate((el) => el.getBoundingClientRect().top)
  await timing.click()
  await copy.waitFor({ state: 'detached' })
  assert.ok(Math.abs((await timing.evaluate((el) => el.getBoundingClientRect().top)) - top) <= 1)
  await w.keyboard.press('Space')
  await copy.waitFor()
  await w.waitForTimeout(280)

  // 中断过渡并反向，再在下次退场期间切换标签。
  await open('playback')
  const pause = page.locator('[data-pref=smoothPause] input')
  const fade = page.locator('[data-pref=pauseFadeMs]')
  await pause.click()
  await page.locator('.reveal-block[inert] [data-pref=pauseFadeMs]').waitFor({ state: 'attached' })
  await w.keyboard.press('Space')
  await w.waitForTimeout(320)
  assert.equal(await fade.count(), 1)
  assert.equal(await page.locator('[inert]').count(), 0)
  await pause.click()
  await open('lyrics')
  await open('playback')
  assert.equal(await fade.count(), 0)
  assert.equal(await page.locator('[inert]').count(), 0)

  await open('lyrics')
  const independent = page.locator('[data-pref=desktopIndependent] input')
  await page.evaluate((el) => {
    el.scrollTop = el.scrollHeight
  })
  const start = await page.evaluate((el) => el.scrollTop)
  await independent.evaluate((el) => el.click())
  await page.locator('[data-pref=desktopText]').waitFor({ state: 'detached' })
  assert.ok(Math.abs((await page.evaluate((el) => el.scrollTop)) - start) <= 1)
  await page.evaluate((el) => {
    el.scrollTop = 0
  })
  await w.waitForFunction(
    () => !document.querySelector('.pref-page').style.getPropertyValue('--held-offset')
  )
  assert.ok(await page.evaluate((el, previous) => el.scrollHeight - el.clientHeight < previous - 20, start))
  console.log('PASS pointer, keyboard, reversal, tab changes and releasing the bottom scroll range')

  assert.deepEqual(errors, [])
} finally {
  await app.close()
  rmSync(profile, { recursive: true, force: true, maxRetries: 4 })
}
