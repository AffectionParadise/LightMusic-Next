import assert from 'node:assert/strict'

// 采样图像尺寸为零时计算样式仍可能显示滤镜。用真实底栏后的条纹比对渲染像素。
export async function checkGlass({ app, w, settings, snap }) {
  const dock = w.locator('.playback-bar')
  const glass = dock.locator('.bar-glass')
  const glow = glass.locator('.bar-light')
  const maps = glass.locator('#bar-rim feDisplacementMap')
  const scales = await maps.evaluateAll((nodes) => nodes.map((el) => el.getAttribute('scale')))
  assert.equal(scales.length, 2)
  const setScales = (values) =>
    maps.evaluateAll((nodes, values) => {
      nodes.forEach((el, i) => el.setAttribute('scale', values[i]))
    }, values)
  const box = await glass.boundingBox()
  const bounds = await dock.boundingBox()
  const { appearanceMode, reduce } = await w.evaluate(async () => (await window.light.initial()).prefs)
  const frame = () =>
    w.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
  const sample = async () => {
    await frame()
    // 在栏内空白处取样，避开走动的时钟。
    const data = await pixels(app, w, {
      x: Math.round(bounds.x + bounds.width * 0.23),
      y: Math.round(bounds.y),
      width: 96,
      height: Math.round(bounds.height)
    })
    const strip = (y) => data.subarray(y * 96 * 4, (y + 6) * 96 * 4)
    return [strip(2), strip(Math.round(bounds.height / 2) - 3), strip(Math.round(bounds.height) - 8)]
  }
  await w.mouse.move(20, 20)
  await glass.evaluate((el) => {
    const fixture = document.createElement('div')
    fixture.id = 'glass-test-pattern'
    fixture.style.cssText =
      'position:absolute;inset:auto 0 0;height:180px;z-index:3;pointer-events:none;background:repeating-linear-gradient(135deg,#101352 0 28px,#ffdfad 28px 56px)'
    el.closest('main').append(fixture)
  })
  try {
    const bent = await sample()
    await setScales([0, 0])
    const flat = await sample()
    const [top, center, bottom] = bent.map(
      (row, i) => row.reduce((sum, v, j) => sum + Math.abs(v - flat[i][j]), 0) / row.length
    )
    console.log('Glass displacement, absolute pixel delta (top/center/bottom)', top, center, bottom)
    assert.ok(
      Math.min(top, bottom) > 2 && center < 1,
      'Refraction should bend both edges and keep the center steady'
    )
    for (const fixed of scales) {
      await setScales([fixed, fixed])
      const [only] = await sample()
      const delta = only.reduce((sum, v, j) => sum + Math.abs(v - bent[0][j]), 0) / only.length
      assert.ok(delta > 0.25, 'Both refraction depths must contribute to the live edge')
    }
    await setScales(scales)
    await checkLighting({ app, w, glass, bounds, frame })
    await w.locator('#glass-test-pattern').evaluate((el) => {
      el.style.background =
        'radial-gradient(circle at 19% 72%,#d498ff 0 55px,transparent 56px),radial-gradient(circle at 43% 38%,#e65636 0 78px,transparent 79px),radial-gradient(circle at 69% 96%,#ed8a47 0 58px,transparent 59px),radial-gradient(circle at 88% 56%,#009cce 0 90px,transparent 91px),linear-gradient(115deg,#273f79,#45148c 40%,#132264)'
    })
    const x = box.x + box.width * 0.287,
      y = bounds.y + bounds.height * 0.17
    const path = glass.locator('#bar-outline')
    const rest = await path.getAttribute('d')
    const invalidations = await path.evaluate((node) => {
      const observer = new MutationObserver(() => {})
      observer.observe(node, { attributes: true, attributeFilter: ['d'] })
      for (let i = 0; i < 30; i++) window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }))
      const count = observer.takeRecords().length
      observer.disconnect()
      return count
    })
    assert.equal(invalidations, 0, 'Keyboard navigation should leave the resting lens intact')
    assert.deepEqual(await w.locator('.library-wrap').evaluate(el => {
      const lens = document.querySelector('.bar-glass')
      const result = []
      for (let i = 0; i < 3; i++) {
        el.dispatchEvent(new Event('scroll'))
        result.push(lens.hasAttribute('data-travel'))
      }
      return result
    }), [false, true, true])
    await w.waitForFunction(() => !document.querySelector('.bar-glass[data-travel]'))
    assert.match(await glass.evaluate(el => getComputedStyle(el).backdropFilter), /bar-rim/)
    const seek = dock.locator('.progress input')
    const slider = await seek.boundingBox()
    const rim = () =>
      pixels(app, w, { x: Math.round(x - 24), y: Math.round(bounds.y - 4), width: 48, height: 4 })
    const before = await rim()
    await w.mouse.move(x, y)
    await w.waitForFunction(() => document.querySelector('.bar-light')?.hasAttribute('data-lit'))
    assert.ok(
      Math.abs(
        (await glow.evaluate((el) => parseFloat(el.style.getPropertyValue('--light-x')))) - (x - box.x)
      ) < 2
    )
    await snap('bar-liquid-hover', glass)
    await w.mouse.down()
    try {
      assert.equal(await glow.getAttribute('data-pressed'), '')
      await w.waitForFunction(
        () => document.querySelector('.bar-light').style.getPropertyValue('--lift') === '1'
      )
      const raised = await rim()
      const delta = raised.reduce((sum, v, i) => sum + Math.abs(v - before[i]), 0) / before.length
      console.log('Glass lift, pixel delta above resting edge', delta)
      assert.ok(delta > 5, 'The pressed glass must visibly lift above the resting silhouette')
      assert.notEqual(await path.getAttribute('d'), rest)
      assert.deepEqual(await glass.boundingBox(), box)
      assert.deepEqual(await dock.boundingBox(), bounds)
      assert.deepEqual(await seek.boundingBox(), slider)
      await snap('bar-liquid-pressed', glass)
      // 沿拐角拖动，对边保持锚定。
      await w.mouse.move(bounds.x + 14, bounds.y + bounds.height / 2)
      await w.waitForFunction(() => {
        const path = document.querySelector('.bar-optics g use')
        const bar = document.querySelector('.playback-bar').getBoundingClientRect()
        const shape = path.getBoundingClientRect()
        return shape.left < bar.left - 1 && Math.abs(shape.right - bar.right) < 1
      })
      assert.deepEqual(await seek.boundingBox(), slider)
    } finally {
      await w.mouse.up()
    }
    assert.equal(await glow.getAttribute('data-pressed'), null)
    await w.mouse.move(10, 10)
    assert.equal(await glow.getAttribute('data-lit'), null)
    await w.waitForFunction(
      (rest) => document.querySelector('#bar-outline').getAttribute('d') === rest,
      rest
    )
    await snap('bar-liquid-detail', dock)
    await snap('bar-liquid-rest', glass)

    // 系统接管手势等情况会取消触摸，即使后续没有 pointerup，边缘也要回落。
    const touch = { pointerType: 'touch', pointerId: 31, isPrimary: true, clientX: x, clientY: y }
    await dock.dispatchEvent('pointerdown', touch)
    await w.waitForFunction(
      (rest) => document.querySelector('#bar-outline').getAttribute('d') !== rest,
      rest
    )
    await dock.dispatchEvent('pointercancel', touch)
    assert.equal(await glow.getAttribute('data-lit'), null)
    assert.equal(await glow.getAttribute('data-pressed'), null)
    await w.waitForFunction(
      (rest) => document.querySelector('#bar-outline').getAttribute('d') === rest,
      rest
    )

    // 各主题使用反差最大的颜色。透明边缘可全量反射，标签背景仍须保持对比度。
    for (const mode of ['light', 'dark']) {
      await settings({ appearanceMode: mode })
      await w.locator('main.' + mode).waitFor()
      await w.locator('#glass-test-pattern').evaluate(
        (el, bg) => {
          el.style.background = bg
        },
        mode === 'light' ? 'black' : 'white'
      )
      const center = (await sample())[1].filter((_, i) => i % 4 !== 3)
      const mean = center.reduce((sum, v) => sum + v, 0) / center.length
      assert.ok(mode === 'light' ? mean > 158 : mean < 115, mode + ' backdrop level ' + mean)
    }
  } finally {
    await setScales(scales)
    await w.locator('#glass-test-pattern').evaluate((el) => el.remove())
    await settings({ appearanceMode })
  }
  await checkGlassButtons({ app, w, snap, frame })
  await checkDockPopups({ w, dock, snap })
  await checkGlassThumb({ app, w, settings, snap }, 'progress')
  await settings({ reduce: true })
  await glow.waitFor({ state: 'detached' })
  assert.equal(await dock.locator('#bar-thumb, #bar-button, .bar-buttons').count(), 0)
  await w.locator('.bar-glass[data-lens]').waitFor()
  await dock.locator('.rate-button').click()
  await w.locator('.popup-menu').waitFor()
  assert.equal(await w.locator('.glass-flight, [data-glass-popup]').count(), 0)
  await w.keyboard.press('Escape')
  const resting = await glass.locator('#bar-outline').getAttribute('d')
  await w.mouse.move(bounds.x + bounds.width * 0.28, bounds.y + 8)
  await w.mouse.down()
  try {
    await frame()
    assert.equal(await glass.locator('#bar-outline').getAttribute('d'), resting)
  } finally {
    await w.mouse.up()
  }
  await settings({ reduce })
  await glow.waitFor({ state: 'attached' })
  try {
    await w.emulateMedia({ forcedColors: 'active' })
    await w.waitForFunction(
      () => getComputedStyle(document.querySelector('.bar-glass')).backdropFilter === 'none'
    )
  } finally {
    await w.emulateMedia({ forcedColors: 'none' })
  }
  await w.locator('.bar-glass[data-lens]').waitFor()
}

