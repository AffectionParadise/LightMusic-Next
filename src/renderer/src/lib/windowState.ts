import type { Clock, State } from '../../../shared/model'

export const silent: Clock = { bins: [], time: 0, duration: 0, peak: 0, session: -1 }

// 主界面和音频引擎共用一次快照请求。先发请求再登记推送，避免首次订阅触发的队列同步早于快照。
export function watchWindowState(
  bridge: { initial: () => Promise<State>; onState: (listener: (state: State) => void) => () => void },
  accept: (state: State) => void,
  ready: () => void
) {
  let closed = false
  let received = false
  function publish(state: State) {
    if (closed) return
    const first = !received
    received = true
    accept(state)
    if (first && !closed) ready()
  }
  const initial = bridge.initial()
  const unsubscribe = bridge.onState(publish)
  void initial.then(
    state => {
      if (state && !received) publish(state)
    },
    () => {
      // 推送仍可完成初始化，不用空资料覆盖真实队列。
      if (!closed && !received) console.error('初始状态读取失败，等待主进程同步')
    }
  )
  return () => {
    if (closed) return
    closed = true
    unsubscribe()
  }
}

type Seek = { session: number; time: number }

// 切换会话后的首个时钟可能尚未到达，不能沿用上一首的缓冲、频谱或拖动。
export function playbackReadings(state: Pick<State, 'session' | 'time' | 'duration'>,
  clock: Clock, drag: Seek | null, length?: number) {
  const matches = clock.session === state.session
  return {
    clock: matches ? clock : silent,
    time: matches ? clock.time : state.time,
    total: (matches ? clock.duration : 0) || state.duration || length || 0,
    drag: drag?.session === state.session ? drag : null
  }
}
