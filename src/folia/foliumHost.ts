import type { SpectrumFrame } from '../shared/spectrumFrame'
import { supportsEarlyRedraw } from '../shared/foliumRedraw'
import { foliumAudio, foliumBudget } from './foliumAudio'
import { createFoliumPacer, foliumRate } from './foliumPacing'

type Size = Readonly<{ width: number; height: number }>
type Dispose = () => void
type Frame = (timestamp: number) => void
type Signal = (timestamp: number, redraw?: { time: number; sent: number; issuedAt: number; early?: boolean }) => boolean
type Resize = (size: Size) => void
type Scope = {
  onFrame: (listener: Frame) => Dispose
  onResize: (container: Element, listener: Resize) => Dispose
}
type StageState = {
  // OBS 浏览器源可单独接收歌词和时钟，没有本机音频会话。
  session?: number
  mode: string
  paused: boolean
  staticMode: boolean
  preview: boolean
  exporting: boolean
  frameLimit?: number
}
type Mount = { audio?: unknown; isPaused?: () => boolean; staticMode?: boolean; matchesLiziSession?: (session?: number) => boolean }
const noop = () => {}

// 一个隔离舞台文档一份。只接管挂载视图，定时器、异常上报和帧循环继续由上游作用域负责。
export function createFoliumHost(
  owner: () => Document = () => document,
  now: () => number = () => performance.now()
) {
  let state: StageState | undefined
  let snapshot: SpectrumFrame | undefined
  let revision = 0
  let frameRevision = -1
  let timestamp = -Infinity
  let lastWindowFrame = -Infinity
  const admit = createFoliumPacer()
  let rate = 0
  let coalesced = 0
  let lastId = -1
  let sampled = -Infinity
  let consumed = 0
  let lastRead = -1
  let closed = false
  let presented = 0
  let skipped = 0
  let resized = 0
  let discarded = 0
  const mounts = new Set<Dispose>()
  const signals = new Map<Dispose, Signal>()
  let lastFrameAt = -Infinity
  let lastSignalAt = -Infinity
  let earlyRedraw = false
  let pending: ReturnType<typeof setTimeout> | undefined
  let relayed = 0
  const budgets = new Map<string, { users: number; cost: ReturnType<typeof foliumBudget> }>()
  const visible = () => !closed && !!state && !owner().hidden && !owner().defaultView?.closed
  const still = () => !!state?.staticMode || !!state?.exporting
  const paused = () => !visible() || still() || !!state?.paused
  const read = () => {
    if (!state || paused() || !snapshot || snapshot.session !== state.session) return
    // 合成预览和实播都不能在窗口长时间停顿后沿用旧峰值。
    if (snapshot.source !== (state.preview ? 'preview' : 'live') || now() - sampled > 350) return
    return snapshot
  }
  // 只统计模组实际读取的有效帧。诊断探针、同帧多次读取和静音均不增加计数。
  function consume() {
    const frame = read()
    if (frame && lastRead !== frame.frameId) {
      consumed++
      lastRead = frame.frameId
    }
    return frame
  }
  function cancelSignal() {
    if (pending !== undefined) clearTimeout(pending)
    pending = undefined
  }
  function configure(next: StageState) {
    if (closed) return
    cancelSignal()
    const previous = state
    const switched = !previous || previous.session !== next.session || previous.preview !== next.preview
    if (switched) {
      snapshot = undefined
      lastId = -1
      lastRead = -1
    }
    if (switched || previous.mode !== next.mode || previous.paused !== next.paused ||
        previous.staticMode !== next.staticMode || previous.exporting !== next.exporting)
      revision++
    rate = foliumRate(next.frameLimit, next.preview, next.paused && !next.staticMode && !next.exporting)
    earlyRedraw = supportsEarlyRedraw(next.mode, next.frameLimit)
    state = next
    if (still() || next.paused) snapshot = undefined
  }
  function relayFrame(at: number, time?: number) {
    const age = at - sampled
    const gap = at - lastFrameAt
    // 常规帧后的第一份新鲜频谱可以提前补绘。连续补绘仍至少相隔 80 毫秒。
    const early = gap < 100
    if (early && (!earlyRedraw || lastSignalAt >= lastFrameAt || age >= 40 || !Number.isFinite(time))) return
    lastSignalAt = at
    // sent 含采样前的传输耗时，用于跨文档判过期。连续中继的间隔只取同一宿主的两个单调时刻。
    const redraw = typeof time === 'number' && Number.isFinite(time) && age < 100 &&
      (early || ((!rate || rate > 10) && gap >= (rate ? 2000 / rate : 0)))
      ? { time, sent: Date.now() - age, issuedAt: at, ...(early && { early: true }) } : undefined
    for (const relay of signals.values()) {
      try { if (relay(at, redraw)) relayed++ } catch { skipped++ }
    }
  }
  function accept(frame: SpectrumFrame, transitMs = 0, time?: number) {
    if (closed || state?.session === undefined || frame.session !== state.session || !Number.isSafeInteger(frame.frameId) ||
        frame.frameId < 0 || frame.frameId < lastId) {
      discarded++
      return false
    }
    const distinct = lastId !== frame.frameId
    if (pending !== undefined) cancelSignal()
    lastId = frame.frameId
    snapshot = undefined
    if (!paused() && !frame.paused && frame.playing && frame.source === (state.preview ? 'preview' : 'live') &&
        frame.bins instanceof Uint8Array && frame.bins.length > 0 && frame.bins.length <= 16384 &&
        frame.fftSize === frame.bins.length * 2 && frame.bands) {
      snapshot = frame
      // 两个文档的单调时钟起点不同。入队耗时只扣一次，之后用本地单调时钟判定有效期。
      const at = now()
      sampled = Number.isFinite(transitMs) ? at - Math.max(0, transitMs) : -Infinity
      // 端口比主帧先恢复时，已核验的沙箱可按当前频段和歌词位置单次绘制，不补发动画回调或节拍。
      if (signals.size && distinct && frameRevision === revision && at - lastFrameAt >= 40 && at - sampled <= 350) {
        const wait = lastSignalAt + 80 - at
        if (wait <= 0) relayFrame(at, time)
        else if (earlyRedraw && wait <= 8 && lastSignalAt > lastFrameAt && Number.isFinite(time) && at - sampled + wait < 100) {
          // 两个 40 毫秒时钟可能只隔 79 毫秒。只等剩余时间，不为取整误差再错过整个采样周期。
          const timer = setTimeout(() => {
            if (pending !== timer) return
            pending = undefined
            const current = now()
            if (!paused() && snapshot === frame && frameRevision === revision &&
                current - sampled < 100 && current - lastSignalAt >= 80) relayFrame(current, time)
          }, Math.ceil(wait) + 1)
          pending = timer
        }
      }
    }
    return true
  }
  function beginFrame(time: number) {
    // 动画库可在同一文档帧内多次刷新，库时间戳不同也只能分发一次。
    const timeline = owner().timeline?.currentTime
    const current = typeof timeline === 'number' ? timeline : time
    if (!visible() || !Number.isFinite(time) || time <= timestamp || current <= lastWindowFrame) {
      coalesced++
      return false
    }
    lastWindowFrame = current
    if (!admit(current, rate, frameRevision !== revision)) return false
    // 中途切歌或换场景时，同一批剩余回调不能读到新会话。下一次宿主帧重新核验。
    timestamp = time
    if (pending !== undefined) cancelSignal()
    lastFrameAt = now()
    frameRevision = revision
    return true
  }
  function mount(id: string, where: string, element: Element, view: Mount, scope: Scope) {
    const doc = element.ownerDocument
    const mode = where.startsWith('visualizer ') ? 'mod:' + where.slice('visualizer '.length) : undefined
    const budget = budgets.get(id) ?? { users: 0, cost: foliumBudget() }
    budget.users++
    budgets.set(id, budget)
    let ended = false
    let dirty = 0
    // 玻璃视窗在提交新快照前继续归属旧会话。静态或无会话的实例仍绑定在挂载时的会话。
    const glass = id === 'lizi-581-spatial-glass'
    const session = state?.session
    const matches = glass ? view.matchesLiziSession ?? ((next?: number) => session === next) : undefined
    const active = () => !ended && visible() && owner() === doc && element.ownerDocument === doc &&
      element.isConnected && (!mode || state?.mode === mode) && (!matches || matches(state?.session))
    const isPaused = () => !active() || paused() || !!view.isPaused?.()
    const audio = foliumAudio(() => isPaused() ? undefined : consume())
    const frames = new Map<Frame, Dispose>()
    const sizes = new Set<Dispose>()
    function onFrame(callback: Frame) {
      if (typeof callback !== 'function') throw new TypeError('onFrame 需要回调函数')
      if (ended || closed) return noop
      const existing = frames.get(callback)
      if (existing) return existing
      // 帧内重新订阅时，同一时间戳仍属于旧批次，新监听器只能从下一帧开始。
      let last = timestamp, lastDirty = -1, lastRevision = -1
      const off = scope.onFrame(time => {
        if (!active() || frames.get(callback) !== cancel || frameRevision !== revision ||
            time !== timestamp || time <= last) return
        last = time
        if (still() && dirty === lastDirty && revision === lastRevision) return
        if (!still() && !budget.cost.admit(time)) {
          skipped++
          return
        }
        lastDirty = dirty
        lastRevision = revision
        presented++
        const start = now()
        // 异常和异步拒绝交回上游按模组隔离，失败的帧仍须计入该模组的预算。
        try { return callback(time) } finally { budget.cost.charge(now() - start) }
      })
      const cancel = () => {
        if (frames.get(callback) !== cancel) return
        frames.delete(callback)
        off()
      }
      frames.set(callback, cancel)
      return cancel
    }
    function onResize(callback: Resize) {
      if (typeof callback !== 'function') throw new TypeError('onResize 需要回调函数')
      if (ended || closed) return noop
      let width = -1, height = -1
      const off = scope.onResize(element, size => {
        if (!active() || !sizes.has(cancel) || !Number.isFinite(size.width) || !Number.isFinite(size.height) ||
            size.width < 0 || size.height < 0 || (size.width === width && size.height === height)) return
        width = size.width
        height = size.height
        dirty++
        resized++
        return callback(Object.freeze({ width, height }))
      })
      const cancel = () => { if (sizes.delete(cancel)) off() }
      sizes.add(cancel)
      return cancel
    }
    function close() {
      if (ended) return
      ended = true
      mounts.delete(close)
      signals.delete(close)
      if (!signals.size) cancelSignal()
      frames.forEach(off => off())
      sizes.forEach(off => off())
      if (!--budget.users) budgets.delete(id)
    }
    if (closed) close()
    else mounts.add(close)
    return {
      bind<T extends object>(context: T) {
        if (view.audio) Object.assign(context, { audio })
        if (glass || 'readLiziSong' in view) Object.assign(context, {
          onLiziSignal(callback: Signal) {
            if (ended || closed) return
            signals.set(close, (at, redraw) => {
              if (isPaused() || frameRevision !== revision) return false
              return callback(at, redraw)
            })
          }
        })
        if (view.isPaused) Object.assign(context, { isPaused })
        if ('staticMode' in view)
          Object.defineProperty(context, 'staticMode', { enumerable: true, get: () => !active() || still() || !!view.staticMode })
        return Object.freeze(Object.assign(context, { onFrame, onResize }))
      },
      close
    }
  }
  return {
    configure, accept, beginFrame, mount,
    isPreview: (mode: string) => state?.mode === mode && state.preview && !still(),
    audio: (current: () => boolean) => foliumAudio(() => current() ? consume() : undefined),
    report() {
      const live = read()
      return {
        session: state?.session, frameId: lastId, source: live?.source ?? 'silent', consumed,
        power: live?.power ?? 0, paused: paused(), staticMode: still(), presented, skipped, resized, discarded, coalesced, relayed,
        reduced: [...budgets.values()].filter(b => b.cost.reduced).length
      }
    },
    close() {
      closed = true
      cancelSignal()
      state = snapshot = undefined
      mounts.forEach(stop => stop())
      budgets.clear()
    }
  }
}

export const foliumHost = createFoliumHost()