// 液态效果属于停靠栏。过去划过扬声器时短暂悬停会收起菜单并闪现第二层表面。
async function checkDockPopups({ w, dock, snap }) {
  const speed = dock.locator('.rate-button')
  const volume = dock.locator('.volume')
  const speaker = volume.locator('.btn')
  const output = volume.locator('output')
  const settled = w.locator('.menu-exit, .popup-layer[inert]')
  const transient = '.glass-flight, .glass-shadow, [data-glass-popup], [data-popup-light]'
  assert.equal(await w.locator('#volume-rim, #popup-rim, ' + transient).count(), 0)
  const observer = await w.evaluateHandle((selector) => {
    const added = []
    const opacity = []
    const monitor = new MutationObserver((changes) => {
      for (const change of changes) {
        if (change.type === 'attributes' && change.target.matches('.popup-layer[inert]')) {
          const panel = change.target.querySelector('.queue-panel')
          if (!panel) continue
          const sample = () => {
            if (!panel.isConnected) return
            opacity.push(
              Number(getComputedStyle(panel).opacity) * Number(getComputedStyle(panel.parentNode).opacity)
            )
            requestAnimationFrame(sample)
          }
          sample()
        }
        for (const el of change.addedNodes) {
          if (el.nodeType === Node.ELEMENT_NODE && (el.matches(selector) || el.querySelector(selector)))
            added.push(el.className)
        }
      }
    })
    monitor.observe(document.querySelector('main'), {
      subtree: true,
      childList: true,
      attributeFilter: ['inert']
    })
    return { monitor, added, opacity }
  }, transient)
  try {
    for (const [key, selector] of [
      [speed, '.popup-menu'],
      [dock.locator('.queue-trigger'), '.queue-panel'],
      [dock.locator('.effects-trigger'), '.studio']
    ]) {
      const panel = w.locator(selector)
      await key.click()
      await panel.waitFor()
      assert.ok(await panel.evaluate((el) => el.contains(document.activeElement)), selector + ' focus')
      assert.ok(await panel.evaluate((el) => !getComputedStyle(el).backdropFilter.includes('url(')))
      if (key === speed) {
        await speaker.hover()
        // 保持时间超过原先 165 毫秒的交接阈值。
        await w.waitForTimeout(250)
        assert.ok(await panel.isVisible())
        assert.equal(await output.isVisible(), false)
        assert.equal(await w.locator('.menu-exit').count(), 0)
        await snap('bar-speed-menu')
      } else {
        assert.ok(await dock.evaluate((el) => el.inert))
      }
      if (selector === '.queue-panel') await w.mouse.click(20, 78)
      else await w.keyboard.press('Escape')
      await panel.waitFor({ state: 'detached' })
      await settled.waitFor({ state: 'detached' })
      assert.ok(await key.evaluate((el) => document.activeElement === el), selector + ' return focus')
      if (key === speed) assert.equal(await output.isVisible(), false, 'No volume flash after Escape')
    }
    const opacity = await observer.evaluate(({ opacity }) => opacity)
    assert.ok(opacity.length > 0)
    for (let i = 1; i < opacity.length; i++)
      assert.ok(opacity[i] <= opacity[i - 1] + 0.001, 'Queue brightened during dismissal: ' + opacity)

    await speed.click()
    await w.keyboard.press('Escape')
    await speed.click()
    await w.locator('.popup-menu').waitFor()
    assert.equal(await w.locator('.menu-exit').count(), 0)
    await w.keyboard.press('Escape')
    await settled.waitFor({ state: 'detached' })
    await speaker.hover()
    await output.waitFor()
    assert.ok(await output.evaluate((el) => !getComputedStyle(el).backdropFilter.includes('url(')))
    // 真实指针斜穿间隙。locator.click() 跳转会漏掉曾导致数值提前隐藏的 pointerleave。
    const value = output.locator('.exact-readout')
    const box = await value.boundingBox()
    await w.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 18 })
    assert.ok(await value.evaluate((el) => el.matches(':hover')))
    await value.click()
    await output.locator('.exact-editor').waitFor()
    await w.keyboard.press('Escape')
    await output.locator('.exact-editor').waitFor({ state: 'detached' })
    await w.keyboard.press('Escape')
    await output.waitFor({ state: 'hidden' })
    await w.mouse.move(20, 20)
    assert.deepEqual(await observer.evaluate(({ added }) => added), [])
  } finally {
    await observer.evaluate(({ monitor }) => monitor.disconnect())
    await observer.dispose()
  }
}

