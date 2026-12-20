import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import { guideWave } from '../helpers/guide-wave.mjs'

const profile = mkdtempSync(join(tmpdir(), 'lightmusic-motion-'))
let app
try {
  const id = 'b'.repeat(64)
  const path = join(profile, '清晨.wav')
  writeFileSync(path, guideWave(3))
  writeFileSync(
    join(profile, 'library.json'),
    JSON.stringify({
      version: 1,
      data: {
        [id]: { id, path, filename: '清晨.wav', format: 'WAV', title: '清晨', artist: '样本', album: '四季', duration: 3 }
      },
      lists: [
        { id: 'local', kind: 'local', title: '本地音乐', ids: [id] },
        { id: 'liked', kind: 'collection', title: '我的收藏', ids: [id] }
      ],
      jobs: [{ id: 'a'.repeat(64), kind: 'music', state: '失败', title: '雨后', reason: '离线样本' }],
      prefs: {
        language: 'zh',
        theme: 'default',
        autoCheckUpdates: false,
        followOS: false,
        onlineLyrics: false,
        hotSearch: false,
        suggest: false,
        followSystemMotion: true,
        reduce: false,
        reduceOverlays: false,
        reduceFeedback: false,
        reduceListMotion: false
      }
    })
  )
  app = await electron.launch({
    args: [resolve('.'), '--mute-audio', '--force-device-scale-factor=1'],
    env: { ...process.env, LIGHTMUSIC_PROFILE: profile, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
  })
  const w = await app.firstWindow()
  w.setDefaultTimeout(6000)
  const errors = []
  w.on('pageerror', (e) => errors.push(e.message))
  await w.emulateMedia({ reducedMotion: 'no-preference' })
  const main = await app.browserWindow(w)
  await main.evaluate((win) => win.setContentSize(1100, 730))
  const set = (patch) => w.evaluate((patch) => window.light.send({ type: 'settings', patch }), patch)
  const nav = (name) => w.locator('aside .nav').filter({ hasText: name }).first().click()
  const $ = (selector) => w.locator(selector)
  await $('.local-music').waitFor()

  // Observe Chromium's actual animations, including short transitions that
  // could finish before Playwright returns from a click on a slow runner.
  async function observe(selector, property = 'pane-change') {
    await w.evaluate(({ selector, property }) => {
      window.stopMotionProbe?.()
      window.motionSample = null
      window.motionObserved = false
      let frame
      function probe() {
        for (const el of document.querySelectorAll(selector)) {
          const animation = el.getAnimations().find((a) =>
            a instanceof CSSTransition
              ? a.transitionProperty === property || (property === 'height' && a.transitionProperty === 'block-size')
              : a.id === property
          )
          if (!animation) continue
          window.motionObserved = true
          const duration = animation.effect.getTiming().duration
          animation.pause()
          const frames = [0, 0.4, 1].map((fraction) => {
            animation.currentTime = duration * fraction
            const style = getComputedStyle(el)
            const { width, height } = el.getBoundingClientRect()
            return { width, height, opacity: Number(style.opacity), background: style.backgroundColor }
          })
          animation.currentTime = 0
          animation.play()
          animation.finished.then(() => {
            window.motionSample = { duration, frames, inert: el.inert }
          })
          return
        }
        frame = requestAnimationFrame(probe)
      }
      frame = requestAnimationFrame(probe)
      window.stopMotionProbe = () => cancelAnimationFrame(frame)
    }, { selector, property })
  }
  async function sample(selector, action, property) {
    await observe(selector, property)
    await action()
    const handle = await w.waitForFunction(() => window.motionSample)
    const { duration, frames, inert } = await handle.jsonValue()
    const [a, b, c] = frames
    assert.ok(duration >= 100 && duration <= 220, selector)
    assert.ok(frames.every((f) => f.width === a.width && f.width > 0), selector)
    if (property === 'height') {
      assert.ok(inert ? a.height > b.height && b.height > c.height : a.height < b.height && b.height < c.height)
      assert.equal(inert ? c.height : a.height, 0)
    } else if (property === 'background-color') {
      assert.notEqual(a.background, b.background)
      assert.notEqual(b.background, c.background)
    } else {
      assert.ok(frames.every((f) => f.height === a.height && f.height > 0), selector)
      assert.ok(a.opacity < b.opacity && b.opacity < c.opacity && c.opacity === 1, selector)
    }
    console.log('PASS', selector, duration, 'ms', property || 'pane-change')
  }
  async function still(selector, action, property) {
    await observe(selector, property)
    await action()
    await $(selector).first().waitFor()
    await w.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    assert.equal(await w.evaluate(() => window.motionObserved), false, selector)
  }
  const click = (name) => w.getByRole('button', { name, exact: true }).first().click()
  const chips = '.reveal-block:has(> .music-chips)'
  await click('筛选音乐')
  await $('input[name=yearFrom]').fill('2025')
  await sample(chips, () => click('应用筛选'), 'height')
  await sample(chips, () => click('清除筛选'), 'height')
  await $(chips).waitFor({ state: 'detached' })
  await sample('.music-grid', () => click('专辑'), 'opacity')
  await sample('.music-grid', () => click('歌手'))
  await click('单曲')
  await sample('.favorites-page', () => nav('我的收藏'))
  const rapid = await w.evaluate(async () => {
    const links = document.querySelectorAll('aside .nav')
    const frame = () => new Promise((done) => requestAnimationFrame(done))
    const pane = document.querySelector('.content')
    const pending = () => pane.getAnimations().filter((a) => a.id === 'pane-change')
    const top = () => pane.querySelector(':scope > .scroll').getBoundingClientRect().top
    const opacity = () => Number(getComputedStyle(pane).opacity)
    links[0].click()
    await frame()
    const first = pending()[0]
    if (!first) throw Error('Missing transition to local music')
    first.pause()
    first.currentTime = 80
    const before = opacity()
    const entering = pane.querySelector('.track-toolbar').getAnimations().length
    links[1].click()
    await frame()
    const second = pending()
    const after = opacity()
    const leaving = !!pane.querySelector('.track-toolbar[inert]')
    const start = top()
    await Promise.all(second.map((a) => a.finished))
    return {
      state: [first.playState, second.length, pending().length, pane.matches('.favorites-page')],
      entering, leaving, before, after, shift: top() - start
    }
  })
  assert.deepEqual(rapid.state, ['idle', 1, 0, true])
  assert.equal(rapid.entering, 0)
  assert.equal(rapid.leaving, false)
  assert.equal(rapid.shift, 0)
  assert.ok(rapid.before > 0.74 && rapid.after >= rapid.before, JSON.stringify(rapid))
  console.log('PASS rapid navigation retains brightness and never stacks or animates page toolbars')
  await w.evaluate((id) => window.light.send({ type: 'like', ids: [id], value: false }), id)
  const notice = $('.favorite-toast')
  await notice.waitFor()
  const noticeTop = await notice.evaluate((el) => el.offsetTop)
  await click('设置')
  await $('.pref-page').waitFor()
  assert.equal(await notice.evaluate((el) => el.offsetTop), noticeTop)
  const preferences = await w.evaluate(async () => {
    const tabs = document.querySelectorAll('.pref-grid nav button')
    const readings = []
    for (const index of [1, 3, 5, 0]) {
      tabs[index].click()
      await new Promise((done) => requestAnimationFrame(done))
      const page = document.querySelector('.pref-page')
      const style = getComputedStyle(page)
      readings.push([page.dataset.page, Number(style.opacity), style.translate])
    }
    return readings
  })
  assert.equal(new Set(preferences.map(([tab]) => tab)).size, 4)
  assert.ok(preferences.every(([, opacity, translate]) => opacity >= 0.74 && translate === 'none'))
  await w.keyboard.press('Escape')
  await $('.pref-page').waitFor({ state: 'hidden' })
  assert.equal(await notice.evaluate((el) => el.offsetTop), noticeTop)
  await notice.getByRole('button', { name: '撤销' }).click()
  console.log('PASS a pending favorite notice stays at the same edge and still accepts undo')
  console.log('PASS interrupted settings changes keep the active text visible and stationary')
  await sample('.qb-content', () => nav('播放队列'))
  await sample('.queue-list', () => $('.qb-tabs button').filter({ hasText: '已播' }).click())
  await sample('.content', () => nav('下载管理'))
  await sample('.jobs', () => $('.dl-tabs button').filter({ hasText: '待处理' }).click())
  await still('.jobs', () => $('.dl-search input').fill('雨后'))
  assert.ok(await $('.dl-search input').evaluate((el) => document.activeElement === el))

  await $('.effects-trigger:visible').first().click()
  await sample('.studio-body', () => $('.studio-tabs [data-page="space"]').click())
  await w.keyboard.press('Escape')
  await $('.studio').waitFor({ state: 'hidden' })
  await w.keyboard.press(process.platform === 'darwin' ? 'Meta+k' : 'Control+k')
  const field = $('.command-search input')
  await field.waitFor()
  const backdrop = () => $('.command-palette').evaluate((el) => getComputedStyle(el, '::backdrop').animationName)
  assert.equal(await backdrop(), 'shade-in')
  const active = '.command-list [aria-selected="true"]'
  await sample(active, () => field.press('ArrowDown'), 'background-color')
  await sample('.command-empty', () => field.fill('zzzzzzzzzzzzzzzzz'), 'opacity')
  await still('.command-empty', () => field.fill('zzzzzzzzzzzzzzzzzz'), 'opacity')
  await field.press('Escape')
  await $('.command-palette').waitFor({ state: 'hidden' })

  await set({ reduceListMotion: true })
  await $('main.still-lists').waitFor()
  await still('.favorites-page', () => nav('我的收藏'))
  await set({ reduceListMotion: false, reduceOverlays: true, reduceFeedback: true })
  await $('main.still-overlays:not(.still-lists)').waitFor()
  await still('.qb-content', () => nav('播放队列'))
  await still('.queue-list', () => $('.qb-tabs button[aria-pressed="true"]').click())
  await sample('.queue-list', () => $('.qb-tabs button[aria-pressed="false"]').first().click())
  await $('.effects-trigger:visible').first().click()
  await still('.studio-body', () => $('.studio-tabs [data-page="space"]').click())
  await w.keyboard.press('Escape')
  await w.keyboard.press(process.platform === 'darwin' ? 'Meta+k' : 'Control+k')
  await field.waitFor()
  assert.equal(await backdrop(), 'none')
  await still(active, () => field.press('ArrowDown'), 'background-color')
  await still('.command-empty', () => field.fill('zzzzzzzzzzzzzzzzz'), 'opacity')
  await field.press('Escape')
  await set({ reduceOverlays: false, reduceFeedback: false, theme: 'day', language: 'en' })
  await main.evaluate((win) => win.setContentSize(810, 560))
  await sample('.local-music', () => nav('Local music'))
  await set({ reduce: true })
  await $('main.reduce').waitFor()
  await still('.favorites-page', () => nav('Favorites'))
  await set({ reduce: false })
  await $('main:not(.reduce)').waitFor()
  await w.emulateMedia({ reducedMotion: 'reduce' })
  await $('main.reduce').waitFor()
  await still('.local-music', () => nav('Local music'))
  assert.deepEqual(errors, [])
  console.log('PASS stable input, repeated empty results, narrow English layout and reduced motion')
} finally {
  await app?.close()
  rmSync(profile, { recursive: true, force: true, maxRetries: 3 })
}
