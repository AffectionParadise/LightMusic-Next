// 用独立本地音频让首次按需加载失败一次。只观察应用的自动恢复，禁止驱动重复发起同一切换。
import assert from 'node:assert/strict'
import { mkdtempDisposableSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { activeStage, bindStage, launchStage } from '../helpers/folia-session.mjs'

using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-stage-recovery-'))
const { app, id, software } = await launchStage(profile.path)
const proc = app.process()
const failures = []
let win
try {
  const page = await app.firstWindow()
  const send = command => page.evaluate(cmd => window.light.send(cmd), command)
  const clock = () => page.evaluate(async () => {
    const { time, session, playing } = await window.light.initial()
    return { time, session, playing }
  })
  const errors = []
  let restarts = 0
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', msg => {
    if (msg.text().includes('Folia stage recreated')) restarts++
  })
  page.on('requestfailed', request => {
    if (request.url().startsWith('light://folia/')) failures.push({
      url: request.url(), frame: request.frame(), error: request.failure()?.errorText
    })
  })
  await page.locator('main > header').waitFor()
  // 只读舞台实际收到的预算，避免仅检查保存成功的设置值。
  await page.context().addInitScript(() => {
    window.addEventListener('message', event => {
      if (event.source !== parent || event.data !== 'lightmusic-stage') return
      event.ports[0].addEventListener('message', ({ data }) => {
        if (data.config?.mode) {
          const { frameLimit, lowScene, animateStyleSwitch } = data.config
          window.lastBudget = { frameLimit, lowScene, animateStyleSwitch }
        }
      }, true)
    }, true)
  })
  await send({ type: 'play', ids: [id] })
  await page.getByRole('button', { name: '打开播放页' }).click()
  const original = await activeStage(page, 'partita')
  const check = async frame => {
    const budget = await frame.evaluate(() => window.lastBudget)
    const actual = await page.evaluate(async () => (await window.light.initial()).softwareGraphics)
    const gpu = await app.evaluate(({ app }) => ({
      hardware: app.isHardwareAccelerationEnabled(),
      compositor: app.getGPUFeatureStatus().gpu_compositing
    }))
    if (software) assert.equal(actual, true)
    else if (gpu.hardware && gpu.compositor.startsWith('enabled')) assert.equal(actual, false)
    assert.equal(budget.frameLimit, actual ? 24 : 60)
    assert.equal(budget.lowScene, actual)
    assert.equal(budget.animateStyleSwitch, !actual)
    console.log('合成器与实际舞台配置', gpu, budget)
  }
  await check(original)
  const old = await bindStage(page, original)
  const before = await clock()
  win = await app.browserWindow(page)
  await win.evaluate(win => {
    // 订阅与实际长测一致的窗口合成帧，覆盖采样中途更换舞台的情况。
    globalThis.samples = { before: 0, after: 0, restored: false }
    win.webContents.beginFrameSubscription(false, frame => {
      if (!frame.isEmpty()) globalThis.samples[globalThis.samples.restored ? 'after' : 'before']++
    })
    const requests = win.webContents.session.webRequest
    requests.onBeforeRequest((info, next) => {
      if (info.resourceType === 'script' && info.url.startsWith('light://folia/') && !globalThis.blockedScript) {
        globalThis.blockedScript = info.url
        next({ cancel: true })
      } else next({})
    })
  })
  const mode = 'mod:lizi-010-embers:stage'
  await send({ type: 'settings', patch: { style: mode } })
  const current = await activeStage(page, mode)
  const blocked = await win.evaluate(win => {
    win.webContents.session.webRequest.onBeforeRequest(null)
    globalThis.samples.restored = true
    return globalThis.blockedScript
  })
  assert.ok(blocked)
  // 旧文档销毁时浏览器可能取消尚未加载的同批脚本。只允许该文档发生连带取消。
  const checkFailedRequests = () => {
    console.log('舞台请求结果', failures.map(f => [f.url, f.error, f.frame === original]))
    assert.equal(failures.filter(f => f.url === blocked && f.frame === original).length, 1)
    for (const f of failures) {
      assert.equal(f.frame === original, true, '恢复后的舞台必须正常获取所有脚本')
      if (f.url !== blocked) assert.equal(f.error, 'net::ERR_ABORTED', f.url)
    }
  }
  await check(current)
  assert.ok(original.isDetached() && current !== original)
  await old.dev.detach().catch(() => {})
  const { dev, stageContext } = await bindStage(page, current)
  await current.evaluate(() => {
    window.drawCount = 0
    const count = () => {
      window.drawCount++
      if (window.drawCount < 5) requestAnimationFrame(count)
    }
    requestAnimationFrame(count)
  })
  await current.waitForFunction(() => window.drawCount === 5)
  const { result } = await dev.send('Runtime.evaluate', { contextId: stageContext, expression: 'window.drawCount' })
  assert.equal(result.value, 5)
  assert.ok((await dev.send('Runtime.getHeapUsage')).usedSize > 0)
  await send({ type: 'settings', patch: { style: 'mod:moonfall:moonfall' } })
  assert.equal(await activeStage(page, 'mod:moonfall:moonfall'), current)
  await current.locator('.is-moonfall.is-painted canvas').waitFor({ state: 'attached' })
  await send({ type: 'settings', patch: { style: 'partita' } })
  assert.equal(await activeStage(page, 'partita'), current)
  const after = await clock()
  assert.equal(after.session, before.session)
  assert.ok(after.playing && after.time > before.time)
  assert.equal(restarts, 1)
  const counts = await win.evaluate(() => globalThis.samples)
  assert.ok(counts.before > 0 && counts.after > 0, JSON.stringify(counts))
  console.log('重建前后合成帧', counts)
  checkFailedRequests()
  assert.deepEqual(errors, [])
  await dev.detach()
  console.log('舞台恢复后帧回调、堆采样和月落星阶首绘均正常', { restarts, seconds: after.time - before.time })

  if (process.platform === 'win32') {
    // 最小化超过三秒会主动卸载舞台。等实际卸载和新画布出图，不能把容器重建当作画面恢复。
    let active = current
    let previous = after.time
    for (const mode of ['partita', 'mod:moonfall:moonfall', 'nebbia']) {
      if (mode !== 'partita') {
        await send({ type: 'settings', patch: { style: mode } })
        assert.equal(await activeStage(page, mode), active)
        await checkPainting(active, mode)
      }
      await win.evaluate(win => win.minimize())
      try {
        await page.locator('main > iframe.folia').waitFor({ state: 'detached', timeout: 12000 })
        assert.ok(active.isDetached())
        assert.ok(await win.evaluate(win => win.isMinimized()))
      } finally {
        await win.evaluate(win => win.restore())
      }
      const resumed = await activeStage(page, mode)
      assert.notEqual(resumed, active)
      await check(resumed)
      const binding = await bindStage(page, resumed)
      try {
        const { result } = await binding.dev.send('Runtime.evaluate', {
          contextId: binding.stageContext, expression: 'new Promise(resolve => requestAnimationFrame(resolve))',
          awaitPromise: true, timeout: 8000
        })
        assert.ok(result.value > 0)
        if (mode !== 'partita') await checkPainting(resumed, mode)
        const continued = await clock()
        assert.equal(continued.session, before.session)
        assert.ok(continued.playing && continued.time > previous)
        assert.equal(restarts, 1)
        assert.deepEqual(errors, [])
        console.log('舞台卸载后恢复原动效和播放时钟', mode, continued.time)
        previous = continued.time
        active = resumed
      } finally {
        await binding.dev.detach().catch(() => {})
      }
    }
  }
} finally {
  // 销毁 webContents 前释放订阅。断言中断时也必须执行，且仍要检查 Electron 原生退出码。
  try {
    await win?.evaluate(win => {
      if (globalThis.samples && !win.webContents.isDestroyed()) win.webContents.endFrameSubscription()
    })
  } finally {
    await app.close()
  }
}
assert.equal(proc.exitCode, 0)