// 用真实指针事件采样栏与控件之间的纹理。移动的轮廓不能成为命中目标。
async function checkGlassButtons({ app, w, snap, frame }) {
  const dock = w.locator('.playback-bar')
  const layer = dock.locator('.bar-buttons')
  const play = dock.locator('.center .play')
  const next = dock.locator('.center .play + button.btn')
  const lens = layer.locator('i').first()
  const map = dock.locator('#bar-button feDisplacementMap')
  const scale = await map.getAttribute('scale')
  const box = await play.boundingBox()
  const bounds = await next.boundingBox()
  const center = (b) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 })
  const settled = () =>
    w.waitForFunction(() => {
      const layer = document.querySelector('.bar-buttons')
      return (
        !layer.hidden &&
        layer.style.getPropertyValue('--bloom') === '1' &&
        layer.querySelector('i + i').hidden
      )
    })
  await play.hover()
  await settled()
  const hover = await lens.boundingBox()
  assert.ok(hover.width > box.width && Math.abs(center(hover).x - center(box).x) < 1)
  assert.deepEqual(await play.boundingBox(), box)
  const glint = layer.locator('#button-glint')
  const first = Number(await glint.getAttribute('cx'))
  await w.mouse.move(center(box).x + 10, center(box).y)
  await frame()
  assert.ok(Number(await glint.getAttribute('cx')) > first + 5)
  await w.mouse.down()
  try {
    await w.waitForFunction(
      () => document.querySelector('.bar-buttons').style.getPropertyValue('--force') === '1'
    )
    const held = await lens.boundingBox()
    assert.ok(held.width > hover.width + 5 && held.width > held.height)
    assert.deepEqual(await play.boundingBox(), box)
    assert.deepEqual(await next.boundingBox(), bounds)
    await snap('bar-glass-play', dock)
    // 移出按键再释放，让当前歌曲继续播放。
    await w.mouse.move(20, 20)
  } finally {
    await w.mouse.up()
  }
  await layer.waitFor({ state: 'hidden' })
  await play.hover()
  await settled()
  await w.mouse.move(center(bounds).x, center(bounds).y)
  // 交接中途两处命中区之间的空隙必须落在共享轮廓内。
  await w.waitForFunction(
    ([x, y]) => {
      const bar = document.querySelector('.playback-bar').getBoundingClientRect()
      return document.querySelector('#button-outline').isPointInFill(new DOMPoint(x - bar.x, y - bar.y))
    },
    [(center(box).x + center(bounds).x) / 2, center(box).y]
  )
  await settled()
  assert.ok(Math.abs(center(await lens.boundingBox()).x - center(bounds).x) < 1)
  assert.ok(await next.evaluate((el) => el.matches(':hover')))
  assert.ok(await layer.locator('#button-outline').evaluate((el) => el.getBBox().width < 45))
  await snap('bar-glass-next', dock)

  await layer.evaluate((el) => {
    const pattern = document.createElement('div')
    pattern.id = 'button-test-pattern'
    pattern.style.cssText =
      'position:absolute;inset:0;pointer-events:none;z-index:-1;background:repeating-linear-gradient(125deg,#87358e 0 6px,#1d6880 6px 12px)'
    el.before(pattern)
  })
  try {
    const clip = {
      x: Math.round(center(bounds).x) - 18,
      y: Math.round(center(bounds).y) - 18,
      width: 36,
      height: 36
    }
    await frame()
    const bent = await pixels(app, w, clip)
    await map.evaluate((el) => el.setAttribute('scale', '0'))
    await frame()
    const flat = await pixels(app, w, clip)
    const delta = bent.reduce((sum, v, i) => sum + Math.abs(v - flat[i]), 0) / bent.length
    console.log('Glass button, refraction delta', delta)
    assert.ok(delta > 3, 'The glass button must bend the backdrop')
  } finally {
    await map.evaluate((el, v) => el.setAttribute('scale', v), scale)
    await dock.locator('#button-test-pattern').evaluate((el) => el.remove())
    await w.mouse.move(20, 20)
  }
  await layer.waitFor({ state: 'hidden' })
}

