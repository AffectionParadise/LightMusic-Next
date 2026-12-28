// 原生输出可能在 Chromium 拒绝原音源前就绪，每次媒体加载只设一个负责人。
export function pcmStartup(convert: (id: string) => Promise<boolean>, jobs = new Map<string, Promise<boolean>>()) {
  let generation = 0
  let pending = false
  let reads = 0

  function reset() {
    generation++
    pending = false
    reads = 0
  }
  async function convertOnce(id: string) {
    // 多个会话可同时请求同一文件，避免多个写入者竞争重命名缓存。
    const task = jobs.get(id) ?? Promise.resolve().then(() => convert(id))
    jobs.set(id, task)
    try {
      return await task
    } catch {
      return false
    } finally {
      if (jobs.get(id) === task) jobs.delete(id)
    }
  }
  async function open(id: string, session: number, started: boolean) {
    if (pending) return
    if (reads && (started || reads >= 2)) return 'read-error'
    const owner = generation
    pending = true
    try {
      if (!reads) {
        const ok = await convertOnce(id)
        if (owner !== generation) return
        if (!ok) return 'conversion-error'
      } else {
        // 提前读取失败时仅重开一次已完成的 WAV，不重复解码或重播已发声的曲目。
        await new Promise<void>((resolve) => setTimeout(resolve, 120))
        if (owner !== generation) return
      }
      return 'light://pcm/' + id + '?session=' + session + '&read=' + ++reads
    } finally {
      if (owner === generation) pending = false
    }
  }
  return { open, reset, busy: () => pending, reading: () => reads > 0 }
}
