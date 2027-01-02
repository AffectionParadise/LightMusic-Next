import assert from 'node:assert/strict'
import { changed } from './folia-gpu.mjs'

// 仅在独立合成回归中延迟绘制回调，保留端口和计时器，复现有播放时钟但没有新主帧的情况。
export function installPaintDelay() {
  // 同一文档重复注入时不能再包一层回调，否则旧队列会提前结束新一轮停绘。
  if (window.pausePaint) return
  const request = window.requestAnimationFrame.bind(window)
  const cancel = window.cancelAnimationFrame.bind(window)
  const queued = new Map()
  let until = 0
  window.pausePaint = ms => {
    window.paintDelay = { start: performance.now(), blocked: 0, elapsed: 0, images: [], arrivals: [] }
    until = window.paintDelay.start + ms
  }
  window.requestAnimationFrame = callback => {
    const id = request(tick)
    function tick(time) {
      if (performance.now() < until) {
        window.paintDelay.blocked++
        queued.set(id, request(tick))
        return
      }
      if (window.paintDelay && !window.paintDelay.elapsed)
        window.paintDelay.elapsed = performance.now() - window.paintDelay.start
      queued.delete(id)
      callback(time)
    }
    return id
  }
  window.cancelAnimationFrame = id => {
    cancel(queued.get(id) ?? id)
    queued.delete(id)
  }
}

// 仅在显式回归中重放一次工作室消息延迟。保留宿主实际发送的数据、来源和发送时刻，不能复制或补造第二包。
export function delayFirstSignal() {
  window.addEventListener('message', event => {
    const delay = window.paintDelay
    if (!delay?.hold || delay.elapsed || event.source !== window.parent ||
        event.data?.type !== 'live' || !event.data.payload?.lmRedraw) return
    event.stopImmediatePropagation()
    const { source, data, origin } = event
    delay.hold = false
    setTimeout(() => {
      if (window.paintDelay === delay && !delay.elapsed)
        window.dispatchEvent(new MessageEvent('message', { source, data, origin }))
    }, 58)
  }, true)
}

// 只在显式注入的长段中，把一次已经完成的查询报告为尚未完成。观测器在内层保留真实查询结果，
// 外层不修改原生标记，不干预绘制。真实繁忙、查询失败与普通帧均不计作注入。
export function simulateBusySignal() {
  const proto = WebGL2RenderingContext.prototype
  const query = proto.clientWaitSync
  proto.clientWaitSync = function (sync, flags, timeout) {
    const status = query.call(this, sync, flags, timeout)
    const delay = window.paintDelay
    if (!delay?.forceBusy || delay.elapsed || flags !== 0 || timeout !== 0 ||
        (status !== this.ALREADY_SIGNALED && status !== this.CONDITION_SATISFIED)) return status
    const entry = delay.arrivals.at(-1)
    if (entry?.sent === undefined) return status
    delay.forceBusy = false
    entry.simulatedBusy = true
    return this.TIMEOUT_EXPIRED
  }
}

export async function verifyPaintDelay(page, scenes, report, { glass, skew, extended, busy }) {
  // 霓虹雨巷曾在正常送达 PCM 的同时两侧常规帧中断 321 毫秒。单独重放，不叠加消息延迟。
  await observeDelay(page, scenes, report, glass, 321, false)
  // 复现隧道原始双侧停顿，再验证更长的停绘。四个舞台用同一组时限和像素断言。
  for (const duration of [352, 520]) await observeDelay(page, scenes, report, glass, duration, skew)
  // 非欧传送门实测两侧最长时钟空档为 3847 毫秒。默认只阻断动画回调，繁忙模式还在每侧注入一次查询结果。
  if (extended || busy) await observeDelay(page, scenes, report, glass, 3847, false, busy)
}

