// 主台与备用台共用两个转码名额。同曲复用一个写入者，每台最多等待一个仍有效的请求。
export function conversionPool() {
  return {
    jobs: new Map<string, Promise<boolean>>(),
    waiting: new Set<() => void>()
  }
}

// 原生输出可能在 Chromium 拒绝原音源前就绪，每次媒体加载只设一个负责人。
export function pcmStartup(convert: (id: string) => Promise<boolean>, { jobs, waiting } = conversionPool()) {
  let generation = 0
  let pending = false
  let reads = 0
  let wake: (() => void) | undefined

  function reset(adopted = false) {
    generation++
    wake?.()
    pending = false
    // 已接管的 WAV 延续同一次读取预算，首包失败只允许重开一次。
    reads = adopted ? 1 : 0
  }
  async function convertOnce(id: string, owner: number) {
    while (!jobs.has(id) && jobs.size >= 2) {
      await new Promise<void>(resolve => {
        const resume = () => {
          waiting.delete(resume)
          wake = undefined
          resolve()
        }
        wake = resume
        waiting.add(resume)
      })
      if (generation !== owner) return false
    }
    const task = jobs.get(id) ?? Promise.resolve().then(() => convert(id))
    jobs.set(id, task)
    try {
      return await task
    } catch {
      return false
    } finally {
      if (jobs.get(id) === task) {
        jobs.delete(id)
        for (const resume of waiting) resume()
      }
    }
  }
  async function open(id: string, session: number, started: boolean) {
    if (pending) return
    if (reads && (started || reads >= 2)) return 'read-error'
    const owner = generation
    pending = true
    try {
      if (!reads) {
        const ok = await convertOnce(id, owner)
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
