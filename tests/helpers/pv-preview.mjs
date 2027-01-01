import assert from 'node:assert/strict'

export const pvActionTimeout = 10000

// 宿主 DOM 的变化和跨进程子帧的卸载通知可能乱序。仅在剩余的操作时限内等待原帧。
export async function withFrameRemoval(page, frame, transition) {
  const start = performance.now()
  const result = await transition()
  if (!frame.isDetached()) {
    const ready = performance.now()
    const remaining = Math.floor(pvActionTimeout - (ready - start))
    assert.ok(remaining > 0, '界面已切换，原帧未在操作时限内卸载')
    await page.waitForEvent('framedetached', { predicate: target => target === frame, timeout: remaining })
    console.log('PV-DETACH-LAG', Math.round(performance.now() - ready))
  }
  assert.ok(frame.isDetached(), '原帧仍在挂载')
  return result
}

// 与 library-wave 的七行独立样本核对。加载完成时可能已在曲中，最后一行后从零开始。
const starts = [0, 1, 3, 6, 9, 13, 16]
export function nextPreviewLines(start) {
  assert.ok(Number.isFinite(start) && start >= 0 && start < 18, '无效的预览起点 ' + start)
  const current = starts.findLastIndex(time => time <= start)
  return [1, 2].map(offset => {
    const i = (current + offset) % starts.length
    return [starts[i], starts[i + 1] ?? 18]
  })
}

// 仅延迟下次文字 PV 排版页的装入。保留文档、消息、引擎和时间源，复现握手晚于首次换行。
async function delayDrawing(page) {
  await page.addInitScript(() => {
    const proto = HTMLIFrameElement.prototype
    const original = Object.getOwnPropertyDescriptor(proto, 'srcdoc')
    Object.defineProperty(proto, 'srcdoc', { ...original, set(value) {
      if (!value.includes('jizura-render')) return original.set.call(this, value)
      Object.defineProperty(proto, 'srcdoc', original)
      window.pvDelayed = true
      setTimeout(() => { if (this.isConnected) original.set.call(this, value) }, 1350)
    } })
  })
}

// 编辑器占用舞台期间，旧预览会按设计卸载。返回参数页后，跨行和仅修改编排都应复用同一个排版文档。
export async function checkPreview({ frame, w, field, controls, open, t, reduce, wire }) {
  const surfaceSelector = w.locator('.fx-screen iframe')
  const generate = controls.getByRole('button', { name: t('一键生成', 'Generate'), exact: true })
  // 预览时钟早于画布可见。先在新文档建立时订阅，避免慢启动时漏掉首次跨行。
  await w.addInitScript(() => {
    if (location.href !== 'about:srcdoc') return
    const log = window.pvProbe = { plans: [], seeks: [], projects: [] }
    window.addEventListener('message', ({ data, source }) => {
      if (source !== window.parent || data?.target !== 'jizura-render') return
      if (data.type === 'seek') log.seeks.push([data.time, data.playing])
      if (data.type === 'project') log.projects.push([data.time, data.playing])
    })
  })
  let previous
  for (let round = 0; round < 2; round++) {
    wire.mark('preview-' + (round + 1))
    const editor = round ? await withFrameRemoval(w, previous, open) : frame
    if (!round) {
      await editor.locator('#modePro').click()
      await editor.locator('#songTitle').fill('PV continuity')
      await editor.locator('#songTitle').press('Tab')
    }
    const seed = await editor.evaluate(() => window.J.ui.project.seed)
    if (round) assert.equal(await editor.locator('#songTitle').inputValue(), 'PV continuity')
    const delayed = round === 1 && process.argv.includes('--late')
    if (delayed) await delayDrawing(w)
    await w.locator('.pv-top button').first().click()
    await field.waitFor({ state: 'detached' })
    await using element = await surfaceSelector.elementHandle()
    const surface = await element.contentFrame()
    const drawing = child => child.parentFrame() === surface && child.url() === 'about:srcdoc'
    const live = surface.childFrames().find(drawing) ?? await w.waitForEvent('framenavigated', drawing)
    previous = live
    await live.locator('canvas').first().waitFor()
    const removals = []
    const detached = f => {
      if (f === live || f === surface) removals.push(f === live ? '排版页' : '舞台')
    }
    w.on('framedetached', detached)
    try {
      await live.evaluate(() => {
        const log = window.pvProbe
        log.attached = performance.now()
        const plan = window.J.plan
        window.J.plan = function (...args) {
          const result = plan.apply(this, args)
          log.plans.push([args[0].seed, result.cuts.length])
          return result
        }
      })
      // 挂住同一文档的查询跨越两个行界，再次操作。旧实现首次切行就会中断查询。
      await generate.click()
      await live.waitForFunction(next => window.pvProbe.plans.some(([s, n]) => s === next && n > 0), seed + 1)
      // 首次工程已经恢复当前行。只用它确定预期边界，不能用后续重排或第一次收到的定位跳过漏行。
      const initial = await live.evaluate(() => window.pvProbe.projects[0]?.[0])
      const expected = nextPreviewLines(initial)
      if (delayed) {
        assert.equal(await surface.evaluate(() => window.pvDelayed), true)
        assert.ok(initial >= 1, '延迟样本没有跨过第一行')
      }
      await live.waitForFunction(([[first, end], [second, next]]) => {
        const { seeks } = window.pvProbe
        const index = seeks.findIndex(([time]) => time >= first && time < end)
        return index >= 0 && seeks.some(([time], i) => i > index && time >= second && time < next)
      }, expected)
      await generate.click()
      await live.waitForFunction(next => window.pvProbe.plans.at(-1)?.[0] === next, seed + 2)
      const log = await live.evaluate(() => window.pvProbe)
      assert.ok(log.seeks.every(([time, playing]) => Number.isFinite(time) && playing === !reduce), JSON.stringify(log))
      assert.deepEqual(removals, [])
      assert.equal(await surfaceSelector.getAttribute('data-stage-state'), 'ready')
      assert.deepEqual(surface.childFrames().filter(drawing).map(f => f === live), [true])
      console.log('返回预览、跨行定位和连续生成', round + 1, JSON.stringify({ expected, ...log }))
    } catch (error) {
      const timing = await live.evaluate(() => window.pvProbe).catch(() => null)
      console.log('失败时的排版与定位', round + 1, JSON.stringify(timing))
      throw error
    } finally {
      w.off('framedetached', detached)
      if (removals.length) console.log('跨行异常卸载', removals, '主窗口已关闭', w.isClosed())
    }
  }
}
