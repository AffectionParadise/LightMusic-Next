import type { Clock, State } from '../../../shared/model'

type Notify = (clock: Clock) => void
type Position = Pick<State, 'session' | 'current' | 'handoff' | 'time'>
type Engine = { apply: (state: State) => void; dispose: () => void; position: () => Position | undefined }

// 主窗口只有一个音频图。React 刷新会在同一轮先清理再挂载，只交接时钟接收者，保留播放位置和预载。
export function windowAudio(start: (notify: Notify) => Engine) {
  let generation = 0
  let engine: Engine | undefined
  let owner: { notify: Notify } | undefined

  function close() {
    owner = undefined
    const current = engine
    engine = undefined
    const position = current?.position()
    current?.dispose()
    return position
  }

  function attach(notify: Notify, resume?: Position) {
    const next = { notify }
    if (!engine) {
      const id = ++generation
      engine = start(clock => {
        if (generation === id) owner?.notify(clock)
      })
    }
    owner = next
    return {
      apply(state: State) {
        if (owner !== next) return
        // 队列快照并不逐帧更新。解码进度只允许恢复到同一个播放会话的首个状态。
        const previous = resume
        resume = undefined
        const restore = previous && previous.session === state.session && previous.current === state.current &&
          previous.handoff === state.handoff && !state.deferred && !state.mePlayback
        engine?.apply(restore ? { ...state, time: previous.time } : state)
      },
      dispose() {
        if (owner !== next) return
        owner = undefined
        // 若页面确实卸载，释放图和设备。迟到的清理不能关闭新页面正在使用的引擎。
        queueMicrotask(() => {
          if (!owner) close()
        })
      }
    }
  }
  return { attach, close }
}
