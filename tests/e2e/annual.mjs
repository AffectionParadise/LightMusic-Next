import { cardMaterials } from '../../src/shared/appearance.ts'
import { listeningLibrary } from '../helpers/listening-library.mjs'
import { _electron as electron } from 'playwright'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
  rmSync,
  copyFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import assert from 'node:assert/strict'
import { answerPrompt } from '../helpers/decision.mjs'
import { sampleOverlay } from './overlay-matrix.mjs'

const dir = mkdtempSync(join(tmpdir(), 'lm-annual-'))
const output = resolve('.scratch/runs/annual')
mkdirSync(output, { recursive: true })
const env = { ...process.env, LIGHTMUSIC_PROFILE: dir }
delete env.ELECTRON_RUN_AS_NODE
const year = new Date().getFullYear()
const { tracks, ids, lists } = listeningLibrary(dir)
const listening = tracks.map(({ id, title, artist }, i) => {
  const slots = {}
  for (let month = 0; month < 12; month++) {
    for (let d = 1; d <= [13, 15, 22, 11, 18, 20, 23, 27, 16, 20, 24, 12][month]; d++) {
      const period = [3, 3, 1, 2, 0, 1, 3, 2, 3][(month + i + d) % 9]
      const k = (Date.UTC(year, month, d) / 86400000) * 4 + period
      if ((d + month) % 5 === 1 && i > 0) continue
      slots[k] = Math.round(
        (11 - i) * [48, 54, 63, 58, 48, 65, 49, 82, 45, 61, 60, 54][month] * 1000 * (d % 3 === 0 ? 1.1 : 1)
      )
    }
  }
  if (!i) slots[(Date.UTC(year - 1, 0, 9) / 86400000) * 4] = 345000
  return { id, title, artist, slots }
})
writeFileSync(
  join(dir, 'library.json'),
  JSON.stringify({
    version: 1,
    lists,
    history: ids,
    listening,
    data: Object.fromEntries(tracks.map((t) => [t.id, t])),
    prefs: { language: 'zh', rememberLibraryPage: true }
  })
)
const launch = () => electron.launch({ env, args: [resolve('.'), '--mute-audio'] })
// 即使慢速测试机仍在等待导航点击返回，也要捕获入场首帧，保持故事时钟不变。
async function holdEntrance(w, name) {
  await w.evaluate(key => {
    function start(e) {
      if (e.animationName !== key) return
      document.removeEventListener('animationstart', start, true)
      for (const a of e.target.getAnimations({ subtree: true }))
        if (a.effect.getTiming().iterations !== Infinity) a.pause()
    }
    document.addEventListener('animationstart', start, true)
  }, name)
}

async function checkJacket(w) {
  const art = w.locator('.annual-artwork')
  await w.waitForFunction(() => document.querySelector('.annual-artwork')?.getAnimations()[0]?.playState === 'paused')
  const frames = await art.evaluate(el => {
    const disc = el.querySelector('.annual-vinyl')
    const face = el.querySelector('.annual-jacket')
    const animations = el.getAnimations({ subtree: true })
    const read = time => {
      for (const a of animations) a.currentTime = time
      const x = new DOMMatrix(getComputedStyle(disc).transform).m41
      return { x, opacity: Number(getComputedStyle(el).opacity), front: Number(getComputedStyle(face).zIndex) }
    }
    const states = [read(0), read(290)]
    for (const a of animations) a.finish()
    return [...states, { x: new DOMMatrix(getComputedStyle(disc).transform).m41 }]
  })
  const [start, middle, end] = frames
  assert.ok(start.opacity < middle.opacity && middle.front > 0, 'sleeve stays above the moving record')
  assert.ok(start.x < middle.x && middle.x < end.x, 'record slides out')
  assert.equal(end.x, 0)
  await w.locator('.annual-artwork[data-enter]').waitFor({ state: 'detached' })
  // 对照同一时间点，核对收回轨迹和中途点回报告的衔接。
  const turn = await w.getByRole('button', { name: '本地音乐', exact: true }).evaluate(local => {
    const report = document.querySelector('.nav[aria-current=page]')
    const page = document.querySelector('.annual')
    const art = page.querySelector('.annual-artwork')
    const disc = art.querySelector('.annual-vinyl')
    const read = () => new DOMMatrix(getComputedStyle(disc).transform).m41
    local.click()
    const reverse = art.getAnimations({ subtree: true })
    reverse.forEach(a => { a.pause(); a.currentTime = 290 })
    const result = { x: read(), inert: page.inert, reverse: reverse.map(a => a.playbackRate) }
    report.click()
    return { ...result, resumed: read(), active: !page.inert && !page.hasAttribute('aria-hidden') }
  })
  assert.ok(turn.inert && turn.active && turn.reverse.length >= 2 && turn.reverse.every(n => n < 0))
  assert.equal(turn.x, middle.x)
  assert.equal(turn.resumed, turn.x)
  await w.locator('.annual-artwork[data-enter]').waitFor({ state: 'detached' })
}

