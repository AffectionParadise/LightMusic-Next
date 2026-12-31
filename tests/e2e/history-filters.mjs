// 桌面客户端构建后运行，不登录、不用真实曲库、不输出音频。
import { _electron as electron } from 'playwright'
import assert from 'node:assert/strict'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'

const profile = mkdtempDisposableSync(join(tmpdir(), 'lm-history-motion-'))
const scale = process.env.LIGHTMUSIC_TEST_SCALE || '1'
const env = { ...process.env, LIGHTMUSIC_TEST_WINDOWS: 'hidden', LIGHTMUSIC_PROFILE: profile.path }
delete env.ELECTRON_RUN_AS_NODE
const tracks = Array.from({ length: 168 }, (_, i) => ({
  id: 'h' + i,
  title: 'Track ' + i,
  artist: 'Test',
  album: '',
  duration: 240,
  format: 'WAV',
  path: join(profile.path, i + '.wav')
}))
const ids = tracks.map((t) => t.id)
const end = Date.now() - 600000
const historyLog = Array.from({ length: 200 }, (_, i) => {
  const { id, title, artist, duration } = tracks[i % tracks.length]
  const started = end - (200 - i) * 300000
  return {
    id,
    title,
    artist,
    duration,
    started,
    updated: started + 90000,
    ms: 90000,
    position: 90,
    covered: 90,
    key: 'e' + (i + 1),
    album: '',
    source: '',
    quality: 'WAV',
    origin: 'Local',
    end: 'changed',
    slots: {}
  }
})
writeFileSync(
  join(profile.path, 'library.json'),
  JSON.stringify({
    version: 1,
    queue: [{ id: 'h2', key: 'now' }],
    current: 'now',
    history: ids,
    historyLog,
    historyLegacy: [],
    data: Object.fromEntries(tracks.map((t) => [t.id, t])),
    lists: [
      { id: 'local', kind: 'local', title: '本地音乐', ids },
      { id: 'liked', kind: 'collection', title: '我的收藏', ids: [] }
    ],
    prefs: { language: 'zh', reduce: false }
  })
)
const app = await electron.launch({
  env,
  args: [resolve('.'), '--mute-audio', '--disable-audio-output', '--force-device-scale-factor=' + scale]
})
try {
  const w = await app.firstWindow()
  const win = await app.browserWindow(w)
  const errors = []
  w.on('pageerror', (e) => errors.push(e.message))
  w.setDefaultTimeout(8000)
  await w.getByRole('button', { name: '播放历史', exact: true }).first().click()
  await w.locator('.hist-body:not([inert]) .hist-row').first().waitFor()
  const toggle = w.locator('.hist-filter-button')
  const send = (patch) => w.evaluate((patch) => window.light.send({ type: 'settings', patch }), patch)
  const resize = async (width, height) => {
    await win.evaluate((b, [x, y]) => b.setContentSize(x, y), [width, height])
    await w.waitForTimeout(350)
  }
  const capture = () =>
    w.evaluate(async () => {
      const el = (s) => document.querySelector('.hist-' + s)
      const rect = (s) => el(s).getBoundingClientRect()
      const header = el('header'),
        scroll = el('scroll'),
        button = el('filter-button')
      header.scrollTop = 0
      scroll.scrollTop = 800
      button.focus({ preventScroll: true })
      const read = () => ({
        width: header.clientWidth,
        x: rect('search').x,
        y: rect('filter-button').top,
        top: rect('scroll').top,
        h: rect('overview').height,
        panel: el('options')?.parentElement.getBoundingClientRect().height || 0,
        alpha: Number(getComputedStyle(el('report-alt')).opacity),
        offset: scroll.scrollTop,
        overflow: header.scrollHeight - header.clientHeight,
        extra: header.scrollWidth - header.clientWidth,
        head: header.scrollTop
      })
      const frames = [read()]
      button.click()
      const start = performance.now()
      do {
        await new Promise(requestAnimationFrame)
        frames.push(read())
      } while (performance.now() - start < 350)
      return frames
    })
  const range = (a) => Math.max(...a) - Math.min(...a)
  const sample = async (label) => {
    const open = await capture(),
      close = await capture()
    const frames = [...open, ...close]
    const brief = [
      label,
      'scale',
      scale,
      'search drift',
      range(frames.map((f) => f.x)),
      'width drift',
      range(frames.map((f) => f.width)),
      'max overflow',
      Math.max(...frames.map((f) => f.overflow))
    ]
    console.log(...brief)
    assert.ok(range(frames.map((f) => f.x)) <= 1, 'horizontal shift')
    assert.equal(range(frames.map((f) => f.width)), 0, 'gutter changed')
    assert.ok(
      frames.every((f) => f.extra <= 1 && f.head <= 1),
      'header overflow or anchoring'
    )
    assert.ok(range(frames.map((f) => f.offset)) <= 1, 'list lost its place')
    for (const points of [open, close]) {
      const first = points[0],
        last = points.at(-1)
      for (const key of ['y', 'top', 'overflow', 'panel', 'h']) {
        const lo = Math.min(first[key], last[key]),
          hi = Math.max(first[key], last[key])
        assert.ok(
          points.every((f) => f[key] >= lo - 1 && f[key] <= hi + 1),
          label + ' overshoot ' + key
        )
      }
      assert.ok(
        points.some((f) => f.panel > 1 && f.panel < Math.max(first.panel, last.panel) - 1),
        'no panel transition'
      )
      if (Math.abs(last.h - first.h) > 10) {
        assert.ok(
          points.some((f) => f.h > 1 && f.h < Math.max(first.h, last.h) - 1),
          'no overview transition'
        )
        assert.ok(
          points.some((f) => f.alpha > 0 && f.alpha < 1),
          'no report transition'
        )
      }
    }
    assert.ok(Math.abs(close.at(-1).top - open[0].top) <= 1)
    assert.equal(await w.locator('.hist-options').count(), 0)
  }
  const periodTest = async () => {
    await toggle.click()
    await w.waitForTimeout(300)
    for (const date of ['month', 'all']) {
      const frames = await w.locator('.hist-options').evaluate(async (n, date) => {
        const read = () => {
          const pane = n.querySelector('.report-step')
          const group = n.querySelector('.report-range')
          const tabs = n.querySelector('.report-tabs')
          return [
            pane?.getBoundingClientRect().width ?? 0,
            pane?.getBoundingClientRect().height ?? 0,
            tabs.clientHeight,
            group.scrollWidth - group.clientWidth,
            group.clientHeight
          ]
        }
        const out = [read()]
        n.querySelector('[data-range="' + date + '"]').click()
        const t = performance.now()
        do {
          await new Promise(requestAnimationFrame)
          out.push(read())
        } while (performance.now() - t < 340)
        return out
      }, date)
      console.log(date, frames[0], frames.at(-1))
      const index = frames[0][4] === frames.at(-1)[4] ? 0 : 1
      const max = Math.max(frames[0][index], frames.at(-1)[index])
      assert.ok(
        frames.some((f) => f[index] > 1 && f[index] < max - 1),
        'no date transition'
      )
      assert.ok(
        frames.every((f) => f[3] <= 1),
        'date overflow'
      )
      assert.ok(range(frames.map((f) => f[2])) <= 1, 'tabs wrapped')
    }
    await toggle.click()
    await w.locator('.hist-options').waitFor({ state: 'detached' })
  }
  const selection = async () => {
    const locate = await w.locator('.hist-locate').boundingBox()
    const all = await w.locator('.hist-check').boundingBox()
    const gap = all.x - locate.x - locate.width
    assert.ok(gap >= 3 && gap <= 5, 'locate / select all gap ' + gap)
    return [locate.x, all.x, (await w.locator('.hist-play').boundingBox()).x]
  }
  const checkActions = async () => {
    const issues = await w.locator('.hist-header').evaluate(header => {
      const problems = []
      const rect = name => header.querySelector('.hist-' + name)?.getBoundingClientRect()
      const tabs = rect('tabs')
      for (const node of header.querySelectorAll('.hist-tabs button:not([data-hidden])')) {
        if (node.getBoundingClientRect().right > tabs.right || node.scrollWidth > node.clientWidth + 1)
          problems.push('clipped tab ' + node.textContent)
      }
      const keys = ['pick', 'play', 'sort', 'filter-button', 'report', 'count', 'grouping', 'merge']
      const controls = keys.filter(key => rect(key)?.width)
      for (const [i, key] of controls.entries()) {
        const box = rect(key)
        const el = header.querySelector('.hist-' + key)
        if (el.scrollWidth > el.clientWidth + 1 || box.right > header.getBoundingClientRect().right)
          problems.push('clipped ' + key)
        if (Math.abs(box.height - rect('play').height) > 1) problems.push('uneven height ' + key)
        for (const other of controls.slice(i + 1)) {
          const b = rect(other)
          if (box.top < b.bottom && box.bottom > b.top && box.left < b.right + 3 && box.right + 3 > b.left)
            problems.push('crowded ' + key + ' / ' + other)
        }
      }
      const stacked = getComputedStyle(header).display === 'grid'
      if (stacked) {
        if (Math.abs(rect('play').y - rect('filter-button').y) > 1) problems.push('split compact toolbar')
      } else {
        if (Math.abs(rect('play').x - rect('filter-button').x) > 1) problems.push('misaligned actions')
        if (rect('sort') && Math.abs(rect('pick').x - rect('sort').x) > 1) problems.push('sort column')
      }
      return problems
    })
    assert.deepEqual(issues, [])
  }
  const toolbar = async () => {
    const boxes = await w.locator('.hist-view-tools button').evaluateAll((buttons) => buttons.map((el) => {
      const { left, right, top } = el.getBoundingClientRect()
      return { left, right, top, extra: el.scrollWidth - el.clientWidth }
    }))
    assert.equal(boxes.length, 3)
    assert.ok(await w.locator('.hist-merge-check').evaluate((mark) => {
      const bounds = mark.getBoundingClientRect()
      const icon = mark.querySelector('svg').getBoundingClientRect()
      return icon.left >= bounds.left && icon.right <= bounds.right &&
        icon.top >= bounds.top && icon.bottom <= bounds.bottom
    }), 'merge check must fit its circle')
    assert.ok(boxes.every((b, i) => b.extra <= 1 && Math.abs(b.top - boxes[0].top) <= 1 &&
      (!i || b.left - boxes[i - 1].right >= 4)), JSON.stringify(boxes))
    assert.ok(await w.locator('.hist-header').evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
    return boxes.map((b) => b.left)
  }
  await resize(1320, 850)
  await checkActions()
  const sort = w.locator('.hist-sort select')
  await sort.selectOption('time')
  assert.equal(await w.locator('.hist-sort').getAttribute('data-active'), 'true')
  await checkActions()
  await sort.selectOption('latest')
  assert.equal(await w.locator('.hist-sort').getAttribute('data-active'), 'false')
  await sample('recent')
  await periodTest()
  const initial = await selection()
  await w.locator('.hist-selection button:has([data-icon="selectAll"])').click()
  await w.locator('.hist-batch').waitFor()
  await w.waitForTimeout(380)
  assert.deepEqual(await selection(), initial)
  await checkActions()
  const count = w.locator('.hist-count')
  await count.press('ArrowDown')
  await w.getByRole('menu', { name: '播放历史操作' }).waitFor()
  assert.equal(await count.getAttribute('aria-expanded'), 'true')
  await w.keyboard.press('Escape')
  await w.locator('.popup-menu').waitFor({ state: 'detached' })
  assert.ok(await count.evaluate(el => document.activeElement === el))
  await sample('selection')
  await count.focus()
  await w.keyboard.press('Escape')
  await count.waitFor({ state: 'detached' })
  assert.ok(await w.locator('.hist-check').evaluate(el => el === document.activeElement))
  await w.locator('.hist-tabs button').nth(1).click()
  await w.locator('.hist-day').first().waitFor()
  const grouping = w.locator('.hist-grouping')
  const mode = await toolbar()
  assert.equal(await grouping.innerText(), '按日期')
  await grouping.press('Enter')
  assert.equal(await grouping.innerText(), '按片段')
  assert.deepEqual(await toolbar(), mode)
  await grouping.click()
  await resize(1000, 710)
  await checkActions()
  await sample('timeline')
  await send({ language: 'en' })
  await resize(1220, 810)
  const english = await toolbar()
  await grouping.click()
  assert.deepEqual(await toolbar(), english)
  assert.ok(await w.locator('.hist-dates .segment-nav').evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
  await resize(850, 610)
  await checkActions()
  await sample('English')
  await periodTest()
  // 分段栏开始平滑翻页时立即反向，不能同时滚动外层。抵达左端后再滚才交还纵向列表。
  await resize(690, 490)
  const zoom = await win.evaluate(b => b.webContents.getZoomFactor())
  await win.evaluate(b => b.webContents.setZoomFactor(1.75))
  await w.waitForTimeout(350)
  await toggle.click()
  await w.waitForTimeout(330)
  const rail = w.locator('.hist-dates .segment-viewport')
  await rail.evaluate(el => {
    el.scrollIntoView({ block: 'center', behavior: 'instant' })
    el.scrollTo({ left: 0, behavior: 'instant' })
  })
  await rail.hover()
  const position = () => rail.evaluate(el => {
    const header = el.closest('.hist-header')
    const outer = header.scrollHeight > header.clientHeight + 1 ? header : el.closest('.hist-page')
    return {
      x: el.scrollLeft, end: el.scrollWidth - el.clientWidth, y: outer.scrollTop,
      pressed: el.querySelector('[aria-pressed=true]')?.textContent, hover: el.matches(':hover')
    }
  })
  const before = await position()
  assert.ok(before.hover && before.end > 1 && before.y > 1, JSON.stringify(before))
  await w.mouse.wheel(0, 120)
  await w.mouse.wheel(0, -120)
  await w.waitForTimeout(450)
  const back = await position()
  assert.ok(back.x < 1 && Math.abs(back.y - before.y) < 1 && back.hover, JSON.stringify({ before, back }))
  assert.equal(back.pressed, before.pressed)
  await w.mouse.wheel(0, -100)
  await w.waitForTimeout(360)
  assert.ok((await position()).y < before.y - 1)
  await toggle.click()
  await w.locator('.hist-options').waitFor({ state: 'detached' })
  await win.evaluate((b, factor) => b.webContents.setZoomFactor(factor), zoom)
  console.log('PASS history rail immediate wheel reversal and edge handoff', before, back)
  await resize(760, 550)
  await checkActions()
  await w.locator('.hist-check').click()
  await w.locator('.hist-count').waitFor()
  await w.waitForTimeout(350)
  await checkActions()
  // 只约束容器宽度，保留真实选区、滚动条和计数动效。跨过分行断点后两组按钮不能互相挤压。
  const toolbarErrors = await w.locator('.history-content').evaluate(async container => {
    const previous = container.style.cssText
    const errors = []
    try {
      for (const width of [656, 551, 520, 519, 470, 320, 300, 470, 520]) {
        container.style.width = width + 'px'
        container.style.flex = 'none'
        await new Promise(requestAnimationFrame)
        const header = container.querySelector('.hist-header')
        const filter = header.querySelector('.hist-filter-button').getBoundingClientRect()
        const count = header.querySelector('.hist-count').getBoundingClientRect()
        const outer = container.getBoundingClientRect().width
        if (Math.abs(outer - width) > 1 || header.scrollWidth > header.clientWidth + 1 ||
            !count.width || !filter.width ||
            (count.top < filter.bottom && count.bottom > filter.top && count.left < filter.right + 3))
          errors.push({ width, outer, client: container.clientWidth, header: header.clientWidth,
            scroll: header.scrollWidth, filter: [filter.right, filter.bottom], count: [count.left, count.top] })
      }
    } finally {
      container.style.cssText = previous
    }
    return errors
  })
  assert.deepEqual(toolbarErrors, [])
  await w.locator('.hist-check').click()
  await w.locator('.hist-count').waitFor({ state: 'detached' })
  await toolbar()
  await sample('compact')
  await toggle.click()
  const last = w.locator('.hist-fields select').last()
  await last.focus()
  await w.waitForTimeout(310)
  await last.scrollIntoViewIfNeeded()
  assert.ok(
    await last.evaluate(
      (n) =>
        n.getBoundingClientRect().bottom <= n.closest('.hist-header').getBoundingClientRect().bottom + 1
    )
  )
  await w.keyboard.press('Escape')
  await w.locator('.hist-options').waitFor({ state: 'detached' })
  assert.ok(await toggle.evaluate((b) => document.activeElement === b))
  await resize(1130, 770)
  await toggle.evaluate(async (b) => {
    for (let i = 0; i < 8; i++) {
      b.click()
      await new Promise((r) => setTimeout(r, 38))
    }
  })
  await w.waitForTimeout(320)
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false')
  assert.equal(await w.locator('.hist-options').count(), 0)
  assert.equal(await w.locator('.hist-overview[inert]').count(), 0)
  await toggle.click()
  const quick = w.locator('.hist-quick button').nth(1)
  const beforeFilters = await toolbar()
  await quick.click()
  await w.locator('.hist-chips').waitFor()
  assert.equal(await toggle.locator('.hist-filter-count').innerText(), '1')
  assert.deepEqual(await toolbar(), beforeFilters)
  await quick.click()
  await w.locator('.hist-chips').waitFor({ state: 'detached' })
  await toggle.click()
  await w.locator('.hist-options').waitFor({ state: 'detached' })
  await send({ historyReports: false })
  await w.locator('.hist-notice').waitFor()
  await w.waitForTimeout(300)
  await sample('notice')
  await send({ historyReports: true })
  await w.emulateMedia({ reducedMotion: 'reduce' })
  await w.locator('.hist-page[data-reduce=true]').waitFor()
  for (const open of [true, false]) {
    await toggle.press('Enter')
    assert.equal(await toggle.getAttribute('aria-expanded'), String(open))
    assert.equal(await w.locator('.hist-options').count(), Number(open))
    assert.equal(
      await w
        .locator('.hist-header')
        .evaluate(
          (h) => h.getAnimations({ subtree: true }).filter((a) => a instanceof CSSTransition).length
        ),
      0
    )
  }
  assert.deepEqual(errors, [])
  console.log('PASS history filter geometry, selection, rapid reversal, focus and reduced motion', scale)
} finally {
  await app.close()
  profile.remove()
}
