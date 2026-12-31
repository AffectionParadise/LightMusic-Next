import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

// 核对音量微调框、拖柄等控件的真实命中范围。沉浸模式封面属于背景层。
async function checkControls(page, label) {
  const errors = await page.evaluate(() => {
    const selectors = [
      'header button', '.album-meta button', '.album .bars', 'footer button', 'footer input',
      '.no-lyrics button', '.mini-strip button', '.mini-strip input', '.folia-launch', '.folia-pin'
    ]
    const controls = [...document.querySelectorAll(selectors.join(','))].filter((el) =>
      el.checkVisibility({ opacityProperty: true }) && !el.closest('[inert]') &&
      getComputedStyle(el).pointerEvents !== 'none'
    )
    const failures = []
    const name = (el) => el.getAttribute('aria-label') || el.className
    const box = (el) => el.getBoundingClientRect()
    for (const [i, el] of controls.entries()) {
      const a = box(el)
      if (a.left < -1 || a.top < -1 || a.right > innerWidth + 1 || a.bottom > innerHeight + 1)
        failures.push([name(el), 'bounds', a.toJSON()])
      const hit = document.elementFromPoint(a.x + a.width / 2, a.y + a.height / 2)
      if (!el.contains(hit) && !hit?.closest('label')?.contains(el))
        failures.push([name(el), 'covered', hit?.className])
      for (const other of controls.slice(0, i)) {
        const b = box(other)
        if (!el.contains(other) && !other.contains(el) &&
          Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
          Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1)
          failures.push([name(el), 'overlap', name(other)])
      }
    }
    const seek = document.querySelector('.seek-rail input')
    if (!seek || box(seek).width < 70) failures.push('seek travel')
    const album = document.querySelector('main:not([data-immersive]) .album .cover')
    if (album) {
      const cover = box(album)
      if (cover.top < box(document.querySelector('header')).bottom - 1) failures.push('cover behind header')
      for (const selector of ['.album-meta', '.bar-slot', 'footer.sidecontrols']) {
        const r = box(document.querySelector(selector))
        if (Math.abs(r.left - cover.left) > 1 || Math.abs(r.right - cover.right) > 1) failures.push(selector)
      }
    }
    return failures
  })
  assert.deepEqual(errors, [], label)
}

// 将字幕停在实际过渡中间，半途再次展开时第一帧应沿用收起中的位置。
async function checkCaptionMotion({ w, stage, grip, set, settle, resize }) {
  await w.emulateMedia({ reducedMotion: 'no-preference' })
  await set({ reduce: false })
  const frame = stage.contentFrame()
  const panel = frame.locator('.lm-captions')
  await panel.waitFor()
  await settle()
  const freeze = async (open, fraction) => {
    await panel.evaluate((el, fraction) => {
      const observer = new MutationObserver(() => {
        observer.disconnect()
        for (const a of el.getAnimations()) {
          a.pause()
          a.currentTime = a.effect.getTiming().duration * fraction
        }
      })
      observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-caption-tools'] })
    }, fraction)
    await grip.press(open ? 'Enter' : 'Escape')
    const state = open ? '[data-caption-tools]' : ':not([data-caption-tools])'
    const box = frame.locator(':root' + state + ' .lm-captions')
    await box.waitFor()
    return box.evaluate(el => {
      const movement = el.getAnimations().find(a => a.transitionProperty === 'bottom')
      if (movement?.playState !== 'paused') throw Error('missing caption transition')
      return el.getBoundingClientRect().bottom
    })
  }
  const edge = () => panel.evaluate(el => {
    for (const a of el.getAnimations()) a.finish()
    return el.getBoundingClientRect().bottom
  })
  const start = await edge()
  const entering = await freeze(true, 0.4)
  const end = await edge()
  const leaving = await freeze(false, 0.4)
  const reversed = await freeze(true, 0)
  assert(end < entering && entering < start && end < leaving && leaving < start)
  assert(Math.abs(reversed - leaving) < 1 && Math.abs(await edge() - end) < 1)
  await grip.press('Escape')
  await frame.locator(':root:not([data-caption-tools]) .lm-captions').waitFor()
  assert(Math.abs(await edge() - start) < 1)
  assert.equal(await w.locator('.compact-tools').count(), 0)
  await resize(690, 530, 2)
  assert(await panel.evaluate(el =>
    !document.documentElement.hasAttribute('data-caption-motion') && !el.getAnimations().length
  ), 'resizing the stage must stop the previous caption transition')
  console.log('PASS caption entrance, exit and interrupted return', { start, entering, end, leaving, reversed })
}

