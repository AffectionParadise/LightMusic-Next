import type { Local, State } from '../../shared/model'
import { fullLength, mixInputLimit, type AudioCache, type Writer } from './mediaBuffer'

type Input = { path: string; size?: number } | { bytes: Buffer }
type Observation = {
  session: string
  repeat: boolean
  pending: boolean
  resolve: (value: Input | undefined) => void
}

// 每次分析只等待同一响应或已完成的缓存。停止观察不会取消正在播放的响应。
export class MixInputs {
  private listeners = new Map<Local, Observation>()
  nextRecording?: Local
  constructor(private audioCache: Pick<AudioCache, 'mixInput'>) {}

  clear() {
    for (const listener of this.listeners.values()) listener.resolve(undefined)
    this.listeners.clear()
    this.nextRecording = undefined
  }

  // 观察正在播放的同一响应，不另发请求或建磁盘缓存。排除分片、直播及权限受限的内容。
  observe(t: Local, r: Response, session: string | null, s: State, delivered = t): Writer | undefined {
    const observer = this.listeners.get(t)
    const size = fullLength(r),
      range = r.headers.get('content-range')
    if (
      !observer ||
      (session !== observer.session && !(observer.repeat && session === 'next-' + observer.session)) ||
      (observer.repeat && delivered !== t) ||
      observer.pending ||
      t.noDownload ||
      t.restricted ||
      delivered.restricted ||
      delivered.noDownload ||
      !size ||
      size > mixInputLimit(observer.repeat) ||
      (session !== String(s.session) && session !== 'next-' + s.session) ||
      !r.ok ||
      (r.status !== 200 && r.status !== 206) ||
      ((range || r.status === 206) && range !== 'bytes 0-' + (size - 1) + '/' + size)
    )
      return
    observer.pending = true
    // 暂停解码器可能提前停止拉取。预读与分析共用限容存储，取消分析不得使仍在供应播放的字节失效。
    const memory = Buffer.alloc(size)
    let offset = 0
    return {
      memory,
      write: async (chunk) => {
        if (offset + chunk.length <= size) memory.set(chunk, offset)
        offset += chunk.length
      },
      finish: async (ok) => {
        if (observer !== this.listeners.get(t)) return
        observer.pending = false
        if (ok && offset === size && (session === String(s.session) || session === 'next-' + s.session)) {
          if (session === 'next-' + s.session) this.nextRecording = delivered
          observer.resolve({ bytes: memory })
        }
      }
    }
  }

  async read(
    t: Local,
    key: string,
    session: string,
    signal: AbortSignal,
    repeat: boolean
  ): Promise<Input | undefined> {
    if (signal.aborted) return
    if (t.path) return { path: t.path }
    if (!t.source || t.restricted || t.noDownload || t.format === 'M3U8') return
    let entry: Observation
    const cancel = () => entry.resolve(undefined)
    const observer = new Promise<Input | undefined>((resolve) => {
      entry = { session, repeat, resolve, pending: false }
      this.listeners.set(t, entry)
      signal.addEventListener('abort', cancel, { once: true })
    })
    const cacheRead = key ? new AbortController() : undefined
    try {
      if (!cacheRead) return await observer
      const readSignal = AbortSignal.any([signal, cacheRead.signal])
      // 过期、缺失或超出分析上限的缓存不能抢先结束对新响应的观察。
      const cached = this.audioCache.mixInput(key, readSignal, repeat)
      return await Promise.race([cached.then((value) => value ?? observer), observer])
    } finally {
      // 替代内容无法缓存时响应仍可能结束，仅释放待处理查询，不干扰活动解码器。
      cacheRead?.abort()
      signal.removeEventListener('abort', cancel)
      if (this.listeners.get(t) === entry!) this.listeners.delete(t)
    }
  }
}
