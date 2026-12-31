// 同一份读数必须属于仍在显示的就绪舞台，旧 iframe 可能仍连接着但已经失去就绪标记。
export function currentCompanionFrame(frame) {
  return frame.isConnected && document.querySelector('main > iframe.folia[data-stage-state=ready]') === frame
}

// 暂停时可复读同一文档。换文档必须重新配对前后音频读数，播放中每一帧都要独立配对。
export async function sampleCompanion({ frame, media, moving, inspect, verify, missing, wait, deadline, now = Date.now }) {
  const expired = () => now() >= deadline
  const timeout = { error: '超过副轨采样时限' }
  const detached = { error: '舞台文档已切换' }
  const remaining = deadline - now()
  if (remaining <= 0) return timeout
  let handle, host
  try {
    handle = await frame.elementHandle({ timeout: Math.min(4000, remaining) })
    if (expired()) return timeout
    host = await handle.contentFrame()
    if (!host || host.isDetached()) return detached
    if (expired()) return timeout
    const before = await media()
    let last
    for (;;) {
      if (expired()) return timeout
      if (host.isDetached()) return detached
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
    const after = await media()
    const sample = { ...last, before, after }
    if (host.isDetached()) return detached
    if (expired()) return { ...sample, ...timeout }
    await verify(sample, handle)
    if (host.isDetached()) return detached
    if (expired()) return { ...sample, ...timeout }
    if (!sample.error && !(await handle.evaluate(currentCompanionFrame))) return detached
    if (host.isDetached()) return detached
    return expired() ? { ...sample, ...timeout } : sample
  } catch (error) {
    if (error.name === 'TimeoutError' && !handle) return timeout
    if (/[Ff]rame (?:was |has been )?detached|Execution context was destroyed/.test(error.message))
      return detached
    throw error
  } finally {
    await handle?.dispose()
  }
}