// 同时核对透镜下的实际填充与 CSS 位置。玻璃可伸缩，滑杆有效行程不可变。
export async function checkGlassThumb({ app, w, settings, snap }, kind) {
  const seek = kind === 'progress'
  const host = w.locator(seek ? 'footer .seek-rail' : 'footer .volume')
  const input = host.locator('input[type="range"]')
  const lens = w.locator('#bar-thumb feDisplacementMap')
  const scale = await lens.getAttribute('scale')
  const { volume, mute } = await w.evaluate(async () => (await window.light.initial()).prefs)
  if (!seek) await host.hover()
  await input.hover()
  const measure = () =>
    input.evaluate(async (el) => {
      const host = el.parentElement
      const transitions = host
        .getAnimations({ subtree: true })
        .filter((a) => a.effect.target === host && a.effect.pseudoElement === '::after')
      await Promise.allSettled(transitions.map((a) => a.finished))
      const css = getComputedStyle(host, '::after')
      const bounds = host.getBoundingClientRect()
      const { x, y, width, height } = el.getBoundingClientRect()
      const k = parseFloat(getComputedStyle(el).getPropertyValue('--knob'))
      const value = (el.valueAsNumber - Number(el.min)) / (Number(el.max) - Number(el.min))
      const cx = x + k / 2 + (width - k) * value
      const cy = y + height / 2
      return {
        cx,
        cy,
        value,
        error: Math.hypot(cx - bounds.x - parseFloat(css.left), cy - bounds.y - parseFloat(css.top)),
        width: parseFloat(css.width) * parseFloat(css.scale) * new DOMMatrix(css.transform).a,
        height: parseFloat(css.height) * parseFloat(css.scale) * new DOMMatrix(css.transform).d,
        visible: css.visibility === 'visible' && css.opacity === '1',
        hidden: css.visibility === 'hidden' && css.opacity === '0'
      }
    })
  const hover = await measure()
  assert.ok(
    hover.visible && hover.width >= 11 && hover.width <= 14 && hover.height >= 10 && hover.height <= 12 && hover.error < 1,
    kind + ' hover ' + JSON.stringify(hover)
  )
  const box = await input.boundingBox()
  // 窄栏中音量滑杆移到浮层。移出时透镜也应走完淡出，不能被 display:none 突然切断。
  const exit = await host.evaluateHandle((el) => {
    const state = { faded: false }
    const observe = (event) => {
      if (event.target !== el || event.pseudoElement !== '::after' || event.propertyName !== 'opacity') return
      if (getComputedStyle(el, '::after').opacity !== '0') return
      state.faded = true
      el.removeEventListener('transitionend', observe)
    }
    el.addEventListener('transitionend', observe)
    return state
  })
  await w.mouse.down()
  try {
    await w.waitForFunction(
      () =>
        document.querySelector('footer [data-gripping]')?.style.getPropertyValue('--thumb-force') === '1'
    )
    const held = await measure()
    assert.ok(
      held.visible && held.width > hover.width + 1 && held.width < 16 && held.height > hover.height && held.height < 14 && held.error < 1,
      kind + ' press ' + JSON.stringify(held)
    )
    assert.deepEqual(await input.boundingBox(), box)
    await snap('bar-glass-' + kind)
    // 在小透镜内部采样，避免未折射的外围光晕稀释测量结果。
    const clip = { x: Math.round(held.cx) - 5, y: Math.round(held.cy) - 4, width: 10, height: 8 }
    const bent = await pixels(app, w, clip)
    await lens.evaluate((el) => el.setAttribute('scale', '0'))
    const flat = await pixels(app, w, clip)
    const delta = bent.reduce((sum, v, i) => sum + Math.abs(v - flat[i]), 0) / bent.length
    console.log('Glass thumb, refraction delta', kind, delta)
    assert.ok(delta > 2, kind + ' must magnify the rail')
    await lens.evaluate((el, v) => el.setAttribute('scale', v), scale)

    for (const end of [0, 1]) {
      await w.mouse.move(box.x + (end ? box.width - 1 : 1), held.cy)
      await w.waitForFunction((end) => {
        const input = document.querySelector('footer [data-gripping] > input[type="range"]')
        return input && input.valueAsNumber === Number(end ? input.max : input.min)
      }, end)
      const atEnd = await measure()
      assert.ok(atEnd.error < 1 && atEnd.visible, kind + ' endpoint ' + end)
    }
    if (seek) {
      await w.keyboard.press('Escape')
      assert.equal(await host.getAttribute('data-gripping'), null)
      assert.ok((await measure()).value < 1, 'Escape cancels the pending seek')
    }
  } finally {
    await w.mouse.up()
    await lens.evaluate((el, v) => el.setAttribute('scale', v), scale)
    if (!seek) await settings({ volume, mute })
    await w.mouse.move(20, 20)
  }
  await w.waitForFunction(
    () => !document.querySelector('footer [data-gripping], footer [style*="--thumb-force"]')
  )
  assert.ok((await measure()).hidden, kind + ' lens must disappear after leaving')
  assert.ok(await exit.evaluate((state) => state.faded), kind + ' lens did not finish fading out')
  await exit.dispose()
}