async function observeDelay(page, scenes, report, glass, duration, skew, busy = false) {
  const hosts = scenes.map(scene => scene.parentFrame())
  const before = await Promise.all(['main', 'studio'].map(report))
  await Promise.all(scenes.map(scene => scene.evaluate(() => window.starTrace.reset())))
  await page.waitForTimeout(200)
  await Promise.all([page, ...hosts, ...scenes].map(frame => frame.evaluate(({ duration, hold, busy }) => {
    window.pausePaint(duration)
    window.paintDelay.hold = hold
    window.paintDelay.forceBusy = busy
  }, { duration, busy, hold: skew && frame === scenes[1] })))
  await page.waitForTimeout(Math.max(850, duration + 330))
  const after = await Promise.all(['main', 'studio'].map(report))
  // 两侧先结束计时，避免第一侧传回图像的时间算进另一侧的绘制和收包间隔。
  const traces = await Promise.all(scenes.map(scene => scene.evaluate(() => window.starTrace.finish())))
  for (const [index, scene] of scenes.entries()) {
    const { max, maxPacketGap, packets, audible, lost, maxTickGap, redraws, wrongTime, fullRedraws,
      peakAge, expired, signals, gpuChecks, gpuBusy } = traces[index]
    // 计时结束后才编码原始像素，避免自动化协议为每个通道字节单独创建对象。
    const { blocked, elapsed, frames, arrivals } = await scene.evaluate(() => {
      const { blocked, elapsed, images, arrivals } = window.paintDelay
      const frames = images.map(({ sample, detail }) => ({ sample: sample.toBase64(), detail: detail?.toBase64() }))
      return { blocked, elapsed, frames, arrivals }
    })
    const images = frames.map(({ sample, detail }) => ({
      sample: Buffer.from(sample, 'base64'), detail: detail && Buffer.from(detail, 'base64')
    }))
    const relayed = after[index].relayed - before[index].relayed
    assert.ok(images.length >= 2, '停绘期间需要至少两次真实绘制 ' + JSON.stringify({
      duration, index, blocked, elapsed, max, maxPacketGap, packets, relayed, redraws, images: images.length, arrivals
    }))
    const pixels = changed(images[0].sample, images.at(-1).sample)
    const earlyPixels = changed(images[0].sample, images[1].sample)
    const detail = glass ? changed(images[0].detail, images.at(-1).detail) : undefined
    // 玻璃折射只移动细边缘。保留小图的首对测量，逐帧判断用同一时刻的细节图。
    const pairs = glass ? images.slice(1).map((image, i) => changed(images[i].detail, image.detail)) : undefined
    console.log('delay', index, JSON.stringify({ duration, max, maxPacketGap, packets, audible, relayed,
      blocked, elapsed, maxTickGap, redraws, fullRedraws, wrongTime, peakAge, expired, signals,
      pixels, earlyPixels, detail, pairs, arrivals, gpuChecks, gpuBusy }))
    assert.ok(blocked > 0 && elapsed >= duration && maxTickGap >= duration - 40)
    assert.ok(maxPacketGap < 350 && relayed >= 2 && audible > 0 && !lost)
    assert.ok(redraws >= 2 && !wrongTime && max < 350)
    assert.equal(fullRedraws, glass ? redraws : 0)
    assert.ok(pixels >= 20)
    if (glass) assert.ok(detail >= 20 && pairs.every(count => count >= 20))
    if (busy) {
      const skipped = arrivals.filter(entry => entry.simulatedBusy)
      assert.equal(skipped.length, 1, '长段中每侧应只模拟一次 GPU 繁忙')
      assert.ok(!skipped[0].drew, '上次绘制尚未完成时仍追加了绘制')
      assert.ok(gpuChecks >= 2 && arrivals.some(entry => entry.issuedAt > skipped[0].issuedAt && entry.drew),
        '上次绘制完成后未按新包恢复')
    }
    if (skew && index === 1) {
      const signals = arrivals.filter(r => r.sent !== undefined)
      assert.ok(signals[0]?.age >= 55 && signals[0].drew, '工作室未收到延迟的首包')
      assert.ok(signals.some((entry, i) => i && entry.issuedAt - signals[i - 1].issuedAt >= 80 &&
        entry.gap < 72 && entry.deferredMs > 0 && entry.drew), '未观察到间隔过短的后续包延后绘制')
    }
  }
}
