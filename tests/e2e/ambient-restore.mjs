import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { copyFileSync, mkdirSync, mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { _electron as electron } from 'playwright'

// 只延迟本轮测试图片的解码回执，画布、取色、首帧计时器与主进程图片协议均使用实际实现。
async function testSlowSource(page, win, picture, profile) {
  mkdirSync(join(profile, 'themes'), { recursive: true })
  for (const replace of [false, true]) {
    const image = randomUUID() + '.png'
    copyFileSync('resources/logo.png', join(profile, 'themes', image))
    await page.evaluate(image => {
      const decode = HTMLImageElement.prototype.decode
      HTMLImageElement.prototype.decode = async function () {
        if (!this.src.endsWith(image)) return decode.call(this)
        HTMLImageElement.prototype.decode = decode
        await decode.call(this)
        await new Promise(resolve => { window.finishImage = resolve })
      }
    }, image)
    if (!replace) {
      await win.evaluate(w => w.minimize())
      await delay(3500)
    }
    await picture({ source: 'custom', texture: 'original', motion: 'still', image })
    if (!replace) await win.evaluate(w => w.restore())
    const canvas = page.locator('main > canvas.ambient')
    // 等首帧超时，确认已显示的背景继续保留。此时新图片仍未交给绘制逻辑。
    await page.waitForFunction(() => !!window.finishImage)
    await page.waitForFunction(() =>
      document.querySelector('main > canvas.ambient')?.dataset.backgroundPhase === 'visible', null, { timeout: 3000 })
    const old = await canvas.getAttribute('data-art')
    assert.ok(old && !old.includes(image))
    if (replace) {
      await picture({ source: 'solid', texture: 'solid', motion: 'still', color: '#915238' })
      await page.waitForFunction(() =>
        document.querySelector('main > canvas.ambient')?.dataset.art?.toLowerCase().includes('#915238'))
    }
    await page.evaluate(() => {
      window.finishImage()
      delete window.finishImage
    })
    const expected = replace ? '#915238' : image
    await page.waitForFunction(value =>
      document.querySelector('main > canvas.ambient')?.dataset.art?.toLowerCase().includes(value),
      expected, { timeout: 3000 })
    await delay(200)
    assert.ok((await canvas.getAttribute('data-art')).toLowerCase().includes(expected))
  }
  console.log('PASS slow image after restore and superseded image after timeout')
}

using profile = mkdtempDisposableSync(join(tmpdir(), 'lightmusic-restore-'))
writeFileSync(join(profile.path, 'library.json'), JSON.stringify({
  version: 1, data: {}, lists: [], prefs: {
    language: 'zh', autoCheckUpdates: false, hotSearch: false, onlineLyrics: false, followOS: false,
    minimizeToTray: false, stillHome: false, reduce: false, powerSave: false, output: 'browser'
  }
}))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
const app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
try {
  const page = await app.firstWindow()
  const win = await app.browserWindow(page)
  const picture = value => page.evaluate(value => window.light.send({ type: 'picture', key: 'home', value }), {
    hue: 0, saturation: 100, brightness: 100, blur: 0, shade: 0, adaptive: false, fade: 0, ...value
  })
  await page.waitForSelector('main > canvas.ambient[data-art]')
  await picture({ source: 'gradient', texture: 'fluid', motion: 'flow', strength: 80, fps: 30 })
  await page.waitForFunction(() => {
    const art = document.querySelector('main > canvas.ambient')?.dataset.art
    return art?.includes('"fluid"') && JSON.parse(art)[0].startsWith('#') &&
      document.documentElement.style.getPropertyValue('--dialog-art')
  })
  await page.evaluate(() => {
    const draw = CanvasRenderingContext2D.prototype.drawImage
    window.ambientDraws = 0
    CanvasRenderingContext2D.prototype.drawImage = function (...args) {
      if (this.canvas.matches('main > canvas.ambient')) window.ambientDraws++
      return draw.apply(this, args)
    }
  })
  await page.waitForFunction(() => window.ambientDraws > 1)
  const results = []
  for (const [ms, scene] of [[300, 'flow'], [5500, 'flow'], [5500, 'change'], [3500, 'still']]) {
    // 先监听原生还原通知，再逐帧采样。只等最终出现的画布会漏掉开头的空白。
    await page.evaluate(() => {
      const canvas = () => document.querySelector('main > canvas.ambient')
      const first = canvas()
      const dialog = () => document.documentElement.style.getPropertyValue('--dialog-art')
      const original = dialog()
      const painted = () => {
        const el = canvas()
        return !!el?.dataset.art && el.getContext('2d').getImageData(el.width >> 1, el.height >> 1, 1, 1).data[3] > 0
      }
      let hidden = false
      const result = { blank: 0 }
      window.restoreResult = result
      const off = window.light.onMainVisible(visible => {
        if (!visible) hidden = true
        if (!hidden || !visible) return
        off()
        const start = performance.now()
        result.retained = first === canvas() && painted()
        result.dialog = !!original && original === dialog()
        result.draws = window.ambientDraws
        function frame() {
          if (painted()) result.firstPaint = Math.round(performance.now() - start)
          else {
            result.blank++
            requestAnimationFrame(frame)
          }
        }
        requestAnimationFrame(frame)
      })
    })
    await win.evaluate(w => w.minimize())
    await delay(ms - 150)
    assert.ok(await win.evaluate(w => w.isMinimized()))
    const hiddenDraws = await page.evaluate(() => window.ambientDraws)
    if (scene === 'change') await picture({ source: 'solid', texture: 'solid', motion: 'still', color: '#3174ba' })
    await delay(150)
    assert.equal(await page.evaluate(() => window.ambientDraws), hiddenDraws)
    await win.evaluate(w => w.restore())
    await page.waitForFunction(() => window.restoreResult.firstPaint !== undefined, null, { timeout: 5000 })
    if (scene === 'flow') await page.waitForFunction(() => window.ambientDraws > window.restoreResult.draws + 1)
    else await page.waitForFunction(() => {
      const el = document.querySelector('main > canvas.ambient')
      return el?.dataset.art?.toLowerCase().includes('#3174ba') &&
        document.documentElement.style.getPropertyValue('--dialog-tone') === 'rgb(49 116 186)'
    }, null, { timeout: 3000 })
    const result = await page.evaluate(() => window.restoreResult)
    console.log({ ms, scene, ...result })
    results.push(result)
  }
  assert.ok(results.every(value => value.retained && value.dialog && value.blank === 0))
  await testSlowSource(page, win, picture, profile.path)
  assert.deepEqual(await page.pageErrors(), [])
} finally {
  await app.close()
}
