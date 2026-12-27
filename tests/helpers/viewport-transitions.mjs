import assert from 'node:assert/strict'

// Measure the frame the user would see, not just the eventual settled state.
const panel = '.popup-layer:not([inert]) > .backdrop > [role=dialog]'
const menu = '.main-menu.popup-menu'
const frame = (w) => w.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => resolve())))

async function assertBounds(w, label) {
  const outside = await w.evaluate(() => {
    const problems = []
    for (const el of document.querySelectorAll(
      '.popup-menu,.menu-exit,.backdrop>[role=dialog],dialog[open],[data-surface-exit] > *,header .window-controls,.queue-bar,.queue-panel,.pref-grid,.playback-bar,.studio-tabs,.qb-tabs'
    )) {
      if (!el.clientWidth || !el.checkVisibility({ visibilityProperty: true })) continue
      const { left, top, right, bottom } = el.getBoundingClientRect()
      if (left < -1 || right > innerWidth + 1 || top < -1 || bottom > innerHeight + 1)
        problems.push([el.className, innerWidth, innerHeight, left, top, right, bottom])
    }
    return problems
  })
  assert.deepEqual(outside, [], label + ' escaped ' + JSON.stringify(outside))
}

async function reopen(w, open, name) {
  await open(name)
  const dialog = w.locator(panel).first()
  await dialog.waitFor()
  await dialog.evaluate(async (el) => {
    const backdrop = el.parentElement
    const layer = backdrop.parentElement
    await Promise.allSettled([...backdrop.getAnimations(), ...el.getAnimations()].map((a) => a.finished))
    const measure = () => {
      const r = el.getBoundingClientRect()
      return [Number(getComputedStyle(backdrop).opacity), r.left, r.top, r.width, r.height]
    }
    // Freeze the actual exit between frames and read the reopening in the
    // first DOM commit, before a screenshot could finish the animation.
    const sample = (window.layerSample = {})
    new MutationObserver((_, observer) => {
      if (layer.inert) {
        for (const node of [backdrop, el]) {
          for (const a of node.getAnimations()) {
            if (a.constructor !== Animation) continue
            a.pause()
            a.currentTime = a.effect.getTiming().duration * 0.78
          }
        }
        sample.before = measure()
      } else {
        sample.after = measure()
        observer.disconnect()
      }
    }).observe(layer, { attributes: true, attributeFilter: ['inert'] })
  })
  await open('')
  await w.waitForFunction(() => window.layerSample.before)
  await open(name)
  await w.waitForFunction(() => window.layerSample.after)
  const { before, after } = await w.evaluate(() => window.layerSample)
  assert.ok(before[0] > 0 && before[0] < 0.8, name + ' missed exit')
  for (const [i, n] of before.entries())
    assert.ok(Math.abs(n - after[i]) < (i === 0 ? 0.03 : 1), name + ' jumped ' + before + ' / ' + after)
  await open('')
  await w.locator('.popup-layer > .backdrop').first().waitFor({ state: 'detached' })
}

