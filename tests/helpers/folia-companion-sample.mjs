// 长帧可能让静音样本在失败处理期间播完并重播。新动效才允许交接到同一样本的
// 新会话，当前动效和文件检查始终锁定原会话，保留导致换曲的首次失败。
export function nextCompanionSession(previous, session, state) {
  if (previous?.status !== 'fail' || state.session === session) return session
  if (!Number.isSafeInteger(state.session) || state.session <= session || state.playing ||
      state.queue.find(item => item.key === state.current)?.id !== 'a' ||
      !(state.duration > 20) || !state.lines.some(line => line.roman === 'sora'))
    throw Error('上一组失败后静音样本或基准歌词已变化')
  previous.sessionChanged = true
  return state.session
}

// 前后音频读数各自核对当前就绪舞台。后读同时检查宿主遮挡，避免在虚拟桌面上
// 额外往返三次。传给 Playwright 的函数必须自包含，不能捕获进程侧变量。
export async function companionHost(frame, options) {
  const current = () => frame.isConnected && document.querySelector('main > iframe.folia[data-stage-state=ready]') === frame
  if (!options) return current()
  if (!current()) return null
  const { playing, session, time, duration } = await window.light.initial()
  if (!current()) return null
  const clock = Number(document.querySelector('#audio-system')?.dataset.clock)
  const layout = options.bounds ? inspectHost(frame, options.bounds) : ''
  if (!current()) return null
  return { clock, playing, session, time, duration, stage: frame.dataset.stageState, layout }

  function inspectHost(frame, bounds) {
    if (!frame.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return '播放页舞台不可见'
    const b = frame.getBoundingClientRect()
    const left = b.left + b.width * bounds.left
    const right = b.left + b.width * bounds.right
    const top = b.top + b.height * bounds.top
    const bottom = b.top + b.height * bounds.bottom
    if (left < -1 || top < -1 || right > innerWidth + 1 || bottom > innerHeight + 1) return '字幕超出播放页'
    const bar = frame.closest('main')?.querySelector('.playback-bar')
    if (bar?.checkVisibility({ opacityProperty: true, visibilityProperty: true })) {
      const r = bar.getBoundingClientRect()
      if (
        Math.min(right, r.right) - Math.max(left, r.left) > 1 &&
        Math.min(bottom, r.bottom) - Math.max(top, r.top) > 1
      )
        return '播放栏与字幕重叠'
    }
    const saved = frame.style.pointerEvents
    try {
      frame.style.pointerEvents = 'auto'
      for (const y of [top + 1, (top + bottom) / 2, bottom - 1]) {
        const hit = document.elementFromPoint((left + right) / 2, y)
        if (hit !== frame) return '宿主页面遮挡字幕 ' + hit?.tagName
      }
    } finally {
      frame.style.pointerEvents = saved
    }
    return ''
  }
}

// 一个动效要连续检查 63 次。只保留刚通过身份核验的连接，下一次先核对父页面。
// 不复用任何音频、字幕或布局读数，旧舞台或异常路径一律重新获取。
export function companionStage() {
  let saved
  return {
    take() {
      const previous = saved
      saved = undefined
      return previous
    },
    keep(handle, host) { saved = { handle, host } },
    async [Symbol.asyncDispose]() {
      await this.take()?.handle.dispose()
    }
  }
}

// 暂停时可复读同一文档。换文档必须重新配对前后音频读数，播放中每一帧都要独立配对。
export async function sampleCompanion({ frame, stage, moving, inspect, verify, missing, wait, deadline, now = Date.now }) {
  const expired = () => now() >= deadline
  const timeout = { error: '超过副轨采样时限', step: '获取舞台' }
  const detached = { error: '舞台文档已切换' }
  const remaining = deadline - now()
  if (remaining <= 0) return timeout
  let { handle, host } = stage?.take() ?? {}
  try {
    if (!handle) {
      handle = await frame.elementHandle({ timeout: Math.min(4000, remaining) })
      if (expired()) return timeout
      host = await handle.contentFrame()
    }
    if (!host || host.isDetached()) return detached
    if (expired()) return timeout
    timeout.step = '音频前读'
    const before = await handle.evaluate(companionHost, {})
    if (!before) return detached
    let reads = 0
    let last
    for (;;) {
      if (expired()) return timeout
      if (host.isDetached()) return detached
      timeout.step = '检查副轨'
      const start = now()
      last = await inspect(host)
      reads++
      if (host.isDetached()) return detached
      if (expired()) {
        timeout.step += '第' + reads + '次，单读' + (now() - start) + '毫秒，' + (last.error || '内容已匹配')
        return { ...last, before, ...timeout }
      }
      if (!last.error || moving) break
      if (last.caption === null) missing({ ...last, before })
      if (now() + 65 >= deadline) break
      await wait(65)
      if (host.isDetached()) return detached
      if (expired()) return { ...last, before }
      if (!(await handle.evaluate(companionHost))) return detached
    }
    timeout.step = '音频后读与布局'
    const after = await handle.evaluate(companionHost, { bounds: last.error ? undefined : last.bounds })
    if (!after) return detached
    const sample = { ...last, before, after }
    if (host.isDetached()) return detached
    if (expired()) return { ...sample, ...timeout }
    timeout.step = '核对音频'
    await verify(sample)
    if (!sample.error && after.layout) sample.error = after.layout
    if (host.isDetached()) return detached
    if (expired()) return { ...sample, ...timeout }
    // 播放中音频和画面可能相差一帧。前后读数均验证了当前文档，重采时只复用连接，
    // 仍返回这次错误，下一次必须重新获取音频、歌词和布局。超时与文档替换在上面直接退出。
    if (stage && (!sample.error || (moving && !after.layout))) {
      stage.keep(handle, host)
      handle = undefined
    }
    return sample
  } catch (error) {
    if (error.name === 'TimeoutError' && !handle) return timeout
    if (/[Ff]rame (?:was |has been )?detached|Execution context was destroyed/.test(error.message))
      return detached
    throw error
  } finally {
    await handle?.dispose()
  }
}
