import assert from 'node:assert/strict'
import { mkdirSync, mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'

const profile = mkdtempDisposableSync(join(tmpdir(), 'lm-navigation-'))
const shots = resolve(process.env.LIGHTMUSIC_SHOTS || '.scratch/runs/navigation-motion')
mkdirSync(shots, { recursive: true })
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const prefs = {
  reduce: false,
  followOS: false,
  autoCheckUpdates: false,
  autoResume: false,
  suggest: false,
  hotSearch: false
}
writeFileSync(join(profile.path, 'library.json'), JSON.stringify({ version: 1, prefs }))
const scale = process.argv.includes('--150') ? 1.5 : 1
const app = await electron.launch({
  env,
  args: [resolve('.'), '--mute-audio', '--disable-audio-output', '--force-device-scale-factor=' + scale]
})
try {
  const w = await app.firstWindow()
  w.setDefaultTimeout(6500)
  const errors = []
  w.on('pageerror', (e) => errors.push(e.message))
  await w.emulateMedia({ reducedMotion: 'no-preference' })
  await w.waitForSelector('main:not(.reduce)')
  const win = await app.browserWindow(w)
  await win.evaluate((win) => win.setContentSize(1150, 714))
  await w.getByRole('button', { name: '设置', exact: true }).first().click()
  const open = async (id) => {
    await w.locator('.pref-grid nav [data-page="' + id + '"]').click()
    await w.locator('.pref-page[data-page="' + id + '"]').waitFor()
    await w.evaluate(() => document.fonts.ready)
  }
  const anchors = w.locator('.pref-anchors')
  const page = w.locator('.pref-page')
  const trace = async (name) => {
    await open(name)
    await anchors.screenshot({ path: join(shots, name + '.png') })
    return anchors.evaluate(async (nav) => {
      const page = document.querySelector('.pref-page')
      const buttons = [...nav.querySelectorAll('button')]
      const mark = nav.querySelector('.slide-mark')
      const history = []
      const initial = new DOMMatrix(getComputedStyle(mark).transform).e
      const positions = [initial]
      const sample = () => {
        const selected = buttons.findIndex((b) => b.hasAttribute('aria-current'))
        if (selected !== history.at(-1)) history.push(selected)
      }
      const o = new MutationObserver(sample)
      o.observe(nav, { subtree: true, attributeFilter: ['aria-current'] })
      sample()
      const reached = () =>
        Math.abs(page.lastElementChild.getBoundingClientRect().top - page.getBoundingClientRect().top - 5) <= 1
      buttons.at(-1).click()
      const deadline = performance.now() + 4000
      do {
        await new Promise(requestAnimationFrame)
        positions.push(new DOMMatrix(getComputedStyle(mark).transform).e)
      } while ((!reached() || mark.getAnimations().length) && performance.now() < deadline)
      o.disconnect()
      return {
        history,
        last: buttons.length - 1,
        positions,
        done: reached(),
        first: buttons[0].offsetLeft,
        expected: buttons.at(-1).offsetLeft
      }
    })
  }
  const network = await trace('network')
  const appearance = await trace('appearance')
  for (const result of [network, appearance]) {
    assert.ok(result.done)
    assert.deepEqual(result.history, [0, result.last])
    assert.equal(result.positions[0], result.first)
    assert.equal(result.positions.at(-1), result.expected)
    assert.ok(
      result.positions.every((x, i, a) => !i || x >= a[i - 1] - 0.1),
      JSON.stringify(result)
    )
  }
  console.log('PASS single forward slide without rebound', network.history, appearance.history)
  const interrupted = await anchors.evaluate(async (nav) => {
    const page = document.querySelector('.pref-page')
    const buttons = [...nav.querySelectorAll('button')]
    const changes = []
    const observer = new MutationObserver(() =>
      changes.push(buttons.findIndex((b) => b.hasAttribute('aria-current')))
    )
    observer.observe(nav, { subtree: true, attributeFilter: ['aria-current'] })
    const origin = page.scrollTop
    const deadline = performance.now() + 4000
    buttons[0].click()
    while (page.scrollTop === origin && performance.now() < deadline)
      await new Promise(requestAnimationFrame)
    buttons[2].click()
    const distance = () =>
      Math.abs(page.children[2].getBoundingClientRect().top - page.getBoundingClientRect().top - 5)
    while (distance() > 1 && performance.now() < deadline) await new Promise(requestAnimationFrame)
    observer.disconnect()
    return { changes, distance: distance() }
  })
  assert.deepEqual(interrupted.changes, [0, 2])
  assert.ok(interrupted.distance <= 1)
  await page.hover()
  await w.mouse.wheel(0, -120)
  await w.waitForFunction(
    () => document.querySelectorAll('.pref-anchors button')[2].ariaCurrent !== 'location'
  )
  // 在同一文档中等到首个移动帧就中断。跨进程等待点击返回后才采样可能已到终点。
  const probe = await anchors.evaluateHandle(nav => {
    const page = document.querySelector('.pref-page')
    const button = nav.querySelector('button:last-of-type')
    const interrupt = async () => {
      const origin = page.scrollTop
      const deadline = performance.now() + 4000
      while (page.scrollTop <= origin && performance.now() < deadline) await new Promise(requestAnimationFrame)
      page.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
      const top = page.scrollTop
      for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame)
      return { moved: top > origin, drift: page.scrollTop - top, atLast: button.hasAttribute('aria-current') }
    }
    let result
    button.addEventListener('click', () => { result = interrupt() }, { once: true })
    return () => result
  })
  await anchors.getByRole('button').last().click()
  const stopped = await probe.evaluate(read => read())
  await probe.dispose()
  assert.ok(stopped.moved && !stopped.atLast && Math.abs(stopped.drift) < 1, JSON.stringify(stopped))
  console.log('PASS retarget while scrolling, then follow the mouse wheel')

  const style = (group) =>
    group.evaluate((el) => {
      const rail = getComputedStyle(el)
      const mark = getComputedStyle(el, '::before')
      const active = getComputedStyle(el.querySelector('[aria-pressed=true]'))
      return [
        rail.backgroundColor,
        rail.boxShadow,
        rail.borderRadius,
        rail.padding,
        mark.backgroundColor,
        mark.borderRadius,
        mark.transitionProperty,
        mark.transitionDuration,
        mark.transitionTimingFunction,
        active.color
      ]
    })
  await open('general')
  const volume = w.locator('[data-pref="volumeMode"] .segments')
  await volume.waitFor()
  const reference = await style(volume)
  await volume.screenshot({ path: join(shots, 'volume.png') })
  const scopes = w.locator('.shortcut-scopes')
  for (const en of [false, true]) {
    if (en) {
      await w.evaluate(() =>
        window.light.send({
          type: 'settings',
          patch: { language: 'en', appearanceMode: 'light', theme: 'day' }
        })
      )
      await win.evaluate((win) => win.setContentSize(690, 530))
      await w.waitForSelector('main.light')
    }
    await open('shortcuts')
    await scopes.waitFor()
    if (!en) {
      // 音量设置可以换行，标记同时调整位置和尺寸。快捷键范围固定一行，只平移。
      // 逐个属性比较时长和缓动，避免把两种定位方式误判成外观差异。
      const scopeStyle = await style(scopes)
      assert.equal(scopeStyle[6], 'translate')
      assert.equal(reference[6], 'left, top, width, height')
      assert.deepEqual(reference, [
        ...scopeStyle.slice(0, 6), reference[6],
        Array(4).fill(scopeStyle[7]).join(', '),
        Array(4).fill(scopeStyle[8]).join(', '),
        scopeStyle[9]
      ])
    }
    const buttons = scopes.getByRole('button')
    assert.equal(await scopes.locator('[tabindex="0"]').count(), 1)
    await scopes.screenshot({ path: join(shots, en ? 'scopes-en.png' : 'scopes.png') })
    const motion = await scopes.evaluate(async (el) => {
      const geometry = () =>
        [...el.querySelectorAll('button')].map((b) => [
          b.offsetLeft,
          b.offsetWidth,
          b.scrollWidth - b.clientWidth
        ])
      const offset = () => parseFloat(getComputedStyle(el, '::before').translate)
      const before = geometry()
      el.lastElementChild.click()
      await new Promise(requestAnimationFrame)
      const slide = el.getAnimations({ subtree: true }).find((t) => t.transitionProperty === 'translate')
      if (!slide) return null
      slide.pause()
      slide.currentTime = slide.effect.getTiming().duration / 3
      const middle = offset()
      el.querySelectorAll('button')[1].click()
      await new Promise(requestAnimationFrame)
      const next = el.getAnimations({ subtree: true }).find((t) => t.transitionProperty === 'translate')
      next.currentTime = 0
      const restart = offset()
      next.finish()
      return { before, after: geometry(), middle, restart, end: offset() }
    })
    assert.ok(motion && motion.middle > 0 && motion.middle < 200, JSON.stringify(motion))
    assert.ok(Math.abs(motion.restart - motion.middle) < 1, JSON.stringify(motion))
    assert.equal(motion.end, 100)
    assert.deepEqual(motion.after, motion.before)
    assert.ok(motion.after.every(([, , overflow]) => overflow <= 1))
    await buttons.nth(1).press('ArrowRight')
    assert.equal(await buttons.last().getAttribute('aria-pressed'), 'true')
    await w.keyboard.press('ArrowRight')
    assert.equal(await buttons.first().getAttribute('aria-pressed'), 'true')
    await w.keyboard.press('End')
    assert.equal(await buttons.last().getAttribute('aria-pressed'), 'true')
    await w.keyboard.press('Home')
    assert.ok(await buttons.first().evaluate((el) => el === document.activeElement))
    assert.ok(await page.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
    console.log('PASS shared segment, interrupted movement, focus, keyboard and layout', { en, scale })
    await open('network')
  }
  await w.emulateMedia({ reducedMotion: 'reduce' })
  await open('shortcuts')
  await scopes.getByRole('button').last().click()
  assert.equal(await scopes.evaluate((el) => getComputedStyle(el, '::before').transitionDuration), '0s')
  assert.equal(
    await anchors.locator('.slide-mark').evaluate((el) => getComputedStyle(el).transitionDuration),
    '0s'
  )
  console.log('PASS reduced motion')
  assert.deepEqual(errors, [])
} finally {
  await app.close()
  profile.remove()
}
