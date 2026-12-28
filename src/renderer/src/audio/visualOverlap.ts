// 界面只观察 smartBlend 已采样的播放台时钟，不增设计时器或媒体监听器驱动播放或推断过渡。
type Frame = {
  serial: number
  session: number
  key: string
  id: string
  progress: number
  incoming: number
}
type Receiver = (sample: Frame | null) => void

export function overlapFeed() {
  const listeners = new Set<Receiver>()
  let latest: Frame | null = null
  let serial = 0
  function emit(sample: Frame | null) {
    latest = sample
    if (!listeners.size) return
    // 观察器独立于混音更新，丢弃已过期采样，包括启动后立即跳转或中止的情况。
    queueMicrotask(() => {
      if (sample === latest) for (const listen of listeners) listen(sample)
    })
  }
  return {
    observe(listen: Receiver) {
      listeners.add(listen)
      listen(latest)
      return () => { listeners.delete(listen) }
    },
    start(session: number, key: string, id: string, seconds: number, lead = 0) {
      const token = ++serial
      if (latest) emit(null)
      let closed = false
      return {
        sample(t: number, incoming: number) {
          if (closed || token !== serial || !Number.isFinite(t) || !Number.isFinite(incoming) ||
              incoming < 0 || !(seconds > lead && lead >= 0)) return
          const elapsed = t * seconds - lead
          if (!(elapsed > 0)) return
          // Folia 用平滑阶跃在 0.5 处切换文字。轻音在弱起结束后的中点请求接管。
          const x = Math.min(1, elapsed / (seconds - lead))
          emit({ serial: token, session, key, id, progress: x * x * (3 - 2 * x), incoming })
        },
        end(promoted = false) {
          if (closed || token !== serial) return
          closed = true
          if (!latest) return
          if (promoted) {
            // 新会话配置会替换画面，提前清空会短暂切回旧封面。
            emit({ ...latest, progress: 1 })
            const settled = latest
            queueMicrotask(() => { if (latest === settled) latest = null })
          } else emit(null)
        }
      }
    }
  }
}
export const visualOverlap = overlapFeed()
