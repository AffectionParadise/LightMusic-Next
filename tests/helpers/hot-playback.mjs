import assert from 'node:assert/strict'

// 额外的调试连接只用于跟踪音频图。无论哪条断言失败，都在退出应用前解除连接。
export async function watchAudioGraph(page) {
  const dev = await page.context().newCDPSession(page)
  const graphs = new Set()
  dev.on('WebAudio.contextCreated', ({ context }) => graphs.add(context.contextId))
  dev.on('WebAudio.contextChanged', ({ context }) => {
    if (context.contextState === 'closed') graphs.delete(context.contextId)
  })
  dev.on('WebAudio.contextWillBeDestroyed', ({ contextId }) => graphs.delete(contextId))
  return {
    dev, graphs,
    async [Symbol.asyncDispose]() {
      if (!page.isClosed()) await dev.detach()
    }
  }
}

// 采样不依赖下一次绘制。若时钟检查超时，已收到的采样可区分媒体等待与渲染端迟滞。
// 仅在 --stress 下使用合成信号的测试窗口，不保存媒体、页面内容或堆快照。
export async function capturePlayback(page, session, graphs) {
  const samples = []
  let reading = false
  await page.exposeFunction('reportHotClock', async sample => {
    const last = samples.at(-1)
    if (samples.length >= 24) samples.shift()
    samples.push(sample)
    // 仅在可播媒体连续不前进时读取一次渲染时钟。诊断连接排队时不叠加请求。
    if (reading || !last || last[1] !== sample[1] || last[2] !== sample[2] ||
        sample[4] || sample[5] < 3 || sample[6] || graphs?.size !== 1) return
    const [contextId] = graphs
    reading = true
    try {
      const { realtimeData } = await session.send('WebAudio.getRealtimeData', { contextId })
      sample.push(Math.round(realtimeData.currentTime * 1000))
    } catch {
      // 冷切歌可以关闭旧图。保留原始媒体时刻，音频图归属由主测试独立判断。
    } finally {
      reading = false
    }
  })
  await session.send('Performance.enable')
  const probe = await page.evaluateHandle(async () => {
    const audio = await import('/src/audio/mediaSession.ts')
    const read = () => {
      const el = audio.media
      const data = document.querySelector('#audio-system')?.dataset
      return [Math.round(performance.now()), data?.session, Math.round(el.currentTime * 1000),
        Math.round(Number(data?.clock) * 1000), el.paused, el.readyState, el.seeking]
    }
    const timer = setInterval(() => void window.reportHotClock(read()).catch(() => {}), 250)
    return { read, stop: () => clearInterval(timer) }
  })
  return {
    async record(round, graphs) {
      const dom = await session.send('Memory.getDOMCounters')
      const { metrics } = await session.send('Performance.getMetrics')
      const heap = metrics.find(x => x.name === 'JSHeapUsedSize')?.value
      assert.equal(graphs.size, 1)
      // 定时回执可能仍是定位中的旧值。通过进度断言后，在渲染端同一轮读取两只时钟。
      const clock = await probe.evaluate(p => p.read())
      console.log('热更新采样', JSON.stringify({ round, ...dom, heap, graphs: graphs.size, clock }))
      const [, id, media, ui, paused, ready, seeking] = clock
      assert.ok(id && !paused && ready >= 2 && !seeking && media >= 12200 && ui >= 12200,
        '跳转到第 12 秒后媒体和界面必须都恢复推进')
    },
    async stop() {
      try {
        await probe.evaluate(p => p.stop())
      } catch (error) {
        if (!page.isClosed()) throw error
      } finally {
        await probe.dispose()
      }
    },
    report() {
      console.error('最近时钟 [页面毫秒, 会话, 媒体毫秒, 界面毫秒, 暂停, 就绪级别, 定位中, 停滞时的音频图毫秒]', JSON.stringify(samples))
    }
  }
}

// 记录渲染端看见按钮的时刻。独立于驱动等待，不能替代原来的可见性断言。
export function reportFirstScreen() {
  const until = performance.now() + 11000
  const inspect = () => {
    const button = [...document.querySelectorAll('button')].find(el => el.textContent.trim() === '添加歌曲文件')
    if (button?.checkVisibility({ checkVisibilityCSS: true, checkOpacity: true }) &&
        button.offsetWidth && button.offsetHeight) {
      console.debug('lightmusic:visible', Math.round(performance.timeOrigin + performance.now()))
      return
    }
    if (performance.now() < until) requestAnimationFrame(inspect)
  }
  requestAnimationFrame(inspect)
}
