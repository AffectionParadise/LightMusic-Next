import assert from 'node:assert/strict'

// 采样不依赖下一次绘制。若时钟检查超时，已收到的采样可区分媒体等待与渲染端迟滞。
// 仅在 --stress 下使用合成信号的测试窗口，不保存媒体、页面内容或堆快照。
export async function capturePlayback(page, session) {
  const samples = []
  await page.exposeFunction('reportHotClock', sample => {
    if (samples.length >= 24) samples.shift()
    samples.push(sample)
  })
  const timer = await page.evaluate(async () => {
    const audio = await import('/src/audio/mediaSession.ts')
    return setInterval(() => {
      const el = audio.media
      const data = document.querySelector('#audio-system')?.dataset
      void window.reportHotClock([Math.round(performance.now()), data?.session, Math.round(el.currentTime * 1000),
        Math.round(Number(data?.clock) * 1000), el.paused, el.readyState]).catch(() => {})
    }, 250)
  })
  await session.send('Performance.enable')
  return {
    async record(round, graphs) {
      const dom = await session.send('Memory.getDOMCounters')
      const { metrics } = await session.send('Performance.getMetrics')
      const heap = metrics.find(x => x.name === 'JSHeapUsedSize')?.value
      assert.equal(graphs.size, 1)
      console.log('热更新采样', JSON.stringify({ round, ...dom, heap, graphs: graphs.size, clock: samples.at(-1) }))
    },
    async stop() {
      try {
        await page.evaluate(id => clearInterval(id), timer)
      } catch (error) {
        if (!page.isClosed()) throw error
      }
    },
    report() {
      console.error('最近时钟 [页面毫秒, 会话, 媒体毫秒, 界面毫秒, 暂停, 就绪级别]', JSON.stringify(samples))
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