async function changePages(w, selector, resize) {
  await w.locator(selector).first().waitFor({ state: 'attached' })
  const count = await w.evaluate(async (selector) => {
    const tabs = [...document.querySelectorAll(selector)].filter(
      (b) => !b.disabled && b.checkVisibility({ visibilityProperty: true })
    )
    for (const b of [...tabs, ...tabs.slice().reverse()]) {
      if (!b.isConnected) throw Error('Trigger lost during switch: ' + selector)
      b.click()
      await new Promise((r) => requestAnimationFrame(r))
    }
    return tabs.length
  }, selector)
  assert.ok(count > 1, selector)
  for (const [i, size] of [
    [1010, 700],
    [789, 530],
    [691, 491],
    [630, 431],
    [525, 364],
    [385, 268],
    [345, 245],
    [475, 345],
    [695, 530],
    [1280, 720]
  ].entries()) {
    await w.evaluate(
      ([selector, i]) => {
        const buttons = [...document.querySelectorAll(selector)].filter(
          (el) => el.checkVisibility({ visibilityProperty: true }) && !el.disabled
        )
        buttons.at(i % 2 ? 0 : -1)?.click()
      },
      [selector, i]
    )
    await frame(w)
    await resize(...size)
    // The marker may be in flight. It must stay inside the tab strip.
    await frame(w)
    const issues = await w.evaluate(() => {
      const issues = []
      for (const mark of document.querySelectorAll('.page-tabs > .slide-mark')) {
        const group = mark.parentElement
        if (
          !mark.offsetHeight ||
          mark.closest('[inert]') ||
          !mark.checkVisibility({ visibilityProperty: true })
        )
          continue
        const r = mark.getBoundingClientRect(),
          box = group.getBoundingClientRect()
        if (r.left < box.left - 2 || r.right > box.right + 2)
          issues.push([group.className, r.left - box.left, r.right - box.right])
        for (const el of group.querySelectorAll(':scope > button:not([aria-hidden=true])')) {
          if (
            el.clientWidth &&
            el.checkVisibility({ visibilityProperty: true }) &&
            (el.scrollWidth > el.clientWidth + 2 || el.scrollHeight > el.clientHeight + 2)
          )
            issues.push(el.textContent)
        }
      }
      return issues
    })
    assert.deepEqual(issues, [], selector + ' ' + size + ' ' + JSON.stringify(issues))
  }
  return count
}