// 在透镜下滚动交替面板，保持轮廓外的条带不变，让投影成为影响该处像素的唯一因素。
async function checkLighting({ app, w, glass, bounds, frame }) {
  const fixture = w.locator('#glass-test-pattern')
  const shine = glass.locator('#bar-rim [result="shine"]')
  const matrix = await shine.getAttribute('values')
  await fixture.evaluate((el, bounds) => {
    el.style.background = '#f8f8f8'
    const viewport = document.createElement('div')
    viewport.style.cssText = 'position:absolute;left:0;right:0;overflow:hidden'
    viewport.style.top = bounds.y - el.getBoundingClientRect().y + 'px'
    viewport.style.height = bounds.height + 'px'
    const panels = document.createElement('div')
    panels.style.cssText =
      'width:200%;height:100%;background:linear-gradient(90deg,#0b0c12 25%,#fff 25% 50%,#0b0c12 50% 75%,#fff 75%)'
    viewport.append(panels)
    el.append(viewport)
  }, bounds)
  const sample = async () => {
    await frame()
    const rect = {
      x: Math.round(bounds.x),
      y: Math.round(bounds.y + bounds.height - 5),
      width: Math.round(bounds.width),
      height: 10
    }
    const data = await pixels(app, w, rect)
    const mean = (x, y) => {
      let n = 0
      for (let i = y; i < y + 3; i++) {
        for (let j = x; j < x + 40; j++) {
          const p = (i * rect.width + j) * 4
          n += data[p] + data[p + 1] + data[p + 2]
        }
      }
      return n / 360
    }
    return [0.28, 0.72].map((fraction) => {
      const x = Math.round(rect.width * fraction)
      return { rim: mean(x, 2), outside: mean(x, 6) }
    })
  }
  try {
    const [leftDark, rightBright] = await sample()
    await fixture.evaluate((el) => {
      const viewport = el.firstElementChild
      viewport.scrollLeft = viewport.clientWidth / 2
    })
    const [leftBright, rightDark] = await sample()
    await shine.evaluate((node) => node.setAttribute('values', Array(20).fill(0).join(' ')))
    const [leftMatte, rightMatte] = await sample()
    const highlight = leftBright.rim - leftMatte.rim
    const shadow = Math.min(leftDark.outside - leftBright.outside, rightDark.outside - rightBright.outside)
    console.log('Moving light, glint and exterior shadow deltas', highlight, shadow)
    assert.ok(
      highlight > 5 && highlight > rightDark.rim - rightMatte.rim + 3,
      'Glint should follow the bright panel'
    )
    assert.ok(shadow > 1, 'The bright panel should deepen the shadow outside the rim as it moves')
  } finally {
    await shine.evaluate((node, values) => node.setAttribute('values', values), matrix)
    await fixture.evaluate((el) => el.replaceChildren())
  }
}

// 隐藏窗口中 Chromium 的合成可能比 requestAnimationFrame 落后一帧。按 CSS 像素区域重新截图。
async function pixels(app, w, clip) {
  const png = await w.screenshot({ clip, scale: 'css' })
  const bytes = await app.evaluate(({ nativeImage }, data) => {
    const image = nativeImage.createFromBuffer(Buffer.from(data, 'base64'))
    return image.toBitmap().toString('base64')
  }, png.toString('base64'))
  const bitmap = Buffer.from(bytes, 'base64')
  assert.equal(bitmap.length, clip.width * clip.height * 4)
  return bitmap
}