// 只跟踪当前可见画布的最终绘制。雾笺的离屏纹理和月落星阶同帧的多次叠加不重复计数。
async function checkPainting(frame, mode) {
  const selector = mode === 'nebbia'
    ? '[data-visualizer-style="nebbia"]:not([inert]) canvas'
    : '.is-moonfall.is-painted canvas'
  const canvas = frame.locator(selector).first()
  await canvas.waitFor({ state: 'visible' })
  await canvas.evaluate((element, webgl) => {
    const ctx = element.getContext(webgl ? 'webgl2' : '2d')
    const method = webgl ? 'drawArrays' : 'drawImage'
    const draw = ctx[method]
    const times = new Set()
    ctx[method] = function (...args) {
      const value = Reflect.apply(draw, this, args)
      if (element.isConnected && !element.closest('[inert]') && element.width && element.height &&
          (!webgl || this.getParameter(this.DRAW_FRAMEBUFFER_BINDING) === null)) {
        times.add(document.timeline.currentTime)
      }
      if (times.size >= 3) {
        ctx[method] = draw
        window.paintedCanvas = element
      }
      return value
    }
  }, mode === 'nebbia')
  await frame.waitForFunction(selector => {
    const element = document.querySelector(selector)
    return element && element === window.paintedCanvas && element.checkVisibility()
  }, selector, { timeout: 8000 })
  await frame.evaluate(() => { delete window.paintedCanvas })
}