export async function exerciseTransitions({ w, win, nav, open, panels, dpi, en }) {
  await w.emulateMedia({ reducedMotion: 'no-preference' })
  await win.evaluate((b) => b.webContents.setBackgroundThrottling(false))
  await w.waitForFunction((n) => Math.abs(devicePixelRatio - n) < 0.02, dpi)
  const next = w.locator(panel).first()
  const sizes = [
    [980, 625],
    [820, 480],
    [691, 455],
    [690, 445],
    [580, 390],
    [460, 326],
    [345, 245],
    [460, 328],
    [690, 490],
    [1280, 720]
  ]
  const menuButton = w.getByRole('button', { name: en ? 'Main menu' : '主菜单', exact: true })
  await open('queue')
  await next.waitFor()
  for (const size of [
    [1040, 680],
    [910, 600],
    [790, 523],
    [691, 491],
    [690, 490],
    [790, 523],
    [910, 600],
    [1040, 680]
  ]) {
    await win.evaluate((b, size) => b.setContentSize(...size), size)
    await frame(w)
    await frame(w)
    await assertBounds(w, 'native ' + size)
  }
  await open('')
  await next.waitFor({ state: 'detached' })
  const cdp = await w.context().newCDPSession(w)
  const resize = async (width, height) => {
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor: dpi,
      mobile: false,
      screenWidth: 2560,
      screenHeight: 1440
    })
    await frame(w)
  }
  await resize(1280, 720)
  await menuButton.click()
  await w.locator(menu).waitFor()
  await w.evaluate(() => {
    new MutationObserver((_, obs) => {
      const copy = document.querySelector('.menu-exit')
      if (!copy) return
      for (const a of copy.getAnimations()) {
        a.pause()
        a.currentTime = 27
      }
      obs.disconnect()
    }).observe(document.body, { childList: true, subtree: true })
  })
  await w.keyboard.press('Escape')
  await w.locator('.menu-exit').first().waitFor({ state: 'attached' })
  await resize(345, 245)
  await w.locator('.menu-exit').first().waitFor({ state: 'detached' })
  assert.ok(await menuButton.evaluate((el) => el === document.activeElement))
  // The short dialog scrolls the heading with its content. The first exit
  // frame must keep that position while giving focus back to the page.
  await w.evaluate(() => { void window.light.send({ type: 'mixFile', action: 'trash', model: 1 }) })
  const decision = w.locator('dialog.decision[open]')
  const before = await decision.evaluate(async (el) => {
    await Promise.allSettled(el.getAnimations().map(a => a.finished))
    const card = el.querySelector('.decision-card')
    card.scrollTop = card.scrollHeight
    new MutationObserver((_, observer) => {
      const exit = document.querySelector('[data-surface-exit] .decision-card')
      if (!exit) return
      window.decisionExit = [exit.scrollTop, !!exit.closest('[inert]')]
      observer.disconnect()
    }).observe(document.body, { childList: true, subtree: true })
    return card.scrollTop
  })
  assert.ok(before > 0)
  await w.keyboard.press('Escape')
  await decision.waitFor({ state: 'detached' })
  await w.waitForFunction(() => window.decisionExit)
  assert.deepEqual(await w.evaluate(() => window.decisionExit), [before, true])
  await w.locator('[data-surface-exit]').waitFor({ state: 'detached' })
  assert.ok(await menuButton.evaluate((el) => el === document.activeElement))
  await resize(1280, 720)
  for (const name of ['queue', 'settings:network', 'info', 'effects', 'playbackTools', 'sourceLogin'])
    await reopen(w, open, name)
  console.log('PASS interrupted dialogs and menu', dpi)
  const groups = [
    ['', '.library > aside button.nav:not(.playlist-nav)'],
    ['', '.music-tabs > button:not(.page-tab-more)'],
    ['queue', '.qb-tabs > button:not(.page-tab-more)'],
    ['settings:network', '.pref-side button[data-page]'],
    ['effects', '.studio-tabs button'],
    ['playbackTools', '.playback-tools nav button']
  ]
  const visits = []
  for (const [name, selector] of groups) {
    if (name) {
      await open(name)
      await next.waitFor()
    } else if (selector.includes('music-tabs')) {
      await w
        .locator('aside')
        .getByRole('button', { name: en ? 'Local music' : '本地音乐', exact: true })
        .first()
        .press('Enter')
    }
    await frame(w)
    visits.push(await changePages(w, selector, resize))
    if (name) {
      await open('')
      await w.locator('.popup-layer > .backdrop').first().waitFor({ state: 'detached' })
    }
  }
  assert.equal(visits[0], await nav.count())
  console.log('PASS rapid navigation', dpi, visits)
  const matrix = [...panels, 'sourceLogin', 'foliaSegmentation', 'donate']
  for (const name of matrix) {
    await open(name)
    const selector = name === 'commands' || name === 'donate' ? 'dialog[open]' : panel
    const dialog = w.locator(selector).first()
    await dialog.waitFor()
    for (const size of sizes) {
      await resize(...size)
      await assertBounds(w, name + ' ' + size)
      if (name === 'sourceChoice' && size[0] === 345) {
        const cancel = dialog.locator('.source-actions .pill:not(.primary)')
        await cancel.click({ trial: true })
      }
    }
    await open('')
    await w.locator('.popup-layer > .backdrop,dialog[open]').first().waitFor({ state: 'detached' })
  }
  console.log('PASS resizing', dpi, matrix.length, 'panels')
  await open('sleepTimer')
  await next.waitFor()
  const measured = []
  for (const size of [
    [1366, 768],
    [1920, 1080],
    [2560, 1440],
    [690, 490],
    [460, 327],
    [345, 245]
  ]) {
    await resize(...size)
    const metrics = await w.evaluate(() => [innerWidth, innerHeight, devicePixelRatio])
    // Chromium rounds physical pixels at fractional scale (e.g. 345 CSS
    // pixels may report 346 at 125%). Always measure overflow against the
    // live viewport and validate scale independently.
    assert.ok(
      size.every((n, i) => Math.abs(metrics[i] - n) <= 1),
      'unexpected viewport ' + metrics
    )
    assert.ok(Math.abs(metrics[2] - dpi) < 0.01)
    measured.push(metrics[0] + 'x' + metrics[1])
    await assertBounds(w, 'display ' + size)
  }
  await open('')
  await w.locator('.popup-layer > .backdrop').first().waitFor({ state: 'detached' })
  console.log('PASS measured sizes', dpi, measured.join(' '))
  await cdp.send('Emulation.clearDeviceMetricsOverride')
  await cdp.detach()
  await w.emulateMedia({ reducedMotion: 'reduce' })
  await menuButton.click()
  await w.locator(menu).waitFor()
  await w.keyboard.press('Escape')
  await w.locator(menu).waitFor({ state: 'detached' })
  assert.equal(await w.locator('.menu-exit').count(), 0)
  await open('queue')
  await next.waitFor()
  await open('')
  await next.waitFor({ state: 'detached' })
  assert.equal(await w.locator('.popup-layer[inert] > .queue-screen').count(), 0)
}
