import assert from 'node:assert/strict'

// 测量用户实际可见的帧，同时检查最终稳定状态。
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

// 模拟说明换行和异步配置到达。暂停真实外框动画后反向调整，比较每次交接前后的四条边。
async function checkSurfaceRetarget(menu) {
  const frames = await menu.evaluate(async el => {
    const paint = () => new Promise(resolve => requestAnimationFrame(resolve))
    const size = () => {
      const r = el.getBoundingClientRect()
      return [r.left, r.top, r.right, r.bottom]
    }
    const motion = () => el.getAnimations().find(a => a.constructor === Animation &&
      a.effect.getKeyframes()[0].scale)
    await Promise.allSettled(el.getAnimations().map(a => a.finished))
    await paint()
    const trace = []
    for (const width of ['300.5px', '265.75px', '293.25px', '']) {
      const from = size()
      const previous = motion()
      el.style.width = width
      let next
      for (let n = 0; n < 8; n++) {
        await paint()
        next = motion()
        if (next && next !== previous) break
      }
      if (!next || next === previous) throw Error('missing resize transition ' + width)
      next.pause()
      next.currentTime = 0
      const first = size()
      next.currentTime = 37
      trace.push({ from, first, mid: size() })
    }
    return trace
  })
  for (const { from, first, mid } of frames) {
    const delta = Math.max(...first.map((v, i) => Math.abs(v - from[i])))
    assert.ok(delta < 0.2, 'interrupted surface changed by ' + delta + 'px ' + JSON.stringify(frames))
    assert.ok(first.some((v, i) => Math.abs(v - mid[i]) > 0.2), 'surface did not move')
  }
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
    // 在帧间暂停真实退场，首次 DOM 提交时立即读取重开状态，避免截图期间动画已经结束。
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
    // 移动中的标记也必须留在标签条内。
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
  // 实际桌面的初始比例由系统决定，后续单独核对模拟视口的实际 DPR。
  const native = await w.evaluate(() => devicePixelRatio)
  assert.ok(native > 0)
  if (!process.env.LIGHTMUSIC_UI_DESKTOP) assert.ok(Math.abs(native - dpi) < 0.02)
  console.log('BACKEND native DPR', native, 'simulated DPR', dpi)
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
  // 在尺寸观察器下一次回调前读取同一帧，不能短暂沿用宽窗口的绝对坐标。
  const queueBounds = await next.evaluate(async el => {
    const layer = el.parentElement
    await Promise.allSettled(el.getAnimations().map(a => a.finished))
    const original = layer.style.cssText
    try {
      return [[580, 390], [345, 245], [460, 326]].map(([width, height]) => {
        layer.style.width = width + 'px'
        layer.style.height = height + 'px'
        const box = el.getBoundingClientRect(), area = layer.getBoundingClientRect()
        return [box.left - area.left, box.top - area.top, area.right - box.right, area.bottom - box.bottom]
      })
    } finally {
      layer.style.cssText = original
    }
  })
  assert.ok(queueBounds.flat().every(edge => edge >= 11), 'queue insets ' + JSON.stringify(queueBounds))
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
    // 窗口管理器异步确认边界，不能只测旧窗口的下一帧。
    await w.waitForFunction(([width, height]) =>
      Math.abs(innerWidth - width) < 6 && Math.abs(innerHeight - height) < 6, size)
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
  await checkSurfaceRetarget(w.locator(menu))
  // 仅移动锚点，不改变菜单尺寸，旧动画也应解除。
  await resize(1060, 720)
  await frame(w)
  assert.equal(await w.locator(menu).evaluate(el => el.getAnimations().some(a =>
    a.constructor === Animation && a.playState === 'paused')), false)
  await assertBounds(w, 'reanchored menu')
  // 重新定位后下一次内容更换仍需从当前边框过渡，覆盖工具面板使用的右下角缩放原点。
  await w.locator(menu).evaluate(el => { el.style.transformOrigin = 'right bottom' })
  await checkSurfaceRetarget(w.locator(menu))
  await w.locator(menu).evaluate(el => { el.style.removeProperty('transform-origin') })
  await resize(1280, 720)
  console.log('PASS interrupted surface geometry', dpi)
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
  // 矮弹窗的标题随内容滚动。退场首帧应保持该位置，并将焦点归还页面。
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
    console.log('Reflow navigation', selector)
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
    // 分数缩放时 Chromium 对物理像素取整，如 345 CSS 像素在 125% 下可能报 346。始终按实时视口测溢出，
    // 并独立核对缩放。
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