async function checkOrbit(w) {
  const orbit = w.locator('.year-story[open] .story-orbit')
  await w.waitForFunction(() => document.querySelector('.year-story[open] .story-orbit')?.getAnimations()[0]?.playState === 'paused')
  const frames = await orbit.evaluate(el => {
    const days = el.querySelector('.orbit-days')
    const pane = el.closest('.story-viewport')
    const entry = el.getAnimations({ subtree: true }).filter(a => a.effect.getTiming().iterations !== Infinity)
    const read = time => {
      for (const a of entry) a.currentTime = time
      return { arc: parseFloat(getComputedStyle(days).getPropertyValue('--story-arc')), height: pane.scrollHeight }
    }
    const angles = [read(0), read(500)]
    for (const a of entry) a.play()
    return angles
  })
  assert.ok(frames[0].arc <= 0 && frames[1].arc > 0 && frames[1].arc < 360)
  assert.equal(frames[0].height, frames[1].height)
  await w.locator('.year-story[open] .story-orbit[data-enter]').waitFor({ state: 'detached' })
  assert.equal(await orbit.locator('.orbit-days').evaluate(el => getComputedStyle(el).maskImage), 'none')
  const visible = await orbit.evaluate(el => {
    const pane = el.closest('.story-viewport')
    const days = el.querySelector('.orbit-days').getBoundingClientRect()
    const parent = el.getBoundingClientRect()
    const view = pane.getBoundingClientRect()
    // 刻度应画出唱片的正方形范围，旋转中的透明四角不能撑出滚动条。
    const spin = el.querySelector('canvas').getAnimations()[0]
    const old = spin.currentTime
    const sizes = [0, 3000, 6000].map(t => {
      spin.currentTime = t
      return [pane.scrollWidth - pane.clientWidth, pane.scrollHeight - pane.clientHeight]
    })
    spin.currentTime = old
    return getComputedStyle(el).overflow === 'visible' && days.top < parent.top && days.bottom > parent.bottom &&
      days.top >= view.top && days.bottom <= view.bottom && sizes.every(([x, y]) => x <= 1 && y <= 1)
  })
  assert.ok(visible, '唱片旋转时外圈刻度完整且无多余滚动条')
  assert.equal(await orbit.locator('canvas').evaluate(el => el.getAnimations()[0].playState), 'paused')
}

// 在刻度展开途中关闭并立即重开。不可交互的退场层必须保留当时的刻度和唱片像素。
async function checkStoryExit(w) {
  await holdEntrance(w, 'story-orbit-open')
  await w.locator('.annual-begin').click()
  await w.waitForFunction(() => document.querySelector('.year-story[open] .story-orbit')?.getAnimations()[0]?.playState === 'paused')
  const result = await w.locator('.year-story[open] .story-orbit').evaluate(async orbit => {
    for (const a of orbit.getAnimations({ subtree: true })) {
      a.pause()
      a.currentTime = 340
    }
    const sample = root => {
      const canvas = root.querySelector('canvas')
      return [
        canvas.getContext('2d').getImageData(canvas.width / 2, canvas.height / 2, 1, 1).data[3],
        getComputedStyle(canvas).transform,
        getComputedStyle(root.querySelector('.orbit-days')).maskImage
      ]
    }
    const before = sample(orbit)
    orbit.closest('dialog').querySelector('.story-close').click()
    await Promise.resolve()
    const exit = document.querySelector('[data-surface-exit] .story-orbit')
    const after = sample(exit)
    const rates = exit.getAnimations({ subtree: true }).map(a => a.playbackRate)
    const shell = exit.closest('[data-surface-exit]')
    const delay = shell.getAnimations()[0].effect.getTiming().delay
    const inert = shell.inert
    document.querySelector('.annual-begin').click()
    await Promise.resolve()
    return { before, after, inert, rates, delay, resumed: sample(document.querySelector('.year-story[open] .story-orbit')) }
  })
  assert.equal(result.before[0], 255)
  assert.notEqual(result.before[2], 'none')
  assert.deepEqual(result.after, result.before)
  assert.deepEqual(result.resumed, result.before)
  assert.ok(result.rates.length >= 4 && result.rates.every(rate => rate < 0))
  assert.ok(result.delay >= 340 / Math.abs(result.rates[0]), 'cover behind the story stays hidden during rewind')
  assert.ok(result.inert)
  await w.locator('.year-story[open] .story-orbit').waitFor()
  assert.equal(await w.locator('[data-surface-exit] .story-orbit').count(), 0)
  await w.keyboard.press('ArrowRight')
  await w.locator('.year-story[open][data-page="1"]').waitFor()
  await w.keyboard.press('ArrowLeft')
  await w.locator('.year-story[open][data-page="0"]').waitFor()
  assert.equal(await w.locator('.story-orbit[data-enter]').count(), 0, 'short turn on chapter return')
  // 连点不同章节后折返，不应重挂原章、遗留退场层或从头计时。
  await w.locator('.story-viewport').evaluate(el => Promise.allSettled(el.getAnimations({ subtree: true })
    .filter(a => a instanceof CSSTransition).map(a => a.finished)))
  const rapid = await w.locator('.year-story[open]').evaluate(async el => {
    const pane = el.querySelector('.story-viewport')
    const steps = el.querySelectorAll('.story-steps button')
    const clock = el.querySelector('[aria-current=step] i')
    const chapters = []
    for (const n of [2, 4, 1, 0]) {
      steps[n].click()
      await Promise.resolve()
      chapters.push([el.dataset.page, pane.inert])
    }
    return { chapters, same: el.querySelector('.story-viewport') === pane && el.contains(clock) }
  })
  assert.deepEqual(rapid.chapters, [['0', true], ['0', true], ['0', true], ['0', false]])
  assert.ok(rapid.same)
  await w.keyboard.press('Escape')
  await w.locator('.year-story').waitFor({ state: 'detached' })
  assert.ok(await w.locator('.annual-begin').evaluate(el => el === document.activeElement))
}

