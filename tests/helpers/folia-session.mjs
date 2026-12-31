import assert from 'node:assert/strict'

// 等待播放器确认目标动效。只依赖旧 iframe 的 mode，会在播放器已经自愈时继续等一个已销毁的文档。
export async function activeStage(page, mode) {
  const element = page.locator('main > iframe.folia[data-stage-state="ready"][data-stage-mode=' + JSON.stringify(mode) + ']')
  const handle = await element.elementHandle()
  try {
    const frame = await handle.contentFrame()
    assert.ok(frame && !frame.isDetached(), 'Folia stage detached before binding')
    await frame.waitForFunction(name => document.getElementById('stage')?.dataset.mode === name, mode)
    return frame
  } finally {
    await handle.dispose()
  }
}

// 进程间隔离和共享渲染器都会用到同一入口。舞台重建后 URL 未变，须核对文档的时间原点。
export async function bindStage(page, host) {
  let dev, target
  try {
    dev = await page.context().newCDPSession(host)
    target = 'stage'
  } catch (error) {
    if (!error.message.includes('does not have a separate CDP session')) throw error
    dev = await page.context().newCDPSession(page)
    target = 'shared'
  }
  const contexts = new Set()
  const remember = ({ context }) => {
    if (context.auxData?.isDefault) contexts.add(context.id)
  }
  dev.on('Runtime.executionContextCreated', remember)
  try {
    await dev.send('Runtime.enable')
    const origin = await host.evaluate(() => performance.timeOrigin)
    for (const contextId of contexts) {
      const { result } = await dev.send('Runtime.evaluate', {
        contextId,
        expression: 'document.getElementById("stage") && [location.href, performance.timeOrigin]',
        returnByValue: true
      })
      if (result.value?.[0] === host.url() && result.value[1] === origin)
        return { dev, stageContext: contextId, target }
    }
    throw new Error('unable to identify the active Folia document')
  } catch (error) {
    await dev.detach().catch(() => {})
    throw error
  } finally {
    dev.off('Runtime.executionContextCreated', remember)
  }
}
