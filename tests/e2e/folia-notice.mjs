// 桌面构建后运行，使用真实沙箱舞台，不输出系统声音。
import assert from 'node:assert/strict'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import { guideWave } from '../helpers/guide-wave.mjs'
import catalog from '../../src/shared/catalog.json' with { type: 'json' }

const profile = mkdtempDisposableSync(join(tmpdir(), 'lm-folia-notice-'))
const ids = ['a'.repeat(64), 'b'.repeat(64)]
const data = {}
for (const id of ids) {
  const filename = id + '.wav'
  const path = join(profile.path, filename)
  writeFileSync(path, guideWave(60))
  writeFileSync(join(profile.path, id + '.lrc'), '[00:00.00]晚风吹过山岗\n[00:10.00]秋日回声')
  data[id] = { id, path, filename, title: '秋日回声', format: 'WAV', duration: 60, qualityChecked: true }
}
writeFileSync(join(profile.path, 'library.json'), JSON.stringify({
  version: 1, data, lists: [{ id: 'local', kind: 'local', title: '本地音乐', ids }],
  queue: ids.map((id) => ({ id, key: id })), current: ids[0],
  prefs: {
    autoCheckUpdates: false, onlineLyrics: false, autoResume: false, hotSearch: false, output: 'browser',
    style: 'sonnet', followOS: false, followSystemMotion: false, mode: 101,
    commandKeys: { visualizerNext: { key: 'Ctrl+F8', global: false } }
  }
}))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
const w = await app.firstWindow()
w.setDefaultTimeout(8000)
const errors = []
w.on('pageerror', (e) => errors.push(e.message))
const send = (cmd) => w.evaluate((c) => window.light.send(c), cmd)
const set = (patch) => send({ type: 'settings', patch })
const card = w.locator('.folia-notice')
const line = card.locator('.folia-notice-ring path')
const progress = () => line.evaluate((el) => parseFloat(getComputedStyle(el).strokeDashoffset))
const gone = () => card.waitFor({ state: 'detached' })
const text = (name) => card.getByText(name, { exact: true }).waitFor()
const button = card.getByRole('button')
async function checkPosition() {
  const bounds = await card.evaluate((el) => {
    const rect = el.getBoundingClientRect()
    return {
      right: innerWidth - rect.right, top: rect.top - document.querySelector('main > header').getBoundingClientRect().bottom,
      fits: rect.left >= 10 && rect.bottom < innerHeight && el.scrollWidth <= el.clientWidth + 1
    }
  })
  assert.ok(bounds.fits && bounds.right >= 10 && bounds.right <= 24 && bounds.top >= 8 && bounds.top <= 16,
    JSON.stringify(bounds))
}
try {
  await w.locator('main > header').waitFor()
  await send({ type: 'play', ids, index: 0 })
  await w.getByRole('button', { name: '打开播放页' }).click()
  await w.frameLocator('main > .folia').locator('#stage canvas').first().waitFor()
  assert.equal(await card.count(), 0, 'initial style must be silent')
  await w.mouse.move(20, 180)
  await w.evaluate(() => {
    // 轮询定位器可能漏掉整个 200 毫秒退场。采样实际渲染帧，含共享层卸载前停用的时段。
    window.noticeFrames = []
    function sample() {
      const card = document.querySelector('.folia-notice')
      if (card) {
        const { left, top } = card.getBoundingClientRect()
        window.noticeFrames.push({
          left, top, opacity: Number(getComputedStyle(card).opacity),
          exit: !!card.closest('[inert]'),
          offset: parseFloat(getComputedStyle(card.querySelector('.folia-notice-ring path')).strokeDashoffset)
        })
      }
      if (card || !window.noticeFrames.length) requestAnimationFrame(sample)
    }
    sample()
  })
  await w.keyboard.press('Control+F8')
  await text('已切换到凝彩')
  assert.equal(await card.getByRole('status').count(), 1)
  await w.waitForFunction(() => parseFloat(getComputedStyle(document.querySelector('.folia-notice-ring path')).strokeDashoffset) >= 15)
  await checkPosition()
  await card.hover()
  const held = await progress()
  assert.ok(held > 0 && held < 100)
  await w.waitForTimeout(3600)
  assert.equal(await progress(), held, 'hover must pause both the line and expiry')
  // 直接跳到跨进程内嵌页，避开页头。
  await w.mouse.move(25, 200)
  await w.waitForFunction((last) => parseFloat(getComputedStyle(document.querySelector('.folia-notice-ring path')).strokeDashoffset) > last,
    held)
  assert.equal(await w.evaluate(() => document.elementFromPoint(25, 200).matches('iframe.folia')), true)
  await gone()
  const frames = await w.evaluate(() => window.noticeFrames)
  const fading = (frame) => frame.opacity > 0 && frame.opacity < 1
  const entry = frames.filter((frame) => !frame.exit)
  const exit = frames.filter((frame) => frame.exit)
  const resting = entry.at(-1)
  assert.ok(entry.some((frame) => fading(frame) && frame.left > resting.left + 1), 'slide left while fading in')
  assert.ok(exit.some((frame) => fading(frame) && frame.left > resting.left + 1), 'slide right while fading out')
  assert.ok(frames.every((frame) => frame.top === resting.top), 'no vertical drift')
  assert.ok(entry.every((frame, i) => !i || frame.left <= entry[i - 1].left), 'entry must not bounce')
  assert.ok(exit.every((frame, i) => !i || frame.left >= exit[i - 1].left), 'exit must not bounce')
  assert.ok(exit.every((frame) => frame.offset === 100), JSON.stringify(exit))
  console.log('PASS shortcut, hover beyond expiry, direct resume over stage, zero and slide with fade',
    { entry: frames[0].left - resting.left, exit: frames.at(-1).left - resting.left })

  await set({ style: 'lumiere' })
  await text('已切换到绘光')
  const reversal = await card.evaluate(async (el) => {
    await Promise.all(el.getAnimations().map((a) => a.finished))
    // 仅在反向测试中固定真实退场的中间帧。跨进程往返可能超过余下的退场时间。
    const shell = el.closest('.popup-layer')
    const sample = () => ({ opacity: Number(getComputedStyle(el).opacity), left: el.getBoundingClientRect().left })
    let observer, timeout
    try {
      return await Promise.race([
        new Promise((_, reject) => { timeout = setTimeout(() => reject(Error('No reversal within 1s')), 1000) }),
        new Promise((resolve, reject) => {
          let mid
          observer = new MutationObserver(() => {
            if (!shell.inert) {
              resolve({ attached: el.isConnected, mid, ...sample() })
              return
            }
            const exit = el.getAnimations().filter((a) => a instanceof CSSTransition)
            for (const animation of exit) {
              animation.pause()
              animation.currentTime = animation.effect.getTiming().duration * 2 / 3
            }
            mid = sample()
            window.light.send({ type: 'settings', patch: { style: 'tempera' } }).catch(reject)
          })
          observer.observe(shell, { attributes: true, attributeFilter: ['inert'] })
          el.querySelector('button').click()
        })
      ])
    } finally {
      clearTimeout(timeout)
      observer.disconnect()
    }
  })
  assert.ok(fading(reversal.mid) && reversal.mid.opacity <= 0.55 && reversal.mid.left > resting.left)
  assert.ok(reversal.attached && fading(reversal) && reversal.left > resting.left, JSON.stringify(reversal))
  assert.ok(Math.abs(reversal.mid.opacity - reversal.opacity) < 0.01 && Math.abs(reversal.mid.left - reversal.left) < 0.5)
  await text('已切换到凝彩')
  await card.evaluate(async (el) => { await Promise.all(el.getAnimations().map((a) => a.finished)) })
  assert.equal((await card.boundingBox()).x, resting.left)
  assert.equal(await card.evaluate((el) => Number(getComputedStyle(el).opacity)), 1)
  console.log('PASS interrupting dismissal reverses both position and opacity', reversal)

  // 留出完整退场的另一分支。迟到的切换必须重新挂载且启动新的倒计时。
  const oldCard = await card.elementHandle()
  await button.press('Escape')
  await gone()
  await set({ style: 'lumiere' })
  await text('已切换到绘光')
  assert.equal(await card.evaluate((el, old) => old !== el && !old.isConnected && !el.closest('[inert]'), oldCard), true)
  await oldCard.dispose()
  await card.hover()
  await w.mouse.move(25, 200)
  await w.waitForFunction(() => document.querySelector('.folia-notice-ring path')
    ?.getAnimations().some((a) => a.id === 'folia-countdown' && a.playState === 'running'))
  await button.click()
  await gone()
  console.log('PASS replacement after completed dismissal starts a new countdown')

  await w.getByRole('button', { name: '播放选项' }).click()
  await w.locator('.folia-tools').getByText('歌词样式', { exact: true }).click()
  await w.locator('[data-style=sonnet]').click()
  await text('已切换到商籁')
  await w.locator('.backdrop.style').waitFor({ state: 'detached' })
  const picker = w.locator('.folia-tools').getByRole('button', { name: '歌词样式', exact: true })
  assert.ok(await picker.evaluate(el => document.activeElement === el))
  await w.keyboard.press('Escape')
  await w.locator('.folia-tools').waitFor({ state: 'detached' })
  await card.hover()
  const anchored = await card.boundingBox()
  // 保存旧计时器的完成回调，模拟它已进入队列且新通知已接管的顺序。
  const previousFinish = await line.evaluateHandle((el) => el.getAnimations().find((a) => a.id === 'folia-countdown').onfinish)
  await set({ style: 'lumiere' })
  await set({ style: 'tempera' })
  await text('已切换到凝彩')
  await previousFinish.evaluate((finish) => finish())
  await previousFinish.dispose()
  assert.equal(await card.evaluate((el) => new Promise((resolve) => requestAnimationFrame(() =>
    resolve(el.isConnected && !el.closest('[inert]'))))), true, 'an old countdown cannot close the current notice')
  assert.equal(await card.count(), 1)
  assert.deepEqual(await card.boundingBox(), anchored, 'replacing the style keeps the card in place')
  await w.waitForTimeout(250)
  assert.ok(await progress() < 1, 'a replacement under the pointer starts paused')
  const trigger = w.locator('.folia-launch')
  await trigger.focus()
  await button.focus()
  await w.mouse.move(20, 180)
  await w.waitForTimeout(250)
  assert.ok(await progress() < 1, 'keyboard focus keeps the timer paused')
  await w.keyboard.press('Escape')
  await gone()
  assert.ok(await trigger.evaluate((el) => document.activeElement === el))
  await set({ style: 'tempera' })
  await set({ foliaRandom: true })
  assert.equal(await card.count(), 0)
  await send({ type: 'next' })
  const mode = await w.evaluate(async () => (await window.light.initial()).prefs.style)
  assert.notEqual(mode, 'tempera')
  await text('已切换到' + catalog.styles.find(({ id }) => id === mode).zh)
  await button.click()
  await gone()
  console.log('PASS picker, rapid replacement, focus and Escape, shuffle and manual dismissal')

  const longest = catalog.styles.toSorted((a, b) => b.en.length - a.en.length)[0]
  await set({ style: 'normal' })
  await set({ language: 'en', theme: 'day', reduce: true })
  await app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find((win) => win.webContents.getURL().endsWith('#main'))
    win.setContentSize(690, 490)
    win.webContents.setZoomFactor(2)
  })
  await set({ style: longest.id })
  await text('Switched to ' + longest.en)
  await checkPosition()
  assert.equal(await card.evaluate((el) => getComputedStyle(el).animationName), 'none')
  assert.equal(await card.evaluate((el) => el.getAnimations().length), 0, 'no movement with reduced motion')
  assert.equal(await line.isVisible(), false)
  await gone()
  assert.deepEqual(errors, [])
  console.log('PASS narrow light window, long English name, reduced motion and expiry')
} finally {
  await app.close()
  profile.remove()
}