async function checkStageLayout({ w, set, send, resize }) {
  await w.emulateMedia({ reducedMotion: 'no-preference' })
  await set({ reduce: false, foliaAutoHide: true, foliaRandom: true, persistentTransport: true, persistentBack: false })
  await w.locator('.folia-pin').waitFor()
  await resize(790, 524, 1)
  // 只看终点会漏掉固定按钮从播放选项上斜穿的几帧。缩放中途反向，记录每帧的最小边距。
  const monitor = await w.evaluateHandle(() => {
    let frame, minimum = Infinity
    const sample = () => {
      const boxes = ['footer', '.folia-launch', '.folia-pin'].map(sel => document.querySelector(sel).getBoundingClientRect())
      for (const [i, a] of boxes.entries()) {
        minimum = Math.min(minimum, a.top, a.left, innerWidth - a.right, innerHeight - a.bottom)
        for (const b of boxes.slice(i + 1))
          minimum = Math.min(minimum, Math.max(a.left - b.right, b.left - a.right, a.top - b.bottom, b.top - a.bottom))
      }
      frame = requestAnimationFrame(sample)
    }
    sample()
    return () => { cancelAnimationFrame(frame); return minimum }
  })
  for (const width of [690, 744, 717, 716, 715, 690]) await resize(width, 524, 1)
  for (const zoom of [1.25, 1.5, 1.75, 2]) await resize(690, 524, zoom)
  const gap = await monitor.evaluate(stop => stop())
  await monitor.dispose()
  assert(gap >= 5, 'minimum stage control clearance: ' + gap)
  await set({ hideAudioProgress: true })
  await w.locator('footer .progress').waitFor({ state: 'detached' })
  for (const zoom of [2, 1]) {
    await resize(790, 524, zoom)
    assert(await w.locator('footer .play').evaluate(play => {
      const a = play.getBoundingClientRect(), b = play.closest('footer').getBoundingClientRect()
      return Math.abs(a.left + a.right - b.left - b.right) < 2 && Math.abs(a.top + a.bottom - b.top - b.bottom) < 2
    }), 'transport centered without timeline at ' + zoom)
  }
  await set({ hideAudioProgress: false })
  await w.locator('footer .progress').waitFor()
  const fades = await w.evaluateHandle(() => {
    const targets = ['header .collapse', 'footer .progress'].map(sel => document.querySelector(sel))
    const counts = [0, 0]
    const started = e => {
      if (e.propertyName === 'opacity' && targets.includes(e.target)) counts[targets.indexOf(e.target)]++
    }
    document.addEventListener('transitionrun', started)
    return () => { document.removeEventListener('transitionrun', started); return counts }
  })
  await w.mouse.move(15, 150)
  await send({ type: 'toggle' })
  await w.locator('footer[data-idle]').waitFor()
  await w.locator('header .collapse').waitFor({ state: 'hidden' })
  const transport = w.locator('footer .play')
  const still = await transport.boundingBox()
  assert.equal(await w.locator('footer .progress').evaluate(el => getComputedStyle(el).opacity), '0')
  await w.keyboard.press('Shift')
  await w.waitForFunction(() => ['header .collapse', 'footer .progress'].every(sel =>
    getComputedStyle(document.querySelector(sel)).opacity === '1'))
  assert.deepEqual(await transport.boundingBox(), still)
  assert.deepEqual(await fades.evaluate(stop => stop()), [2, 2])
  await fades.dispose()
  // 空闲播放栏有 12 像素下移。此时改变高度并抬升播放栏，唤醒后不应保留临时偏移。
  await set({ persistentTransport: false })
  const idle = w.locator('footer[data-idle]:not([data-persist])')
  await idle.waitFor()
  await w.waitForFunction(() => getComputedStyle(document.querySelector('footer')).opacity === '0')
  await set({ barLift: 32 })
  await resize(790, 580, 1)
  await w.keyboard.press('Shift')
  const footer = w.locator('footer.playback-bar:not([data-idle])')
  await footer.waitFor()
  await footer.evaluate(el => Promise.allSettled(el.getAnimations().map(a => a.finished)))
  const frame = w.locator('main > iframe.folia[data-stage-state="ready"]')
  const inset = await frame.contentFrame().locator('html').evaluate(el =>
    parseFloat(el.style.getPropertyValue('--caption-inset')))
  const dock = await frame.evaluate(el => el.getBoundingClientRect().bottom -
    document.querySelector('footer.playback-bar').getBoundingClientRect().top)
  assert(Math.abs(inset - Math.max(0, dock)) < 1.6, JSON.stringify({ inset, dock }))
  await send({ type: 'toggle' })
  await set({ reduce: true, foliaRandom: false })
  await resize(690, 490, 2)
  console.log('PASS stage control clearance, hidden timeline and idle transitions', { gap })
}