let app = await launch()
const errors = []
async function mainWindow() {
  const page = await app.firstWindow()
  page.setDefaultTimeout(12000)
  page.on('pageerror', (e) => errors.push(e.message))
  await page.waitForSelector('main')
  return page
}
let finished = false
try {
  let w = await mainWindow()
  const size = async (width, height) =>
    app.evaluate(
      ({ BrowserWindow }, [x, y]) =>
        BrowserWindow.getAllWindows()
          .find((b) => b.webContents.getURL().includes('index.html'))
          .setSize(x, y),
      [width, height]
    )
  const send = (c) => w.evaluate((c) => window.light.send(c), c)
  const data = () => w.evaluate((y) => window.light.listeningReport(y), year)
  const screenshot = async (name) => {
    await w.waitForTimeout(750)
    await w.screenshot({ path: join(output, name + '.png') })
    const overflow = await w
      .locator(
        '.report-insights,.insight-summary,.annual,.annual-head,.annual-panels,.annual-heading,.annual-trends,.annual-top,.annual-hero .annual-facts,.report-range,.report-pager,.date-picker,.date-inputs,.date-pages,.date-footer,.report-weekdays'
      )
      .evaluateAll((nodes) =>
        nodes.filter((n) => n.scrollWidth > n.clientWidth + 1).map((n) => n.className)
      )
    assert.deepEqual(overflow, [])
    const overlap = await w.locator('.annual-hero').evaluate(hero => {
      const art = hero.querySelector('canvas').getBoundingClientRect()
      return [...hero.querySelectorAll('.annual-imprint,.annual-total,.annual-blank strong')]
        .filter(el => el.getBoundingClientRect().right > art.left + 0.5)
        .map(el => el.className || el.tagName)
    })
    assert.deepEqual(overlap, [], name + ' · keep the report heading clear of the sleeve')
  }
  await size(1280, 900)
  await w.emulateMedia({ reducedMotion: 'no-preference' })
  await holdEntrance(w, 'annual-set-down')
  await w.getByRole('button', { name: '听歌报告', exact: true }).click()
  await w.locator('.annual-total').waitFor()
  await checkJacket(w)
  const original = await data()
  await send({ type: 'settings', patch: { annualTabEnabled: false } })
  const reportTab = w.getByRole('button', { name: '听歌报告', exact: true })
  await reportTab.waitFor({ state: 'detached' })
  await w.locator('.annual-total').waitFor({ state: 'visible' })
  await w.getByRole('button', { name: '返回播放历史' }).waitFor()
  assert.equal((await data()).count, original.count)
  await send({ type: 'settings', patch: { annualTabEnabled: true } })
  await reportTab.click()
  await w.locator('.annual-total').waitFor()
  assert.equal(original.count, 10)
  assert.equal(original.streak, 27)
  await screenshot('annual')
  const panels = w.locator('.report-insights,.annual-trends,.annual-top,.report-panel')
  const chart = w.locator('.annual-chart i').first()
  const panel = w.locator('.report-insights')
  const reportPrefs = (await w.evaluate(() => window.light.initial())).prefs
  await w.mouse.move(12, 20)
  for (const appearanceMode of ['dark', 'light']) {
    await send({ type: 'settings', patch: { appearanceMode, followOS: false, reduce: true } })
    await w.locator('main.' + appearanceMode).waitFor()
    await panel.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
    const chartColor = await chart.evaluate(el => getComputedStyle(el).backgroundColor)
    const fills = new Set()
    for (const cardMaterial of cardMaterials) {
      const solid = cardMaterial === 'solid'
      const fillsAtTint = new Set()
      for (const cardTint of [0, 1, 2]) {
        await send({ type: 'settings', patch: { cardMaterial, cardTint } })
        await w.locator('main[data-card-material="' + cardMaterial + '"][data-card-tint="' + cardTint + '"]').waitFor()
        const surfaces = await panels.evaluateAll(nodes => nodes.map(el => {
          const { backgroundImage, backgroundColor, backdropFilter, boxShadow } = getComputedStyle(el)
          return { backgroundImage, backgroundColor, backdropFilter, boxShadow }
        }))
        assert.ok(surfaces.length >= 5)
        const [first] = surfaces
        for (const surface of surfaces) assert.deepEqual(surface, first)
        if (solid || cardMaterial === 'classic') {
          assert.equal(first.backgroundImage, 'none')
          assert.equal(first.backdropFilter, 'none')
        } else {
          assert.match(first.backdropFilter, /blur\(/)
          assert.match(first.backgroundImage, /gradient\(/)
          assert.doesNotMatch(first.backgroundImage, /url\(|repeating-/)
        }
        fillsAtTint.add(first.backgroundColor)
        if (cardTint === 1) fills.add(first.backgroundImage + ' ' + first.backgroundColor)
        assert.equal(await chart.evaluate(el => getComputedStyle(el).backgroundColor), chartColor)
        if (cardTint === 1) {
          await panel.screenshot({ path: join(output, 'material-' + cardMaterial + '-' + appearanceMode + '.png') })
        }
        if (!solid || cardTint === 1) {
          const labels = (await sampleOverlay(panel)).filter(m => m.kind === 'text')
          assert.ok(labels.length > 10)
          for (const m of labels)
            assert.ok(m.ratio >= 4.5, [appearanceMode, cardMaterial, cardTint, m.label, m.ratio].join(' '))
        }
      }
      assert.equal(fillsAtTint.size, solid ? 1 : 3)
    }
    assert.equal(fills.size, cardMaterials.length)
  }
  const { appearanceMode, followOS, reduce, cardMaterial, cardTint } = reportPrefs
  await send({ type: 'settings', patch: { appearanceMode, followOS, reduce, cardMaterial, cardTint } })
  await w.locator('.annual').evaluate(el => el.scrollTo({ top: 0, behavior: 'instant' }))
  await w.locator('main[data-card-material="classic"][data-card-tint="1"]').waitFor()
  await send({ type: 'settings', patch: { cardMaterial: 'frosted' } })
  await w.waitForFunction(() => getComputedStyle(document.querySelector('.report-insights')).backdropFilter.includes('blur'))
  await w.emulateMedia({ forcedColors: 'active' })
  await w.waitForFunction(() => {
    const style = getComputedStyle(document.querySelector('.report-insights'))
    return style.backdropFilter === 'none' && style.backgroundImage === 'none'
  })
  await w.emulateMedia({ forcedColors: 'none' })
  await w.waitForFunction(() => getComputedStyle(document.querySelector('.report-insights')).backdropFilter.includes('blur'))
  await send({ type: 'settings', patch: { cardMaterial } })
  await w.locator('main[data-card-material="classic"]').waitFor()
  const makePoster = w.locator('.annual-save')
  const posterCard = makePoster.locator('.poster-mark i')
  await makePoster.hover()
  await w.waitForFunction(
    () => new DOMMatrix(getComputedStyle(document.querySelector('.poster-mark i')).transform).m42 < -1.9
  )
  await w.mouse.move(50, 50)
  const dateControl = w.locator('.report-date')
  const picker = w.locator('dialog.date-picker[open]')
  const cell = (value) => picker.locator('[data-cell="' + value + '"]')
  const customControl = w.locator('[data-range=custom]')
  const openDates = async (control = dateControl) => {
    await control.click()
    await picker.waitFor()
  }
  const checkFocus = async (control = dateControl) => {
    await picker.waitFor({ state: 'hidden' })
    assert.ok(await control.evaluate((el) => el === document.activeElement))
  }
  const selectYear = async (y) => {
    await openDates()
    if (!(await cell(y).count()))
      await picker
        .locator('.date-header button')
        .nth(y < year ? 0 : 1)
        .click()
    await cell(y).click()
    await checkFocus()
  }
  const checkCalendar = async (name) => {
    await screenshot(name)
    assert.ok(
      await picker.evaluate((el) => {
        const b = el.getBoundingClientRect()
        return (
          b.left >= 0 &&
          b.right <= innerWidth &&
          b.top >= 0 &&
          b.bottom <= innerHeight &&
          el.scrollHeight <= el.clientHeight + 1
        )
      })
    )
  }
  await openDates()
  await checkCalendar('picker-year')
  assert.ok(await cell(year).evaluate((el) => el === document.activeElement))
  await w.keyboard.press('ArrowLeft')
  assert.ok(await cell(year - 1).evaluate((el) => el === document.activeElement))
  await w.keyboard.press('Escape')
  await checkFocus()
  assert.match(await dateControl.innerText(), new RegExp(String(year)))
  await w.getByRole('button', { name: '上一周期' }).click()
  const resetPeriod = w.locator('.report-now')
  await resetPeriod.click()
  assert(await resetPeriod.isDisabled())
  assert.match(await dateControl.innerText(), new RegExp(String(year)))
  await w.locator('.insight-bars button').first().waitFor()
  assert.equal(original.breakdown.firstTracks, 9)
  assert.equal(original.breakdown.repeatedTracks, 10)
  await w.locator('.insight-bars button').first().click()
  assert.match(await w.locator('.insight-detail').innerText(), /Q1/)
  const metrics = w.getByRole('group', { name: '对比指标' })
  const selectedBar = w.locator('.insight-bars button[aria-pressed=true]')
  const rails = await w
    .locator('.insight-bars button i')
    .evaluateAll((els) => els.map((el) => el.clientWidth))
  assert.ok(Math.max(...rails) - Math.min(...rails) <= 1)
  const quarters = original.breakdown.segments
  const peakAvg = quarters.reduce((best, s) => (s.ms / s.days > best.ms / best.days ? s : best))
  await metrics.getByRole('button', { name: '听歌日均' }).press('Space')
  assert.equal(await selectedBar.textContent(), 'Q' + (peakAvg.label + 1))
  assert.ok(
    (await w.locator('.insight-detail').innerText()).includes(
      '日均 ' + Math.floor(peakAvg.ms / peakAvg.days / 60000) + ' 分钟'
    )
  )
  await metrics.getByRole('button', { name: '曲目数' }).click()
  assert.match(await selectedBar.getAttribute('aria-label'), /10 首/)
  await metrics.getByRole('button', { name: '总时长' }).click()
  assert.match(await selectedBar.getAttribute('aria-label'), /分钟/)
  const story = w.locator('dialog.year-story[open]')
  const chapter = async (n) => {
    await w.locator('.year-story[open][data-page="' + n + '"]').waitFor()
    assert.equal(await story.locator('.story-steps button').nth(n).getAttribute('aria-current'), 'step')
  }
  const captureStory = async (name) => {
    await w.waitForTimeout(1700)
    await screenshot(name)
    assert.equal(await story.locator('.story-viewport').count(), 1)
    assert.ok(
      await story.locator('.story-viewport').evaluate((el) => el.scrollHeight <= el.clientHeight + 1)
    )
    const overflow = await story
      .locator('.story-viewport,.story-steps,.story-copy,.story-nav')
      .evaluateAll((nodes) =>
        nodes.filter((n) => n.scrollWidth > n.clientWidth + 1).map((n) => n.className)
      )
    assert.deepEqual(overflow, [])
  }
  await checkStoryExit(w)
  await holdEntrance(w, 'story-orbit-open')
  await w.locator('.annual-begin').click()
  await chapter(0)
  await story.getByRole('button', { name: '暂停回顾' }).click()
  assert.equal(await story.getAttribute('data-paused'), 'true')
  await checkOrbit(w)
  await captureStory('story')
  assert.equal(await story.locator('.orbit-days line').count(), original.daily.length)
  const active = story.locator('[aria-current] i')
  assert.equal(await active.evaluate((el) => el.getAnimations()[0].playState), 'paused')
  await story.getByRole('button', { name: '继续回顾' }).click()
  await chapter(1)
  await story.getByRole('button', { name: '暂停回顾' }).click()
  assert.equal(await story.locator('.year-calendar rect').count(), original.daily.length)
  await captureStory('calendar')
  await w.keyboard.press('ArrowRight')
  await chapter(2)
  await captureStory('dial')
  await story.getByRole('button', { name: '下一章' }).click()
  await chapter(3)
  await captureStory('patterns')
  assert.equal(await story.locator('.story-segments strong').count(), 4)
  await w.keyboard.press('ArrowRight')
  await chapter(4)
  await captureStory('songs')
  await w.keyboard.press('ArrowLeft')
  await chapter(3)
  await w.keyboard.press('ArrowLeft')
  await chapter(2)
  assert.equal(await story.locator('.story-viewport').count(), 1, 'No outgoing chapter on rapid reversal')
  assert.ok(await story.locator('.story-viewport').evaluate((el) => Number(getComputedStyle(el).opacity) >= 0.74))
  await w.emulateMedia({ reducedMotion: 'reduce' })
  await w.locator('.year-story[data-still="true"]').waitFor()
  await send({ type: 'settings', patch: { followSystemMotion: false } })
  await w.locator('.year-story[data-still="false"]').waitFor()
  await send({ type: 'settings', patch: { followSystemMotion: true } })
  await w.locator('.year-story[data-still="true"]').waitFor()
  assert.equal(await story.evaluate((el) => el.getAnimations({ subtree: true }).length), 0)
  await w.keyboard.press('Escape')
  await story.waitFor({ state: 'hidden' })
  await w.emulateMedia({ reducedMotion: 'no-preference' })
  assert.ok(await w.locator('.annual-begin').evaluate((el) => el === document.activeElement))
  assert.deepEqual(await data(), original)
  await w.locator('.annual-chart button').nth(1).click()
  assert.match(await w.locator('.annual-bucket').innerText(), /2月/)
  await w.getByRole('button', { name: '歌手榜' }).click()
  assert.equal(await w.locator('.annual-top ol li').count(), 8)
  const tracks = w.getByRole('button', { name: '单曲榜', exact: true })
  await tracks.click()
  assert.equal(await tracks.getAttribute('aria-pressed'), 'true')
  assert.equal(await w.getByRole('button', { name: '歌手榜' }).getAttribute('aria-pressed'), 'false')
  await w.getByRole('button', { name: '歌手榜' }).click()
  assert.equal(await w.locator('.report-weekdays li').count(), 7)
  const poster = join(dir, 'poster.png')
  // 取消应覆盖对话框结果中残留的建议路径。
  await app.evaluate(({ dialog }, filePath) => {
    dialog.showSaveDialog = async () => ({ filePath, canceled: true })
  }, poster)
  await w.locator('.annual-save').click()
  await chapter(5)
  assert.equal(await story.locator('[data-print]').first().getAttribute('data-print'), 'vinyl')
  assert.equal(await story.locator('[data-print="vinyl"]').getAttribute('aria-pressed'), 'true')
  await captureStory('studio')
  await story.locator('.story-save').click()
  await story.locator('.story-save[aria-busy="false"]').waitFor()
  assert.ok(await story.locator('.story-save').evaluate((el) => el === document.activeElement))
  assert.equal(existsSync(poster), false)
  assert.equal(await story.locator('.annual-notice').innerText(), '')
  await app.evaluate(
    ({ dialog }, filePath) => {
      dialog.showSaveDialog = async () => ({ filePath, canceled: false })
    },
    join(dir, 'absent', 'poster.png')
  )
  await story.locator('.story-save').click()
  await story.getByText('无法写入，请更换保存位置').waitFor()
  assert.ok(await story.locator('.story-save').evaluate((el) => el === document.activeElement))
  await app.evaluate(({ dialog }, filePath) => {
    dialog.showSaveDialog = async () => ({ filePath, canceled: false })
  }, poster)
  await story.locator('.story-save').click()
  await w.getByText('海报已保存').waitFor()
  assert.equal(readFileSync(poster).readUInt32BE(16), 1200)
  assert.equal(readFileSync(poster).readUInt32BE(20), 1600)
  copyFileSync(poster, join(output, 'poster.png'))
  const preview = () => story.locator('canvas').evaluate((el) => el.toDataURL().split(',')[1])
  const vinyl = await preview()
  assert.ok(readFileSync(poster).equals(Buffer.from(vinyl, 'base64')))
  const designs = new Set([vinyl])
  for (const style of ['orbit', 'aurora', 'sea', 'paper']) {
    await story.locator('[data-print="' + style + '"]').click()
    const art = await preview()
    assert.ok(!designs.has(art))
    designs.add(art)
    writeFileSync(join(output, style + '.png'), Buffer.from(art, 'base64'))
  }
  await story.locator('[data-print="vinyl"]').click()
  assert.ok((await preview()) === vinyl)
  await story.locator('canvas').evaluate((canvas) => {
    const ctx = canvas.getContext('2d')
    const draw = ctx.fillText.bind(ctx)
    canvas.labels = []
    ctx.fillText = (...args) => {
      canvas.labels.push(args[0])
      draw(...args)
    }
  })
  const privacy = story.getByRole('checkbox')
  assert.ok(
    await privacy.evaluate(
      (el) => el.clientWidth > el.clientHeight && getComputedStyle(el, '::after').content !== 'none'
    )
  )
  await w.emulateMedia({ forcedColors: 'active' })
  assert.ok(await privacy.evaluate((el) => getComputedStyle(el, '::after').content !== 'none'))
  await privacy.focus()
  await w.keyboard.press('Space')
  assert.ok(await privacy.isChecked())
  await w.emulateMedia({ forcedColors: 'none' })
  const labels = await story.locator('canvas').evaluate((canvas) => canvas.labels.join(' '))
  assert.match(labels, /每个听歌日/)
  assert.ok(!labels.includes(original.tracks[0].title) && !labels.includes(original.tracks[0].artist))
  const hidden = await preview()
  assert.ok(hidden !== vinyl)
  await story.locator('.story-save').click()
  await w.getByText('海报已保存').waitFor()
  assert.ok(readFileSync(poster).equals(Buffer.from(hidden, 'base64')))
  copyFileSync(poster, join(output, 'private.png'))
  assert.ok(await story.locator('.story-save').evaluate((el) => el === document.activeElement))
  await w.keyboard.press('ArrowLeft')
  await chapter(4)
  assert.ok(await story.evaluate((el) => el.contains(document.activeElement)))
  await story.locator('.story-close').click()
  assert.ok(await w.locator('.annual-save').evaluate((el) => el === document.activeElement))
  const range = async (kind) => {
    await w.locator('[data-range="' + kind + '"]').click()
    await w.locator('[data-range="' + kind + '"][aria-pressed=true]').waitFor()
    assert.equal(await w.locator('.annual-artwork[data-enter]').count(), 0, 'no repeat entrance on ' + kind)
  }
  const checkBars = async (n) => {
    await w.waitForFunction(
      (count) => document.querySelectorAll('.annual-chart button').length === count,
      n
    )
  }
  await range('all')
  await w
    .locator('.annual-sub')
    .getByText(new RegExp(String(year - 1)))
    .waitFor()
  assert.equal(await w.locator('.report-compare').count(), 0)
  await openDates(customControl)
  assert.equal(await w.locator('[data-range=all]').getAttribute('aria-pressed'), 'true')
  await w.keyboard.press('Escape')
  await checkFocus(customControl)
  // 分页器退场时应立即停止接收输入，随后移出 DOM。
  assert.equal(await w.locator('.report-step:not([inert]) .report-date').count(), 0)
  await dateControl.waitFor({ state: 'detached', timeout: 1500 })
  await openDates(customControl)
  const from = w.getByLabel('开始日期'),
    to = w.getByLabel('结束日期')
  await from.fill(year + '-08-03')
  await to.fill(year + '-08-02')
  const applyDates = picker.locator('.date-apply')
  assert.ok(await applyDates.isDisabled())
  await from.fill('2023-02-29')
  assert.ok(await applyDates.isDisabled())
  await from.fill('2024-02-29')
  await to.fill('2024-03-01')
  assert.ok(await applyDates.isEnabled())
  assert.match(await picker.getByRole('status').innerText(), /2 天/)
  for (const n of [30, 7, 90]) {
    await w.getByRole('button', { name: '近 ' + n + ' 天', exact: true }).click()
    assert.equal(
      (Date.parse(await to.inputValue()) - Date.parse(await from.inputValue())) / 86400000,
      n - 1
    )
  }
  await from.fill(year - 1 + '-12-29')
  await to.fill(year + '-01-04')
  await applyDates.click()
  await checkFocus(customControl)
  assert.equal(await customControl.getAttribute('aria-pressed'), 'true')
  await openDates()
  const january = cell(year + '-01-04')
  await january.click()
  assert.ok(await applyDates.isDisabled())
  await size(734, 564)
  await w.locator('.date-picker[data-wide=false]').waitFor()
  assert.ok(await january.evaluate((el) => el === document.activeElement && el.tabIndex === 0))
  assert.equal(await from.inputValue(), year + '-01-04')
  await checkCalendar('picker-resize')
  await w.keyboard.press('ArrowRight')
  assert.ok(await cell(year + '-01-05').evaluate((el) => el === document.activeElement))
  await size(1280, 900)
  await picker.locator('.date-month').nth(1).waitFor()
  if (!(await cell(year - 1 + '-12-29').count()))
    await picker.getByRole('button', { name: '向前翻页' }).click()
  await cell(year - 1 + '-12-29').hover()
  assert.equal(await picker.locator('[data-preview]').count(), 7)
  await cell(year - 1 + '-12-29').click()
  assert.equal(await from.inputValue(), year - 1 + '-12-29')
  assert.equal(await to.inputValue(), year + '-01-04')
  assert.equal(await picker.locator('[data-band]').count(), 7)
  await w.mouse.move(50, 50)
  await checkCalendar('picker-range')
  await picker.getByRole('button', { name: '近 30 天' }).click()
  await w.keyboard.press('Escape')
  await checkFocus()
  await checkBars(7)
  assert.match(await w.locator('.annual-sub').innerText(), /12-29.*01-04/)
  await screenshot('custom')
  await w.getByRole('button', { name: '上一周期' }).click()
  assert.match(await dateControl.innerText(), /12-22.*12-28/)
  await w.getByRole('button', { name: '下一周期' }).click()
  assert.match(await dateControl.innerText(), /12-29.*01-04/)
  await makePoster.click()
  await chapter(5)
  await captureStory('custom-poster')
  await app.evaluate(({ dialog }, filePath) => {
    dialog.showSaveDialog = async (_window, options) => {
      dialog.posterName = options.defaultPath
      return { filePath, canceled: false }
    }
  }, poster)
  await story.locator('.story-save').click()
  await w.getByText('海报已保存').waitFor()
  assert.equal(
    await app.evaluate(({ dialog }) => dialog.posterName),
    'LightMusic-' + (year - 1) + '-12-29_' + year + '-01-04.png'
  )
  assert.ok(readFileSync(poster).equals(Buffer.from(await preview(), 'base64')))
  await story.locator('.story-close').click()
  await range('month')
  await openDates()
  await picker.locator('.date-level').click()
  if (!(await cell(year).count())) await picker.getByRole('button', { name: '向后翻页' }).click()
  await cell(year).click()
  await checkCalendar('picker-month')
  await cell('8 月').click()
  await checkFocus()
  await w
    .locator('.annual-sub')
    .getByText(/08-01.*08-31/)
    .waitFor()
  await checkBars(31)
  await screenshot('month')
  assert.equal(await w.locator('.insight-bars button').count(), 3)
  await w.locator('.annual-calendar').scrollIntoViewIfNeeded()
  await w.locator('.annual').evaluate((el) => {
    el.scrollTop = el.scrollHeight
  })
  await screenshot('month-insights')
  const calendar = w.locator('.annual-calendar')
  const { x, y, width, height } = await calendar.boundingBox()
  await w.screenshot({
    path: join(output, 'calendar-panel.png'),
    clip: { x: x - 14, y, width: width + 28, height: height + 14 }
  })
  assert.equal(await w.locator('.annual-calendar rect').count(), 31)
  await w.locator('.annual').evaluate((el) => {
    el.scrollTop = 0
  })
  await w.getByRole('button', { name: '上一周期' }).click()
  await w
    .locator('.annual-sub')
    .getByText(/07-01.*07-31/)
    .waitFor()
  await w.getByRole('button', { name: '下一周期' }).click()
  await w
    .locator('.annual-sub')
    .getByText(/08-01.*08-31/)
    .waitFor()
  await range('quarter')
  await w
    .locator('.annual-sub')
    .getByText(/07-01.*09-30/)
    .waitFor()
  await screenshot('quarter')
  await openDates()
  assert.equal(await cell('Q3').getAttribute('aria-pressed'), 'true')
  await checkCalendar('picker-quarter')
  await w.mouse.click(30, 120)
  await checkFocus()
  assert.equal(await w.locator('.insight-bars button').count(), 3)
  await openDates()
  await cell('Q2').click()
  await checkFocus()
  await w
    .locator('.annual-sub')
    .getByText(/04-01.*06-30/)
    .waitFor()
  await range('month')
  await openDates()
  await picker.getByRole('button', { name: '输入日期' }).click()
  await picker.getByLabel('定位日期').fill(year + '-08')
  await w.keyboard.press('Enter')
  await checkFocus()
  await w
    .locator('.annual-sub')
    .getByText(/08-01.*08-31/)
    .waitFor()
  await range('week')
  await checkBars(7)
  assert.equal(await w.locator('.insight-bars button').count(), 2)
  await openDates()
  await checkCalendar('picker-week')
  await cell(year + '-08-03').hover()
  assert.equal(await picker.locator('[data-preview]').count(), 7)
  await cell(year + '-08-03').click()
  await checkFocus()
  await range('day')
  await openDates()
  await cell(year + '-08-31').click()
  await checkFocus()
  await w.locator('.annual-blank').waitFor()
  assert.ok(await w.locator('.annual-save').isDisabled())
  await openDates()
  await w.keyboard.press('PageDown')
  assert.ok(await cell(year + '-09-30').evaluate((el) => el === document.activeElement))
  await w.keyboard.press('PageUp')
  await checkCalendar('picker-day')
  await picker.getByRole('button', { name: '输入日期' }).click()
  const jump = picker.getByLabel('定位日期')
  await jump.fill(year + '-02-31')
  assert.ok(await picker.getByRole('button', { name: '应用日期' }).isDisabled())
  await jump.fill(year + '-08-03')
  await jump.press('Enter')
  await checkFocus()
  await checkBars(4)
  await screenshot('day')
  assert.equal(await w.locator('.insight-bars button').count(), 4)
  assert.equal(await metrics.getByRole('button').count(), 2)
  await w.locator('.annual-begin').click()
  await story.getByRole('button', { name: '节奏', exact: true }).click()
  await chapter(1)
  await captureStory('day-rhythm')
  await w.keyboard.press('Escape')
  await story.waitFor({ state: 'hidden' })
  await range('year')
  await selectYear(year - 1)
  await w.locator('.annual-total strong').getByText('5', { exact: true }).waitFor()
  await send({ type: 'settings', patch: { language: 'en', reduce: true, appearanceMode: 'light' } })
  await size(830, 680)
  await screenshot('compact')
  await makePoster.hover()
  assert.equal(await posterCard.evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).m42), 0)
  await openDates(customControl)
  await checkCalendar('picker-compact')
  assert.ok(await picker.locator('[data-cell]:focus').count())
  assert.equal(await picker.locator('.date-month').count(), 1)
  assert.equal(await picker.evaluate((el) => el.getAnimations({ subtree: true }).length), 0)
  await picker.getByRole('button', { name: 'Cancel', exact: true }).click()
  await checkFocus(customControl)
  assert.equal(await w.locator('[data-range=year]').getAttribute('aria-pressed'), 'true')
  assert.match(await dateControl.innerText(), new RegExp(String(year - 1)))
  await openDates(customControl)
  await picker.getByRole('button', { name: 'Apply', exact: true }).click()
  await checkFocus(customControl)
  await screenshot('compact-custom')
  await range('year')
  await selectYear(year - 1)
  await w.locator('.annual-total strong').getByText('5', { exact: true }).waitFor()
  await w.locator('.annual-begin').click()
  await chapter(0)
  assert.equal(await story.getAttribute('data-still'), 'true')
  assert.equal(await story.evaluate((el) => el.getAnimations({ subtree: true }).length), 0)
  assert.equal(await w.locator('.annual-artwork').evaluate(el => el.getAnimations({ subtree: true }).length), 0)
  await story.getByRole('button', { name: 'Poster', exact: true }).click()
  await chapter(5)
  await captureStory('compact-studio')
  await story.getByRole('button', { name: 'Replay story' }).click()
  await chapter(0)
  await w.keyboard.press('Escape')
  await story.waitFor({ state: 'hidden' })
  await selectYear(year)
  await w.locator('.annual-row').last().waitFor()
  await w.locator('.annual').evaluate((el) => {
    el.scrollTop = el.scrollHeight
  })
  await w.waitForFunction(() => {
    const rows = document.querySelectorAll('.annual-row')
    return (
      rows[rows.length - 1].getBoundingClientRect().bottom <=
      window.innerHeight -
        parseFloat(getComputedStyle(document.querySelector('main')).getPropertyValue('--bar-space'))
    )
  })
  await screenshot('compact-ranking')
  await w.locator('.annual-play').click()
  await w.waitForFunction(() => Number(document.querySelector('#audio-system').dataset.clock) > 1.5)
  await send({ type: 'toggle' })
  const first = (await data()).ms
  assert.ok(
    first - original.ms > 700 && first - original.ms < 3500,
    'actual listening time ' + (first - original.ms)
  )
  await w.waitForTimeout(400)
  assert.equal((await data()).ms, first)
  const disable = send({ type: 'settings', patch: { historyLimit: 0 } })
  await answerPrompt(w, 'remove', 'cancel')
  await disable
  assert.equal((await data()).ms, first)
  await w.locator('.annual-bucket button').click()
  await w.waitForFunction(
    () =>
      Number(document.querySelector('#audio-system').dataset.clock) > 0.4 &&
      Number(document.querySelector('#audio-system').dataset.session) > 1
  )
  const monthly = await w.evaluate(() => window.light.initial())
  assert.deepEqual(
    monthly.queue.map((item) => item.id),
    ['t0']
  )
  assert.ok(monthly.playing)
  await send({ type: 'toggle' })
  await send({ type: 'settings', patch: { language: 'zh', cardMaterial: 'liquid', cardTint: 2 } })
  const beforeQuit = await data()
  await app.close()
  app = await launch()
  w = await mainWindow()
  await w.locator('.annual-total').waitFor()
  assert.equal(await w.locator('main').getAttribute('data-card-material'), 'liquid')
  assert.equal(await w.locator('main').getAttribute('data-card-tint'), '2')
  assert.deepEqual(await data(), beforeQuit)
  await size(830, 680)
  await w.getByRole('button', { name: '统计说明' }).click()
  await w.getByRole('button', { name: '清空播放历史与报告' }).click()
  const answer = await answerPrompt(w, 'remove')
  assert.match(answer.detail, /所有年份/)
  await w.locator('.annual-blank').waitFor()
  assert.equal((await data()).ms, 0)
  await w.getByRole('button', { name: '统计说明' }).click()
  await screenshot('empty')
  await send({ type: 'settings', patch: { historyLimit: 0 } })
  await w.getByText('播放历史已关闭', { exact: true }).waitFor()
  assert.deepEqual(errors, [])
  finished = true
  console.log(
    'PASS listening report · 7 ranges, date picker, range drafts, cross-year export, chapters, pause, focus, reduced motion, calendar, weekdays, ranks, 5 poster styles, privacy, PNG, save failure and cancellation, playback, restart, clear, compact, bilingual'
  )
} finally {
  await app.close()
  try {
    const saved = JSON.parse(readFileSync(join(dir, 'library.json'), 'utf8'))
    if (finished) assert.deepEqual(saved.listening, [])
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 4, retryDelay: 200 })
  }
}
