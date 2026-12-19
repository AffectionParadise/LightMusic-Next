// A native output can become ready while Chromium is still rejecting
// the original source. There is one owner per media load, not per event.
export function pcmStartup(convert: (id: string) => Promise<boolean>) {
  const jobs = new Map<string, Promise<boolean>>()
  let generation = 0
  let pending = false
  let reads = 0

  function reset() {
    generation++
    pending = false
    reads = 0
  }
  async function convertOnce(id: string) {
    // A second session can request the same file before the first
    // conversion completes. Never have two writers race the cache rename.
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
        // Reopen the completed WAV once on an early read failure. Do
        // not rerun the decoder or restart a song which already played.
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
