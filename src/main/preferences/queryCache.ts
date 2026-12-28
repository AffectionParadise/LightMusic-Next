// 同时限制页面计量成本和缓存规模。估算的是载荷大小，不能代表实际保留的堆内存，不记录地址。
export function estimatePage(value: unknown, depth = 0): number {
  if (typeof value === 'string') return 16 + value.length * 2
  if (value == null || typeof value !== 'object') return 8
  if (ArrayBuffer.isView(value)) return value.byteLength
  if (depth >= 4) return 128
  if (Array.isArray(value)) {
    const n = Math.min(6, value.length)
    let total = 0
    for (let i = 0; i < n; i++) total += estimatePage(value[Math.floor(i * value.length / n)], depth + 1)
    return 24 + Math.ceil(total * value.length / (n || 1))
  }
  let bytes = 24, count = 0
  for (const key in value) {
    if (!Object.hasOwn(value, key)) continue
    if (++count > 64) return bytes * 2
    bytes += 8 + key.length * 2 + estimatePage((value as Record<string, unknown>)[key], depth + 1)
  }
  return bytes
}

export type CacheEntry<T> = { time: number; value: T; estimate?: number }

// 两个限制同时生效。命中更新访问顺序，但不延长来源有效期。
export class QueryCache<T> extends Map<string, CacheEntry<T>> {
  private used = 0
  constructor(private limit: number, private budget: number) { super() }
  get estimatedBytes() { return this.used }
  override delete(key: string) {
    this.used -= super.get(key)?.estimate ?? 0
    return super.delete(key)
  }
  override clear() {
    this.used = 0
    super.clear()
  }
  override get(key: string) {
    const entry = super.get(key)
    if (!entry) return
    if (Date.now() - entry.time >= 120000) {
      this.delete(key)
      return
    }
    super.delete(key)
    super.set(key, entry)
    return entry
  }
  override set(key: string, entry: CacheEntry<T>) {
    this.delete(key)
    const estimate = estimatePage(entry.value) + key.length * 2
    if (estimate > this.budget || this.limit < 1) return this
    for (const [id, old] of this)
      if (entry.time - old.time >= 120000) this.delete(id)
    while (this.size >= this.limit || this.used + estimate > this.budget)
      this.delete(this.keys().next().value!)
    this.used += estimate
    return super.set(key, { ...entry, estimate })
  }
}

// 等待方可独立退出，已清除的请求不能移除或覆盖同键的新请求。
export class SharedPages<T> {
  private pending = new Map<string, { task: Promise<T>; control: AbortController; users: number }>()
  cancel(key: string) {
    const entry = this.pending.get(key)
    this.pending.delete(key)
    entry?.control.abort()
  }
  clear() {
    for (const entry of this.pending.values()) entry.control.abort()
    this.pending.clear()
  }
  read(key: string, signal: AbortSignal, load: (signal: AbortSignal) => Promise<T>) {
    signal.throwIfAborted()
    let entry = this.pending.get(key)
    if (!entry) {
      const control = new AbortController()
      const task = Promise.resolve().then(() => {
        control.signal.throwIfAborted()
        return load(control.signal)
      }).finally(() => {
        if (this.pending.get(key)?.control === control) this.pending.delete(key)
      })
      entry = { control, task, users: 0 }
      this.pending.set(key, entry)
    }
    const shared = entry
    shared.users++
    return new Promise<T>((resolve, reject) => {
      const leave = () => reject(signal.reason)
      const cancel = () => reject(shared.control.signal.reason)
      const dispose = () => {
        signal.removeEventListener('abort', leave)
        shared.control.signal.removeEventListener('abort', cancel)
      }
      signal.addEventListener('abort', leave, { once: true })
      shared.control.signal.addEventListener('abort', cancel, { once: true })
      shared.task.then(value => shared.control.signal.aborted ? cancel() : resolve(value), reject)
        .finally(dispose)
    }).finally(() => {
      if (--shared.users === 0 && this.pending.get(key) === shared) {
        this.pending.delete(key)
        shared.control.abort()
      }
    })
  }
}
