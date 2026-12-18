// Sample CSS transitions in the actual renderer. The fixtures keep time-limited
// controls (e.g. a toast) alive long enough to seek both transition directions.
import { _electron as electron } from 'playwright'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const env = { ...process.env, LIGHTMUSIC_PROFILE: mkdtempSync(join(tmpdir(), 'lm-button-motion-')) }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
try {
  const w = await app.firstWindow()
  w.setDefaultTimeout(6000)
  await w.waitForSelector('main')
  await w.emulateMedia({ reducedMotion: 'no-preference' })
  const settings = (patch) => w.evaluate((patch) => window.light.send({ type: 'settings', patch }), patch)
  await settings({ reduce: false, followOS: false, reduceListMotion: false })
  await w.keyboard.press('Escape')
  await w.locator('aside .nav').filter({ hasText: '搜索' }).click()
  await w.locator('.lookup-field input').fill('晴天')
  await w.locator('.lookup-field input').blur()
  const search = w.locator('.lookup-field .search-submit')
  await search.waitFor()
  await w.evaluate(() => {
    const fixture = document.createElement('div')
    fixture.id = 'button-probes'
    fixture.style.cssText =
      'position:fixed;left:24px;top:205px;display:grid;grid-template-columns:repeat(3,150px);gap:14px;z-index:9999'
    fixture.innerHTML = `
      <button class="style-tune-current">微调当前样式</button>
      <button class="fx-reset">恢复默认</button>
      <button class="toast-source">换源</button>
      <div class="dialog playback-tools"><div class="tool-body"><div class="media-actions">
        <button class="tool-primary">应用</button>
      </div></div></div>
      <div class="effects"><div class="studio"><button class="studio-done">完成</button></div></div>
      <button class="primary pill">添加歌曲</button>
      <div class="entity-detail"><button class="btn entity-play">播放全部</button></div>
      <div class="sleep-card"><div class="sleep-quick"><button aria-pressed="true">30 分钟</button></div></div>
      <div class="theme-tools"><button class="on">主题</button></div>
      <div class="segments"><button aria-pressed="true">当前</button></div>`
    for (const wrapper of fixture.querySelectorAll('div'))
      wrapper.style.setProperty('display', 'contents', 'important')
    document.querySelector('main').append(fixture)
  })
  const buttons = [search, ...(await w.locator('#button-probes button').all())]
  const leave = () => w.mouse.move(6, 6)
  // Compare with the component styles at rest, hovered, and after leaving.
  const sample = async (button, hover) => {
    if (hover) await button.hover()
    else await leave()
    return button.evaluate(async (el) => {
      const style = getComputedStyle(el)
      const state = () => ({
        ink: style.color,
        fill: style.backgroundColor,
        shadow: style.boxShadow,
        filter: style.filter,
        border: style.borderColor,
        opacity: style.opacity,
        transform: style.transform
      })
      const transitions = el.getAnimations().filter((a) => a instanceof CSSTransition)
      for (const animation of transitions) animation.pause()
      const frames = new Set()
      const inks = new Set()
      const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
      // Chromium can report the same transition endpoint as either RGB or OKLab.
      const pixel = (value) => {
        ctx.fillStyle = style.getPropertyValue('--base')
        ctx.fillRect(0, 0, 1, 1)
        ctx.fillStyle = value
        ctx.fillRect(0, 0, 1, 1)
        return ctx.getImageData(0, 0, 1, 1).data
      }
      const luminance = ([r, g, b]) => {
        const linear = (n) => (n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4)
        return 0.2126 * linear(r / 255) + 0.7152 * linear(g / 255) + 0.0722 * linear(b / 255)
      }
      const ratios = []
      for (let i = 0; i <= 20; i++) {
        for (const animation of transitions)
          animation.currentTime = (animation.effect.getTiming().duration * i) / 20
        const frame = state()
        frames.add(JSON.stringify(frame))
        const color = pixel(frame.ink)
        inks.add(color.join(','))
        const ink = luminance(color)
        const fill = luminance(pixel(frame.fill))
        ratios.push((Math.max(ink, fill) + 0.05) / (Math.min(ink, fill) + 0.05))
      }
      for (const animation of transitions) animation.finish()
      await Promise.all(transitions.map((a) => a.finished))
      return {
        label: el.className,
        hovered: el.matches(':hover'),
        end: state(),
        frames: frames.size,
        inks: [...inks],
        min: Math.min(...ratios),
        changes: transitions.map((a) => a.transitionProperty)
      }
    })
  }
  for (const theme of ['default', 'day']) {
    await leave()
    await w.emulateMedia({ reducedMotion: 'reduce' })
    await settings({ theme, reduce: true })
    await w.locator('main.reduce.' + (theme === 'day' ? 'light' : 'dark')).waitFor()
    const original = []
    for (const button of buttons) {
      const normal = await sample(button, false)
      const hovered = await sample(button, true)
      original.push({ normal, hovered })
      await leave()
    }
    await settings({ reduce: false })
    await w.emulateMedia({ reducedMotion: 'no-preference' })
    await w.locator('main:not(.reduce)').waitFor()
    for (const [i, button] of buttons.entries()) {
      const { normal, hovered } = original[i]
      const name = normal.label
      assert.deepEqual((await sample(button, false)).end, normal.end, name + ' rest')
      for (const hover of [true, false]) {
        const result = await sample(button, hover)
        assert.equal(result.hovered, hover, name)
        assert.deepEqual(result.end, (hover ? hovered : normal).end, name + ' endpoint')
        if (result.changes.some((key) => ['background-color', 'box-shadow', 'filter'].includes(key))) {
          assert.ok(result.frames > 3, JSON.stringify(result))
        }
        if (JSON.stringify(normal.end) === JSON.stringify(hovered.end)) {
          assert.equal(result.frames, 1, name)
          continue
        }
        assert.ok(result.changes.length > 0, name)
        // Preserve the original contrast at each endpoint. Translucent fills
        // are composited over the theme base when checking intermediate frames.
        if (normal.end.fill !== hovered.end.fill) {
          assert.ok(result.min >= Math.min(2, normal.min, hovered.min), JSON.stringify(result))
        }
        assert.ok(
          result.inks.every((color) => [...normal.inks, ...hovered.inks].includes(color)),
          JSON.stringify(result)
        )
      }
    }
    // Interrupt the search fill before and after the label switches.
    for (const fraction of [0.3, 0.7]) {
      await search.hover()
      await search.evaluate((el, progress) => {
        for (const motion of el.getAnimations()) {
          motion.pause()
          motion.currentTime = motion.effect.getTiming().duration * progress
        }
        el.getBoundingClientRect()
      }, fraction)
      const returned = await sample(search, false)
      assert.deepEqual(returned.end, original[0].normal.end)
    }
    console.log(
      'PASS',
      theme,
      buttons.length,
      'actions, original endpoints, 21 samples and interrupted hovers'
    )
  }
  for (const system of [false, true]) {
    await settings({ reduce: !system })
    await w.emulateMedia({ reducedMotion: system ? 'reduce' : 'no-preference' })
    await search.hover()
    assert.equal(await search.evaluate((el) => el.getAnimations().length), 0)
    await leave()
  }
  console.log('PASS app and system reduced motion')
} finally {
  await app.close()
}
