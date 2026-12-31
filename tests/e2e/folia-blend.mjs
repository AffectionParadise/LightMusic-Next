// 覆盖相邻滤色舞台、连续打断、正片叠底和关闭混合。只检查稳定后的样式会漏掉交接时的单帧黑底。
import assert from 'node:assert/strict'
import { mkdtempDisposableSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { activeStage, launchStage } from '../helpers/folia-session.mjs'

using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-stage-blend-'))
const { app, id } = await launchStage(profile.path)
const proc = app.process()
let win
try {
  const page = await app.firstWindow()
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.locator('main > header').waitFor()
  const send = command => page.evaluate(cmd => window.light.send(cmd), command)
  const select = style => send({ type: 'settings', patch: { style } })
  const modes = ['002-starfield', '010-embers', '031-cube', '067-etch', '083-frost', '099-bioluma', '510-blockwall']
    .map(name => 'mod:lizi-' + name + ':stage')
  await send({ type: 'play', ids: [id] })
  await select(modes[0])
  await page.getByRole('button', { name: '打开播放页' }).click()
  const stage = await activeStage(page, modes[0])
  const blend = expected => page.waitForFunction(expected => {
    const element = document.querySelector('main > iframe.folia')
    return element?.dataset.stageState === 'ready' && getComputedStyle(element).mixBlendMode === expected &&
      (element.dataset.blend || 'normal') === expected
  }, expected)
  await blend('screen')
  await page.waitForTimeout(800)
  await page.evaluate(() => {
    const element = document.querySelector('main > iframe.folia')
    const stats = window.blendStats = { frames: 0, mutations: 0, lost: 0, hidden: 0 }
    const inspect = () => {
      if (getComputedStyle(element).mixBlendMode !== 'screen') stats.lost++
    }
    const changes = new MutationObserver(() => { stats.mutations++; inspect() })
    changes.observe(element, { attributes: true, attributeFilter: ['style', 'data-stage-state', 'data-blend'] })
    let frame
    const tick = () => {
      if (document.hidden) stats.hidden++
      stats.frames++
      inspect()
      frame = requestAnimationFrame(tick)
    }
    tick()
    window.endBlend = () => {
      changes.disconnect()
      cancelAnimationFrame(frame)
      return stats
    }
  })
  win = await app.browserWindow(page)
  await win.evaluate(win => {
    // 在合成后采样，单独识别前后相近、中间明显变暗的孤立帧。
    const levels = globalThis.levels = []
    win.webContents.beginFrameSubscription(false, frame => {
      if (frame.isEmpty()) return
      const raw = frame.resize({ width: 64, height: 36, quality: 'good' }).toBitmap({ scaleFactor: 1 })
      const width = Math.round(Math.sqrt(raw.length / 4 * 64 / 36))
      const height = raw.length / 4 / width
      let total = 0
      for (let y = 4; y < 30; y++) for (let x = 3; x < 61; x++) {
        const i = (Math.floor(y * height / 36) * width + Math.floor(x * width / 64)) * 4
        total += (raw[i] + 2 * raw[i + 1] + raw[i + 2]) >> 2
      }
      levels.push(Math.round(total / (58 * 26)))
    })
  })
  for (const delay of [385, 105, 385, 105]) {
    const order = delay === 385 ? modes.slice(1) : modes.slice(0, -1).reverse()
    for (const mode of order) {
      await select(mode)
      if (delay === 385 || mode === order.at(-1)) assert.equal(await activeStage(page, mode), stage)
      await page.waitForTimeout(delay)
    }
  }
  await blend('screen')
  const stats = await page.evaluate(() => window.endBlend())
  const levels = await win.evaluate(win => {
    win.webContents.endFrameSubscription()
    return globalThis.levels
  })
  win = undefined
  const dips = []
  for (let i = 1; i + 1 < levels.length; i++) {
    const depth = Math.min(levels[i - 1], levels[i + 1]) - levels[i]
    if (depth > 19 && Math.abs(levels[i - 1] - levels[i + 1]) < depth * 0.4)
      dips.push(levels.slice(i - 1, i + 2))
  }
  console.log('滤色交接', { ...stats, captured: levels.length, dips })
  assert.ok(stats.frames && stats.mutations && levels.length > 2)
  assert.equal(stats.hidden, 0)
  assert.equal(stats.lost, 0)
  assert.deepEqual(dips, [])

  const ink = 'mod:lizi-514-heavy-type:stage'
  await select(ink)
  assert.equal(await activeStage(page, ink), stage)
  await blend('multiply')
  for (const transparentBg of [false, true]) {
    await send({ type: 'effectProfile', mode: ink, payload: JSON.stringify({ params: { transparentBg } }) })
    await blend(transparentBg ? 'multiply' : 'normal')
  }
  await select('partita')
  assert.equal(await activeStage(page, 'partita'), stage)
  await blend('normal')
  await select(modes[0])
  assert.equal(await activeStage(page, modes[0]), stage)
  await blend('screen')
  assert.deepEqual(errors, [])
} finally {
  try {
    await win?.evaluate(win => win.webContents.endFrameSubscription())
  } finally {
    await app.close()
  }
}
assert.equal(proc.exitCode, 0)
