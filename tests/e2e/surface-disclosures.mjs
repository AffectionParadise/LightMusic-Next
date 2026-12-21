import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import { guideWave } from '../helpers/guide-wave.mjs'

const profile = mkdtempSync(join(tmpdir(), 'lm-surface-check-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
let app
try {
  const song = join(profile, 'fixture.wav')
  const bytes = guideWave(12)
  writeFileSync(song, bytes)
  writeFileSync(join(profile, 'fixture.lrc'), '[00:00.00]Test')
  writeFileSync(join(profile, 'fixture.trans.lrc'), '[00:00.00]Translation')
  const ids = ['d'.repeat(64), 'e'.repeat(64)]
  const data = {}
  for (const id of ids) {
    const filename = id + '.wav'
    const path = join(profile, filename)
    writeFileSync(path, guideWave(60))
    data[id] = { id, path, filename, format: 'WAV', duration: 60, title: id[0], qualityChecked: true }
  }
  writeFileSync(
    join(profile, 'library.json'),
    JSON.stringify({
      version: 1,
      published: { prompt: song },
      jobs: [
        {
          id: 'prompt',
          title: 'fixture',
          fileName: 'fixture.wav',
          format: 'wav',
          bytes: bytes.length,
          total: bytes.length,
          state: '已完成',
          lyricFormat: 'lrc'
        }
      ],
      data,
      lists: [
        { id: 'local', kind: 'local', title: '本地音乐', ids },
        { id: 'liked', kind: 'collection', title: '我的收藏', ids }
      ],
      queue: ids.map((id, i) => ({ id, key: 'song' + i })),
      current: 'song0',
      prefs: {
        mode: 102,
        autoCheckUpdates: false,
        autoResume: false,
        hotSearch: false,
        onlineLyrics: false,
        followSystemMotion: false,
        mixNeuralAuto: false,
        output: 'browser',
        reduce: false,
        parametric: false,
        mono: false,
        smartGain: false,
        replay: false,
        fir: false,
        viperReference: false,
        viperAutoKnee: true,
        viperAutoGain: true,
        annualTabEnabled: true,
        historyEnabled: true
      }
    })
  )
  app = await electron.launch({ args: [resolve('.'), '--mute-audio', '--disable-audio-output'], env })
  const page = await app.firstWindow()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))

  page.setDefaultTimeout(5500)
  await page.locator('main').waitFor()
  const w = page
  const button = (name) => w.getByRole('button', { name, exact: true }).first()
  const change = (patch) => w.evaluate((patch) => window.light.send({ type: 'settings', patch }), patch)
  const sleep = async () => {
    await w.locator('.dock-card .track-more').click()
    await w.getByRole('menuitem', { name: /^(定时停止|Sleep timer)$/ }).click()
    await w.locator('.sleep-dialog').waitFor()
    await settle()
  }
  const settle = () => w.waitForTimeout(330)
  const close = async () => {
    await w.keyboard.press('Escape')
    await settle()
  }
  const setSize = async (width, height, zoom = 100, flags = {}) => {
    await app.evaluate(
      ({ BrowserWindow }, [width, height]) =>
        BrowserWindow.getAllWindows()
          .find((win) => win.webContents.getURL().endsWith('#main'))
          .setContentSize(width, height),
      [width, height]
    )
    await change({
      uiZoomEnabled: zoom !== 100,
      uiZoomStep: zoom,
      language: 'zh',
      reduce: false,
      reduceOverlays: false,
      reduceListMotion: false,
      ...flags
    })
    await settle()
    console.log('window', await w.evaluate(() => [innerWidth, innerHeight, devicePixelRatio]), flags)
  }
  const studio = async (tab) => {
    await w.locator('.studio-tabs [data-page=' + tab + ']').click()
    await settle()
  }
  // Track the trigger and the scrollport separately, including the last frame
  // when the inert exit subtree is removed. A start/end comparison misses bounces.
  const measure = async (locator, selector, target, bottom) => {
    if (typeof locator === 'string')
      locator = locator.startsWith('.')
        ? w.locator(locator)
        : w.locator('[data-pref=' + locator + '] input[type=checkbox]')
    return locator.first().evaluate(
      async (el, { selector, target, bottom }) => {
        const area = el.closest(selector)
        const scope = area.closest('.dialog') || area
        const frame = () => new Promise((r) => requestAnimationFrame(r))
        if (bottom) area.scrollTop = area.scrollHeight
        else
          area.scrollTop +=
            el.getBoundingClientRect().top - area.getBoundingClientRect().top - area.clientHeight * 0.45
        el.focus({ preventScroll: true })
        await frame()
        await frame()
        const sample = () => {
          const rect = el.getBoundingClientRect(),
            box = area.getBoundingClientRect()
          const child = scope.querySelector(target)
          const group = child?.closest('.reveal-block, .reveal-inline, .reveal-face')
          const value = group?.matches('.reveal-face')
            ? 100 * Number(getComputedStyle(group).opacity)
            : group?.matches('.reveal-inline')
              ? group.getBoundingClientRect().width
              : (group?.getBoundingClientRect().height ?? 0)
          return {
            x: rect.left,
            y: rect.top,
            top: box.top,
            width: area.clientWidth,
            scroll: area.scrollTop,
            range: area.scrollHeight,
            value,
            present: !!child,
            inert: !!child?.closest('[inert]'),
            overflow: area.scrollWidth - area.clientWidth
          }
        }
        const samples = [sample()]
        const begin = performance.now()
        el.click()
        do {
          await frame()
          samples.push(sample())
        } while (performance.now() - begin < 410)
        const column = (k) => samples.map((s) => s[k])
        const drift = (k) => Math.max(...column(k)) - Math.min(...column(k))
        return {
          drift: Math.max(...['x', 'y', 'top', 'width', 'scroll'].map(drift)),
          range: drift('range'),
          steps: new Set(column('range')).size,
          frames: new Set(column('value')).size,
          present: [samples[0].present, samples.at(-1).present],
          inert: column('inert').some(Boolean),
          overflow: Math.max(...column('overflow')),
          start: samples[0].scroll
        }
      },
      { selector, target, bottom }
    )
  }
  // Replay both directions of the mini-player handoff, including fractional
  // positions. Hidden test windows can skip the native visibility animation.
  const shift = (pixels) =>
    app.evaluate(({ BrowserWindow }, y) => {
      BrowserWindow.getAllWindows()
        .find((win) => win.webContents.getURL().endsWith('#main'))
        .webContents.send('player-offset', y)
    }, pixels)
  for (const sign of [1, -1]) {
    for (const offset of [26, 12.5, 4, 0]) {
      await shift(sign * offset)
      await w.waitForFunction(
        (y) => Math.abs(document.querySelector('main').getBoundingClientRect().top - y) < 0.1,
        sign * offset
      )
      if (offset === 26) await w.locator('.dock-card .track-more').click()
      assert.ok(
        await w.evaluate(() => scrollY === 0 && document.scrollingElement.scrollHeight <= innerHeight + 1),
        'Mini mode enlarged document'
      )
      assert.equal(await w.locator('.popup-menu').count(), 1)
    }
    await close()
  }
  const profiles = [
    [1210, 825, 100, {}],
    [690, 490, 100, {}],
    [890, 630, 125, { language: 'en' }],
    [1140, 780, 150, { reduceOverlays: true }],
    [960, 680, 80, { reduce: true }],
    [1080, 760, 125, { reduceListMotion: true }],
    [1024, 700, 100, {}, true]
  ]
  for (const [width, height, zoom, flags, system] of profiles) {
    await w.emulateMedia({ reducedMotion: system ? 'reduce' : 'no-preference' })
    const still = system || flags.reduce
    let maxDrift = 0
    let checked = 0
    const run = async (key, el, scroller, child) => {
      const animated = !still && !(scroller === '.annual' ? flags.reduceListMotion : flags.reduceOverlays)
      const v = await measure(el, scroller, child, key === 'firOff')
      const label = key + ' ' + JSON.stringify(v)
      assert.ok(v.drift <= 1 && v.overflow <= 1, label)
      if (key === 'firOff' && height < 600) assert.ok(v.start > 0, label)
      const closing = ['pause', 'tracks', 'at', 'firOff', 'reportOff', 'exclude', 'keep'].includes(key)
      assert.deepEqual(v.present, [closing, !closing], label)
      assert.ok(animated ? v.frames > 2 : v.frames === 2, label)
      if (animated && closing) assert.ok(v.inert, label)
      if (animated && v.range > 8) assert.ok(v.steps > 2, label)
      maxDrift = Math.max(maxDrift, v.drift)
      checked++
    }
    await setSize(width, height, zoom, flags)
    await w.locator('aside .nav[aria-label="我的收藏"],aside .nav[aria-label="Favorites"]').click()
    const first = w.locator('.favorites-page .track.item').first()
    await first.waitFor()
    await settle()
    const position = () => first.evaluate((row) => row.getBoundingClientRect().top)
    const before = await position()
    await first.click()
    const deselect = w.locator('.fav-tools').getByRole('button', { name: /^(取消选择|Deselect)$/ })
    await deselect.waitFor()
    await settle()
    assert.ok(Math.abs((await position()) - before) <= 1, 'Selection displaced the first favorite')
    assert.ok(
      await w
        .locator('.fav-tools')
        .evaluate((bar) =>
          [bar, ...bar.querySelectorAll('.favorite-options,button')].every(
            (el) => el.scrollWidth <= el.clientWidth + 1
          )
        )
    )
    await deselect.click()
    await settle()
    assert.ok(Math.abs((await position()) - before) <= 1, 'Deselect displaced the first favorite')
    await w.locator('.queue-trigger:visible').first().click()
    const panel = w.locator('.queue-panel')
    await panel.locator('.qb-tabs button').nth(1).click()
    await settle()
    const grid = panel.locator('.queue-list')
    const search = panel.locator('.filter input')
    await search.fill('')
    // A pending find used to yank both cursor and scroll back after a manual move.
    await search.fill('#1')
    await grid.press('End')
    const pointed = () => panel.locator('.queue-entry[data-focus=true]').getAttribute('data-key')
    assert.equal(await pointed(), 'song1')
    await settle()
    assert.equal(await pointed(), 'song1', 'Delayed find stole the keyboard cursor')
    await search.fill('')
    await panel.locator('.qb-manage').click()
    await w.getByRole('menuitem', { name: /^(保存本地快照|Save local snapshot)$/ }).click()
    const field = panel.locator('.qb-name input')
    await field.waitFor()
    await settle()
    assert.ok(await field.evaluate((i) => i === document.activeElement))
    await w.keyboard.press('Escape')
    await settle()
    assert.ok(await panel.locator('.qb-manage').evaluate((b) => document.activeElement === b))
    assert.equal(await panel.locator('.qb-name').count(), 0)
    await close()
    // Exercise the actual confirmation but always cancel, including the inferred file option.
    const removal = w.evaluate(() =>
      window.light.send({ type: 'manageJobs', action: 'remove', jobIds: ['prompt'] })
    )
    const prompt = w.locator('dialog.decision[open]')
    const choices = prompt.getByRole('radio')
    await choices.last().waitFor()
    await settle()
    const body = '.decision-body'
    await run('trash', choices.last(), body, '.decision-lyrics')
    const include = prompt.locator('.decision-lyrics input').first()
    await run('inferred', include, body, '.decision-lyrics:has(small)')
    await run('exclude', include, body, '.decision-lyrics:has(small)')
    await run('keep', choices.first(), body, '.decision-lyrics')
    await w.keyboard.press('Escape')
    await removal
    await settle()

    await sleep()
    const sl = '.sleep-dialog'
    await run('finish', '.sleep-finish input', sl, '.sleep-option .sleep-finish')
    await run('cutoff', '.sleep-option .sleep-finish input', sl, '.sleep-option select')
    await run('quit', button(/^(退出轻音|Quit LightMusic)$/), sl, '.sleep-warning')
    await run(
      'pause',
      w.locator('.sleep-option .segments').last().locator('button').first(),
      sl,
      '.sleep-warning'
    )
    await run('tracks', button(/^(按曲数|Tracks)$/), sl, '.sleep-option .sleep-finish')
    await run('at', w.locator('.sleep-modes button').nth(1), sl, '.sleep-quick')
    await run('duration', w.locator('.sleep-modes button').first(), sl, '.sleep-quick')
    await close()
    await sleep()
    const card = w.locator('.sleep-card')
    const checkTimer = async (running) => {
      await settle()
      const v = await card.evaluate((el) => {
        const parent = el.closest('.sleep-dialog')
        const box = parent.getBoundingClientRect()
        return {
          running: el.dataset.running === 'true',
          focus: el.querySelector('.sleep-content:not([inert])')?.contains(document.activeElement),
          overflow: Math.max(parent.scrollWidth - parent.clientWidth, -box.top, box.bottom - innerHeight)
        }
      })
      assert.equal(v.running, running)
      assert.ok(v.focus && v.overflow <= 1, JSON.stringify(v))
    }
    await card.locator('.sleep-quick button').first().click()
    await card.locator('.sleep-actions .tool-primary').click()
    await checkTimer(true)
    await card.getByRole('button', { name: /^(修改|Edit)$/ }).click()
    await checkTimer(false)
    await w.keyboard.press('Escape')
    await checkTimer(true)
    await card.getByRole('button', { name: /^(取消定时|Cancel timer)$/ }).click()
    await checkTimer(false)
    await close()
    await button(/^(音效|Effects)$/).click()
    await settle()
    const fx = '.studio-body'
    await run('eq', button(/^(参数均衡器|Parametric)$/), fx, '.param-grid')
    await studio('dynamics')
    await run('replay', 'replay', fx, '[data-pref=smartGain]')
    await run('smart', 'smartGain', fx, '[data-pref=smartTarget]')
    await run('fir', 'fir', fx, '.fx-taps')
    await run('firOff', 'fir', fx, '.fx-taps')
    await w.locator(fx).evaluate((el) => (el.scrollTop = 0))
    await settle()
    assert.deepEqual(
      await w.locator(fx).evaluate((el) => [el.scrollTop, el.style.getPropertyValue('--disclosure-floor')]),
      [0, '']
    )
    const fir = w.locator('[data-pref=fir] input[type=checkbox]')
    await fir.focus()
    for (let n = 0; n < 4; n++) {
      await w.keyboard.press('Space')
      await w.waitForTimeout(55)
    }
    await settle()
    assert.equal(await fir.isChecked(), false)
    assert.ok(await fir.evaluate((el) => el === document.activeElement))
    assert.equal(await w.locator('.fx-taps').count(), 0)
    await studio('space')
    await run('mono', 'mono', fx, '.fx-module:has([data-pref=mono]) .reveal-block p')
    await studio('acoustics')
    await w.locator('.ear-mode .studio-done').click()
    await w.locator('.ear-editor').waitFor()
    await settle()
    await w.locator('.ear-editor .ear-actions button').nth(1).click()
    await settle()
    assert.equal(await w.locator('.ear-editor').count(), 0)
    await studio('viper')
    await w.locator('.viper-nav .segments button').nth(6).click()
    await settle()
    for (const [key, child] of [
      ['viperAutoKnee', 'viperKnee'],
      ['viperAutoGain', 'viperMakeup']
    ])
      await run(key, key, fx, '[data-pref=' + child + ']')
    await w.locator('.viper-nav .segments button').nth(7).click()
    await settle()
    const format = w.locator('.device-export .segments').first().locator('button')
    await run('xml', format.nth(1), fx, '.device-export .reveal-block .segments')
    await run('folder', format.nth(0), fx, '.device-export .device-name')
    await close()
    await change({
      mono: false,
      replay: false,
      fir: false,
      smartGain: false,
      parametric: false,
      viperAutoKnee: true,
      viperAutoGain: true
    })
    await button(/^(听歌报告|Listening report)$/).click()
    await settle()
    await run('report', button(/^(统计说明|How it works)$/), '.annual', '.annual-info')
    await run('reportOff', button(/^(统计说明|How it works)$/), '.annual', '.annual-info')
    console.log('PASS', checked, 'transitions, max drift', maxDrift, 'CSS px, system reduced', !!system)
  }
  assert.deepEqual(errors, [])
} finally {
  await app?.close()
  rmSync(profile, { recursive: true, force: true, maxRetries: 4 })
}
