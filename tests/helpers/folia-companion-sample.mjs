// 同一份读数必须属于仍在显示的就绪舞台，旧 iframe 可能仍连接着但已经失去就绪标记。
export function currentCompanionFrame(frame) {
  return frame.isConnected && document.querySelector('main > iframe.folia[data-stage-state=ready]') === frame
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
export async function sampleCompanion({ frame, stage, media, moving, inspect, verify, missing, wait, deadline, now = Date.now }) {
  const expired = () => now() >= deadline
  const timeout = { error: '超过副轨采样时限', step: '获取舞台' }
  const detached = { error: '舞台文档已切换' }
  const remaining = deadline - now()
  if (remaining <= 0) return timeout
  let { handle, host } = stage?.take() ?? {}
  try {
    if (handle) {
      if (host.isDetached() || !(await handle.evaluate(currentCompanionFrame))) return detached
    } else {
      handle = await frame.elementHandle({ timeout: Math.min(4000, remaining) })
      if (expired()) return timeout
      host = await handle.contentFrame()
    }
    if (!host || host.isDetached()) return detached
    if (expired()) return timeout
    timeout.step = '音频前读'
    const before = await media()
    let last
    for (;;) {
      if (expired()) return timeout
      if (host.isDetached()) return detached
      timeout.step = '检查副轨'
      last = await inspect(host)
      if (host.isDetached()) return detached
      if (expired()) return { ...last, before, ...timeout }
      if (!last.error || moving) break
      if (last.caption === null) missing({ ...last, before })
      if (now() + 65 >= deadline) break
      await wait(65)
      if (host.isDetached()) return detached
      if (expired()) return { ...last, before }
      if (!(await handle.evaluate(currentCompanionFrame))) return detached
    }
    timeout.step = '音频后读'
    const after = await media()
    const sample = { ...last, before, after }
    if (host.isDetached()) return detached
    if (expired()) return { ...sample, ...timeout }
    timeout.step = '核对布局'
    await verify(sample, handle)
    if (host.isDetached()) return detached
    if (expired()) return { ...sample, ...timeout }
    timeout.step = '核对舞台'
    if (!sample.error && !(await handle.evaluate(currentCompanionFrame))) return detached
    if (host.isDetached()) return detached
    if (expired()) return { ...sample, ...timeout }
    if (stage && !sample.error) {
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
