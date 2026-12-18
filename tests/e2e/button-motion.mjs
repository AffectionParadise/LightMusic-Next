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
  async function sample(button, hovering) {
    if (hovering) await button.hover()
    else await leave()
    return button.evaluate((el) => {
      const style = getComputedStyle(el)
      const surface = el.matches('.search-submit,.style-tune-current,.fx-reset,.toast-source,.tool-primary')
      const property = surface ? '--action-surface' : 'box-shadow'
      const transitions = el.getAnimations().filter((a) => a instanceof CSSTransition)
      const motion = transitions.find((a) => a.transitionProperty === property)
      if (!motion)
        throw Error(el.className + ' missing ' + property + ' transition, got ' + style.transition)
      const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
      const luminance = (value) => {
        ctx.clearRect(0, 0, 1, 1)
        ctx.fillStyle = value
        ctx.fillRect(0, 0, 1, 1)
        const [r, g, b, alpha] = ctx.getImageData(0, 0, 1, 1).data
        if (alpha !== 255) throw Error(el.className + ' non-opaque ' + value)
        const linear = (n) => (n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4)
        return 0.2126 * linear(r / 255) + 0.7152 * linear(g / 255) + 0.0722 * linear(b / 255)
      }
      const frames = new Set()
      let min = Infinity
      motion.pause()
      for (let frame = 0; frame <= 20; frame++) {
        motion.currentTime = (motion.effect.getTiming().duration * frame) / 20
        frames.add(surface ? style.backgroundColor : style.boxShadow)
        if (surface || el.matches('.studio-done,.primary,.entity-play')) {
          const ink = luminance(style.color),
            fill = luminance(style.backgroundColor)
          min = Math.min(min, (Math.max(ink, fill) + 0.05) / (Math.min(ink, fill) + 0.05))
        }
      }
      motion.finish()
      void style.backgroundColor
      return { count: frames.size, min, label: el.className, hovered: el.matches(':hover') }
    })
  }
  for (const theme of ['default', 'day']) {
    await settings({ theme })
    await w.locator('main.' + (theme === 'day' ? 'light' : 'dark')).waitFor()
    await leave()
    for (const button of buttons) {
      for (const hover of [true, false]) {
        const result = await sample(button, hover)
        assert.equal(result.hovered, hover, result.label)
        assert.ok(result.count > 3, JSON.stringify(result))
        assert.ok(result.min >= 4.5, JSON.stringify(result))
      }
    }
    console.log('PASS', theme, buttons.length, 'actions, 21 samples per direction')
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