export async function testCompactPlayer({ app, w, click, shots, send, read, scale }) {
  const win = await app.browserWindow(w)
  const set = (patch) => send({ type: 'settings', patch })
  const capture = async (name, page = w) => {
    const window = await app.browserWindow(page)
    const png = await window.evaluate(async b => (await b.webContents.capturePage()).toPNG().toString('base64'))
    writeFileSync(join(shots, name + '.png'), Buffer.from(png, 'base64'))
  }
  const settle = async (page = w) => page.evaluate(async () => {
    for (let i = 0; i < 4; i++) await new Promise(resolve => requestAnimationFrame(resolve))
  })
  const resize = async (width, height, zoom) => {
    await win.evaluate((b, size) => b.setContentSize(...size), [width, height])
    await settle()
    await win.evaluate((b, factor) => b.webContents.setZoomFactor(factor), zoom)
    await w.waitForFunction(d => Math.abs(d - devicePixelRatio) < 0.02, scale * zoom)
    await settle()
    return w.evaluate(() => innerWidth + '×' + innerHeight)
  }
  await click('暂停')
  await set({
    reduce: true, spectrum: true, showSeekButtons: true, style: 'normal',
    onlineLyrics: false, translation: true, romaji: true, uiZoomEnabled: false
  })
  await send({ type: 'seek', session: (await read()).session, time: 4.5 })
  await click('打开播放页')
  const cue = w.locator('.line.now [data-track="text"]')
  await cue.first().waitFor()
  await w.locator('.toast').first().waitFor({ state: 'hidden' })
  for (const language of ['zh', 'en']) {
    await set({ language })
    for (const zoom of [1, 1.25, 1.5, 1.75, 2]) {
      const label = language + ' ' + await resize(690, 490, zoom)
      await checkControls(w, label)
      assert(await w.locator('.dock-card .song strong').evaluate(el =>
        el.offsetWidth > 0 && el.scrollWidth <= el.clientWidth + 1
      ), label + ' title')
      assert(await cue.evaluate(el => {
        const bounds = el.closest('.lyric-scroll').getBoundingClientRect()
        const body = el.parentElement.getBoundingClientRect()
        return body.top >= bounds.top - 1 && body.bottom <= bounds.bottom + 1 &&
          el.scrollWidth <= el.clientWidth + 1
      }), label + ' current cue')
    }
    await capture('player-compact-' + language)
  }
  const progress = w.locator('footer .seek-rail input')
  await progress.press('ArrowRight')
  await w.waitForFunction(async () => (await window.light.initial()).time > 8)
  await w.locator('footer .play').click()
  await w.waitForFunction(async () => (await window.light.initial()).playing)
  await w.locator('footer .play').click()
  await w.waitForFunction(async () => !(await window.light.initial()).playing)
  const session = (await read()).session
  await set({ immersiveCover: true })
  await w.locator('.art-switch').waitFor()
  await settle()
  await checkControls(w, 'immersive')
  const art = w.locator('.album .cover')
  // 中央特意放在元数据后面。从露出的左缘打开封面，按 Esc 应归还焦点。
  await art.click({ position: { x: 12, y: 84 } })
  await w.locator('.photo-view img').first().waitFor()
  await w.keyboard.press('Escape')
  await w.locator('.photo-view').waitFor({ state: 'detached' })
  assert(await art.evaluate(el => el === document.activeElement))
  await resize(1760, 490, 2)
  await checkControls(w, 'short landscape immersive')
  await resize(690, 490, 2)
  await w.locator('.art-switch').click()
  await w.locator('.playpage.stack .words').waitFor()
  assert.equal((await read()).session, session)
  await set({ immersiveCover: false, barLift: 96 })
  for (const size of [[1760, 490, 2], [1366, 490, 1.5], [1760, 900, 2], [880, 490, 1], [960, 640, 1]]) {
    const label = await resize(...size)
    await checkControls(w, label)
  }
  await resize(690, 490, 2)
  await send({ type: 'seek', session, time: 4.5 })
  await set({ style: 'nebbia' })
  await w.locator('footer[data-mode="compact"]').waitFor()
  const stage = w.locator('main > iframe.folia[data-stage-state="ready"]')
  await stage.waitFor()
  await stage.contentFrame().getByText(/云影随风/).first().waitFor()
  await w.locator('.folia-notice').waitFor({ state: 'hidden' })
  const grip = w.locator('.playback-grip')
  assert(await stage.evaluate(el => el.getBoundingClientRect().bottom <=
    document.querySelector('.playback-grip').getBoundingClientRect().top + 1
  ), 'timed lyrics must stay above the transport')
  const caption = stage.contentFrame().locator('.lm-captions > div')
  const initialCaption = await caption.boundingBox()
  assert(initialCaption?.height > 0)
  await capture('player-compact-caption')
  await grip.press('Enter')
  await w.locator('.compact-tools .queue-trigger').waitFor()
  await settle()
  await checkControls(w, 'expanded stage controls')
  const text = await caption.boundingBox()
  const tools = await w.locator('.compact-tools').boundingBox()
  const header = await w.locator('header').boundingBox()
  assert(text?.height > 0 && text.y >= header.y + header.height - 1 &&
    text.y + text.height <= tools.y + 1, 'captions must fit between the header and expanded tools')
  await capture('player-compact-stage')
  await w.keyboard.press('Escape')
  await w.locator('.compact-tools .queue-trigger').waitFor({ state: 'hidden' })
  assert(await grip.evaluate(el => el === document.activeElement))
  await settle()
  const restored = await caption.boundingBox()
  assert(Math.abs(restored.y - initialCaption.y) < 1 && Math.abs(restored.height - initialCaption.height) < 1,
    'closing the tools must restore the full caption area')
  await checkCaptionMotion({ w, stage, grip, set, settle, resize })
  await checkStageLayout({ w, set, send, resize })
  await set({ style: 'normal', miniWidth: 340, miniLyric: true, miniHide: false,
    miniLyricSize: 18, miniExpandCover: true, miniTextShade: true })
  await send({ type: 'seek', session, time: 4.5 })
  const opened = app.waitForEvent('window')
  await send({ type: 'mini' })
  const mini = await opened
  await mini.locator('.mini-strip .mini-lyric').waitFor()
  for (const miniWidth of [340, 400, 420, 426, 460, 500, 640]) {
    await set({ miniWidth })
    await mini.waitForFunction(n => Math.abs(innerWidth - n) <= 2, miniWidth)
    await settle(mini)
    await checkControls(mini, 'mini ' + miniWidth)
    if (miniWidth === 340) {
      await capture('player-compact-mini', mini)
      assert(await mini.locator('.mini-lyric b').first().evaluate(el => el.scrollWidth <= el.clientWidth + 1))
      const speaker = mini.getByRole('button', { name: 'Volume', exact: true })
      await mini.mouse.move(-10, 12)
      await mini.locator('.mini-strip:not(:hover)').waitFor()
      const line = mini.locator('.mini-lyric b').first()
      const resting = await line.boundingBox()
      await speaker.hover()
      assert.deepEqual(await line.boundingBox(), resting, 'hover does not move or squeeze the lyric')
      await speaker.click()
      await mini.locator('.mini-volume').waitFor()
      assert(await mini.locator('.mini-volume strong').evaluate(el => el.scrollWidth <= el.clientWidth + 1))
      await checkControls(mini, 'mini volume')
      await send({ type: 'playbackTools', session: (await read()).session, action: 'sleep', value: 10 })
      await mini.locator('.sleep-badge').waitFor()
      await checkControls(mini, 'mini volume with timer')
      await send({ type: 'playbackTools', session: (await read()).session, action: 'sleep', value: 0 })
      await mini.locator('.sleep-badge').waitFor({ state: 'hidden' })
      await mini.keyboard.press('Escape')
      await mini.locator('.mini-volume').waitFor({ state: 'hidden' })
    }
  }
  await mini.locator('.mini-art').click()
  await w.waitForFunction(async () => !(await window.light.initial()).mini)
  if (!await w.locator('main.full').count()) await w.locator('footer .open-cover').click()
  const bare = Object.values((await read()).tracks).find(t => t.title.includes('没有封面'))
  await send({ type: 'play', ids: [bare.id] })
  await w.locator('.no-lyrics button').waitFor()
  await resize(690, 490, 2)
  const title = w.locator('.dock-card .song strong[data-tip]')
  await title.waitFor()
  assert.equal(await title.getAttribute('data-tip'), bare.title)
  assert.equal(await title.evaluate(el => el.tabIndex), 0)
  await checkControls(w, 'missing artwork and lyrics')
  await title.press('Shift+Tab')
  await w.keyboard.press('Tab')
  assert(await title.evaluate(el => el === document.activeElement))
  const hint = w.locator('.control-hint:popover-open').filter({ hasText: bare.title })
  await hint.waitFor()
  assert(await hint.evaluate(el => {
    const r = el.getBoundingClientRect()
    return r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight + 1 && r.right <= innerWidth + 1
  }))
  console.log('PASS compact player, current cue, immersive switch, stage controls, mini and missing artwork')
}
