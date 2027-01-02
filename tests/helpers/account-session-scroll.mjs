import assert from 'node:assert/strict'

export const sessionSources = ['QQ', 'KG']

async function checkBoth(w) {
  await w.locator('main').waitFor()
  for (const source of sessionSources) await w.locator('.account-nav[data-source="' + source + '"]').waitFor({ state: 'attached' })
  assert.ok(await w.evaluate(async sources => {
    const status = await window.light.sourceAccount({ op: 'status' })
    return sources.every(source => status.accounts.some(item => item.source === source && item.phase === 'active'))
  }, sessionSources))
}

// 高而窄时会话独立滚动，短窗口由账号页统一滚动。只读检查，不触发验证、续期或退出。
export async function checkAccountScroll({ w, errors, resize, frame, check }) {
  const inner = '.account-session-scroll'
  const results = '.account-results'
  const outer = '.account-viewport'
  const toggle = w.locator('.account-session-toggle')
  const offset = selector => w.locator(selector).evaluate(node => node.scrollTop)
  const position = async (selector, y) => {
    await w.locator(selector).evaluate((el, y) => { el.scrollTop = y }, y)
    await frame()
    assert.ok(Math.abs(await offset(selector) - y) < 1, selector + ' setup')
  }
  const verify = async (selector, y) => {
    const top = await offset(selector)
    assert.ok(Math.abs(top - y) < 1, selector + ' expected ' + y + ' received ' + top)
  }
  const choose = async source => {
    const nav = '.account-nav[data-source="' + source + '"]'
    await w.locator(nav).click()
    await w.locator(nav + '[aria-current=page]').waitFor()
    await w.locator('.account-results[aria-busy=false] [data-item]').first().waitFor()
    await frame()
  }
  const expand = async () => {
    if (await toggle.getAttribute('aria-expanded') === 'false') await toggle.press('Space')
    await w.locator(inner + ' .account-session').waitFor()
    await frame()
    // 列表边缘是滚动时间线，只有折叠容器自身的尺寸过渡需要等到结束。
    await w.locator('#account-session-panel .disclosure').evaluate(async node => {
      await Promise.allSettled(node.getAnimations().filter(a => a instanceof CSSTransition).map(a => a.finished))
    })
    await frame()
  }
  const button = selector => w.locator(selector + ' + .list-return .back-to-top')
  const unblocked = async selector => {
    await button(selector).waitFor()
    const ok = await button(selector).evaluate(async node => {
      await Promise.allSettled(node.parentElement.getAnimations().map(a => a.finished))
      const b = node.getBoundingClientRect()
      if (!node.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2))) return false
      const scope = node.closest('.account-content')
      for (const other of scope.querySelectorAll('.session-actions button, .account-heading button, .account-tabs button, .recommendation-choices button, .account-toolbar button')) {
        // 只比较滚动区内实际露出的部分。卷出列表的行仍有布局坐标，但不能遮住外部标题栏。
        const r = other.getBoundingClientRect()
        const clip = other.closest('.account-viewport, .account-results.scroll')?.getBoundingClientRect() ?? r
        if (Math.min(b.right, r.right, clip.right) > Math.max(b.left, r.left, clip.left) + 1 &&
            Math.min(b.bottom, r.bottom, clip.bottom) > Math.max(b.top, r.top, clip.top) + 1) return false
      }
      return true
    })
    assert.ok(ok, selector + ' button overlaps controls')
  }
  await checkBoth(w)
  await resize(1120, 790)
  await choose('QQ')
  await expand()
  await check(inner, { compact: true })
  await w.keyboard.press('Escape')
  await w.locator('.account-session-toggle[aria-expanded=false]:focus').waitFor()
  await w.evaluate(() => window.light.send({ type: 'settings', patch: { language: 'en' } }))
  await resize(690, 1446, 2)
  await choose('KG')
  await expand()
  await w.locator(inner + '[data-return-space]').waitFor()
  await position(results, 210)
  await position(inner, 70)
  await unblocked(inner)
  await button(inner).hover()
  // 长昵称会增加行数，滚轮增量还会受应用缩放影响。逐次核对内层有前进且外层未动。
  const end = await w.locator(inner).evaluate(el => el.scrollHeight - el.clientHeight)
  let y = await offset(inner)
  assert.ok(end > y + 1)
  console.log('Session wheel', y, end)
  while (y < end - 1) {
    await w.mouse.wheel(0, 120)
    await w.waitForFunction(([selector, before]) => document.querySelector(selector).scrollTop > before, [inner, y])
    await verify(results, 210)
    y = await offset(inner)
  }
  await w.waitForFunction(selector => {
    const el = document.querySelector(selector)
    return el.scrollTop + el.clientHeight >= el.scrollHeight - 1
  }, inner)
  await w.mouse.wheel(0, 120)
  await frame()
  await verify(results, 210)
  await check(inner, { keyboard: true, en: true })
  await verify(results, 210)
  // 同时改尺寸和缩放时可能短暂经过合并布局。标题换行的中间位置不能写回分栏。
  await resize(806, 1300, 1.75)
  await resize(690, 1446, 2)
  await verify(results, 210)
  // 会话回顶后立即切到统一滚动区，再分栏。容器焦点随滚动权交接，结果列表不应回到首行。
  await resize(806, 1300, 2)
  await w.locator(outer + ':focus').waitFor()
  await resize(690, 1446, 2)
  await w.locator(results + '.scroll:focus').waitFor()
  await verify(results, 210)
  await position(inner, 90)
  await choose('QQ')
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false')
  await verify(results, 0)
  await position(results, 95)
  await choose('KG')
  assert.equal(await toggle.getAttribute('aria-expanded'), 'true')
  await expand()
  await verify(inner, 90)
  await verify(results, 210)
  await button(inner).click()
  await button(inner).waitFor({ state: 'detached' })
  await w.locator(inner + '[data-returning]').waitFor({ state: 'detached' })
  await verify(inner, 0)
  await verify(results, 210)
  await choose('QQ')
  await verify(results, 95)
  await choose('KG')
  await verify(inner, 0)
  await verify(results, 210)
  console.log('PASS independent session, siblings and per-source return')

  for (const [width, height, zoom] of [[870, 622, 1.25], [920, 640, 1.5], [880, 620, 1.75], [880, 620, 2], [690, 490, 2]]) {
    await resize(width, height, zoom)
    await w.locator(outer).waitFor()
    // 退出帧可保留节点，旧按钮必须立即不可点击，过渡结束后移除。
    for (const child of [inner, results]) {
      assert.ok(await button(child).evaluateAll(nodes => nodes.every(node => node.closest('[inert]'))))
      await button(child).waitFor({ state: 'detached' })
      assert.equal(await button(child).count(), 0)
    }
    console.log('Viewport', zoom, await w.evaluate(() => [innerWidth, innerHeight, devicePixelRatio]))
    await check(outer, { keyboard: zoom === 1.75, en: true, last: ':scope > .account-results' })
    if (zoom !== 2 || width !== 880) continue
    for (const y of [64, 80, 130, 154, 175, 190, 214]) {
      await position(outer, y)
      await unblocked(outer)
    }
    await position(outer, 210)
    await choose('QQ')
    await position(outer, 124)
    await choose('KG')
    await verify(outer, 210)
    await choose('QQ')
    await verify(outer, 124)
    await choose('KG')
    await verify(outer, 210)
    console.log('PASS compact account return')
  }
  await choose('QQ')
  await choose('KG')
  await verify(outer, 0)

  // 跨过短窗口断点时，统一滚动区和独立滚动区相对于各自的内容起点定位。
  const inset = selector => w.locator(outer).evaluate((node, selector) =>
    node.querySelector(selector).getBoundingClientRect().top - node.getBoundingClientRect().top + node.scrollTop, selector)
  await position(outer, (await inset(inner)) + 85)
  await choose('QQ')
  await resize(690, 1446, 2)
  await choose('KG')
  await expand()
  await verify(inner, 85)
  await verify(results, 0)
  await choose('QQ')
  await resize(880, 620, 2)
  await choose('KG')
  await expand()
  await verify(outer, (await inset(inner)) + 85)
  await position(outer, (await inset(results)) + 190)
  for (let cycle = 0; cycle < 3; cycle++) {
    await resize(690, 1446, 2)
    await w.locator('.account-results.scroll').waitFor()
    await verify(results, 190)
    await resize(880, 620, 2)
    await w.locator(outer).waitFor()
    await verify(outer, (await inset(results)) + 190)
    await frame()
    await verify(outer, (await inset(results)) + 190)
  }
  console.log('PASS split and combined offsets')

  await w.evaluate(() => window.light.send({ type: 'settings', patch: { language: 'zh', reduce: true } }))
  await w.emulateMedia({ reducedMotion: 'reduce', forcedColors: 'active' })
  await frame()
  await check(outer, { keyboard: true, last: ':scope > .account-results' })
  await checkBoth(w)
  assert.deepEqual(errors, [])
}
