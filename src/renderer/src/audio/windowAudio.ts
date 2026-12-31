import type { Clock, State } from '../../../shared/model'

type Notify = (clock: Clock) => void
type Engine = {
  apply: (state: State) => void
  dispose: () => void
  canReplace: (state: State) => boolean
}
type Factory = (notify: Notify, state: State) => Engine

// 主窗口只有一个音频图。组件刷新只交接时钟接收者，音频模块刷新只更新下次开图的工厂。
export function windowAudio(start: Factory) {
  let generation = 0
  let engine: Engine | undefined
  let owner: { notify: Notify } | undefined
  let pending: Factory | undefined

  function release() {
    ++generation
    engine?.dispose()
    engine = undefined
    if (pending) {
      start = pending
      pending = undefined
    }
  }

  function open(state: State) {
    const id = generation
    engine = start(clock => {
      if (generation === id) owner?.notify(clock)
    }, state)
  }

  function attach(notify: Notify) {
    const next = { notify }
    owner = next
    return {
      apply(state: State) {
        if (owner !== next) return
        if (pending && engine?.canReplace(state)) release()
        // 首份有效快照决定设备模式。不要先打开默认输出再销毁重建，也不另发快照请求。
        if (!engine) open(state)
        engine?.apply(state)
      },
      dispose() {
        if (owner !== next) return
        owner = undefined
        // 若页面确实卸载，释放图和设备。迟到的清理不能关闭新页面正在使用的引擎。
        queueMicrotask(() => {
          if (!owner) release()
        })
      }
    }
  }

  function replace(factory: Factory) {
    if (!engine) start = factory
    else pending = factory === start ? undefined : factory
  }
  return { attach, replace }
}
