// 用独立本地音频让首次按需加载失败一次。只观察应用的自动恢复，禁止驱动重复发起同一切换。
import assert from 'node:assert/strict'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import { guideWave } from '../helpers/guide-wave.mjs'
import { activeStage, bindStage } from '../helpers/folia-session.mjs'

using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-stage-recovery-'))
const id = 'e'.repeat(64)
const path = join(profile.path, id + '.wav')
writeFileSync(path, guideWave(60))
writeFileSync(join(profile.path, id + '.lrc'), '[00:00.00]舞台恢复\n[00:10.00]继续播放')
writeFileSync(join(profile.path, 'library.json'), JSON.stringify({
  version: 1, data: { [id]: { id, path, title: 'Test', artist: 'QA', format: 'WAV', duration: 60, qualityChecked: true } },
  lists: [{ id: 'local', kind: 'local', title: 'QA', ids: [id] }],
  current: id, queue: [{ id, key: id }],
  prefs: { autoCheckUpdates: false, onlineLyrics: false, hotSearch: false, output: 'browser',
    style: 'partita', visualizerFps: 60, powerSave: false, reduceFeedback: false, autoResume: false, followOS: false, followSystemMotion: false }
}))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'visible' }
delete env.ELECTRON_RUN_AS_NODE
const args = [resolve('.'), '--mute-audio']
if (process.platform === 'win32') args.push('--disable-audio-output')
const software = env.FOLIA_SOFTWARE === '1'
if (software) args.push('--use-gl=angle', '--use-angle=swiftshader')
const app = await electron.launch({ args, env })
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
    // 最小化超过三秒会主动卸载舞台。等待实际卸载，区别于脚本加载失败时的自动重建。
    await win.evaluate(win => win.minimize())
    try {
      await page.locator('main > iframe.folia').waitFor({ state: 'detached', timeout: 12000 })
      assert.ok(current.isDetached())
      assert.ok(await win.evaluate(win => win.isMinimized()))
    } finally {
      await win.evaluate(win => win.restore())
    }
    const resumed = await activeStage(page, 'partita')
    assert.notEqual(resumed, current)
    await check(resumed)
    const binding = await bindStage(page, resumed)
    try {
      const { result } = await binding.dev.send('Runtime.evaluate', {
        contextId: binding.stageContext, expression: 'new Promise(resolve => requestAnimationFrame(resolve))',
        awaitPromise: true, timeout: 8000
      })
      assert.ok(result.value > 0)
      const continued = await clock()
      assert.equal(continued.session, before.session)
      assert.ok(continued.playing && continued.time > after.time)
      assert.equal(restarts, 1)
      assert.deepEqual(errors, [])
      console.log('最小化卸载再恢复后仍为同一次播放，已收到新文档的动画帧')
    } finally {
      await binding.dev.detach().catch(() => {})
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
