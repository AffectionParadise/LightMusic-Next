import { readSpectrumBands, spectrumPower, type SpectrumEnergy } from '../../../core/spectrumEnergy'
import { beatOnset } from '../../../core/spectrumBeat'
import type { FoliaFeatures } from '../../../shared/foliaAnalysis'
import type { Clock } from '../../../shared/model'
import {
  emptySpectrumBands,
  emptySpectrumEnergy,
  type SpectrumFrame,
  type SpectrumFrameSource
} from '../../../shared/spectrumFrame'
import { shareSpectrum } from './spectrumBus'
import { matchesSpectrum, stageSpectrum, type StageSpectrumInput } from './stageSpectrum'

export type SpectrumFrameConsumerState = {
  session: number
  playing: boolean
  paused?: boolean
  enabled?: boolean
  fps?: number
  analysis?: FoliaFeatures
}

type SpectrumSource = Exclude<ReturnType<typeof shareSpectrum>, undefined>
type ClockListener = (now: number, packet: Clock) => void

export type SpectrumFrameSchedulerHost = {
  requestFrame: (callback: (now: number) => void) => number
  cancelFrame: (id: number) => void
  hidden?: () => boolean
}

type Subscriber = {
  state: () => SpectrumFrameConsumerState
  receive?: (frame: SpectrumFrame) => void
  closed: boolean
  latest?: SpectrumFrame
}

type SchedulerOptions = {
  host?: SpectrumFrameSchedulerHost
  openSource?: (session: number) => SpectrumSource | undefined
}

export type SpectrumFrameSchedulerStats = {
  subscribers: number
  sourceSession?: number
  frameId: number
  reads: number
  publishes: number
  deliveryErrors: number
}

function browserHost(): SpectrumFrameSchedulerHost {
  const requestFrame = typeof requestAnimationFrame === 'function'
    ? requestAnimationFrame.bind(globalThis)
    : (callback: (now: number) => void) => {
        const timer = globalThis.setTimeout(() => callback(performance.now()), 16)
        return Number(timer)
      }
  const cancelFrame = typeof cancelAnimationFrame === 'function'
    ? cancelAnimationFrame.bind(globalThis)
    : (id: number) => globalThis.clearTimeout(id)
  return {
    requestFrame,
    cancelFrame,
    hidden: () => typeof document !== 'undefined' && document.hidden
  }
}

function copyEnergy(value: SpectrumEnergy | undefined) {
  return value
    ? { bass: value.bass, body: value.body, air: value.air }
    : emptySpectrumEnergy()
}

function sourceFrame(
  session: number,
  frameId: number,
  timestamp: number,
  source: SpectrumSource | undefined,
  bins: Uint8Array | undefined,
  energy: SpectrumEnergy | undefined,
  playing: boolean,
  paused: boolean
): SpectrumFrame {
  const bands = emptySpectrumBands()
  if (bins && source) readSpectrumBands(bands, bins, source.rate)
  const live = !!bins && !!energy && !!source
  const kind: SpectrumFrameSource = live ? 'live' : 'fallback'
  return {
    session,
    frameId,
    timestamp,
    sampleRate: source?.rate ?? 0,
    fftSize: source?.fftSize ?? 0,
    power: spectrumPower(bands),
    bands,
    energy: copyEnergy(energy),
    bins,
    source: kind,
    playing,
    paused,
    degraded: !live
  }
}

function silentFrame(session: number, timestamp: number, frameId: number, paused: boolean): SpectrumFrame {
  return {
    session,
    frameId,
    timestamp,
    sampleRate: 0,
    fftSize: 0,
    power: 0,
    bands: emptySpectrumBands(),
    energy: emptySpectrumEnergy(),
    source: 'silent',
    playing: false,
    paused,
    degraded: false
  }
}

export function createSpectrumFrameScheduler(options: SchedulerOptions = {}) {
  const host = options.host ?? browserHost()
  const openSource = options.openSource ?? shareSpectrum
  const subscribers = new Set<Subscriber>()
  let source: SpectrumSource | undefined
  let sourceSession: number | undefined
  let raf = 0
  let listeners = 0
  let due = 0
  let lastSample = -Infinity
  let lastSession: number | undefined
  let frameId = 0
  let reads = 0
  let publishes = 0
  let deliveryErrors = 0
  let sharedFrame: SpectrumFrame | undefined
  let clock: { session: number; id: number; time: number; now: number; snapshot?: SpectrumFrame } | undefined
  const stages = new Set<object>()
  const playback = new Map<object, { session: number; emit: ClockListener }>()
  const previewPeriod = 40
  const fallbackPeriod = 3 * previewPeriod
  const previews = new Map<object, { due: number; fallback: number; early: boolean; emit: (now: number) => void }>()

  function closeSource() {
    sharedFrame = undefined
    clock = undefined
    source?.close()
    source = undefined
    sourceSession = undefined
  }

  function schedule() {
    if ((!listeners && !previews.size) || raf) return
    raf = host.requestFrame(tick)
  }

  function cancelIdle() {
    if (listeners || previews.size || !raf) return
    host.cancelFrame(raf)
    raf = 0
  }

  function wake() {
    due = 0
    schedule()
  }

  function activeStates() {
    const states: Array<{ subscriber: Subscriber; state: SpectrumFrameConsumerState }> = []
    for (const subscriber of subscribers) {
      if (subscriber.closed) continue
      try {
        const state = subscriber.state()
        states.push({ subscriber, state })
      } catch {
        states.push({
          subscriber,
          state: { session: -1, playing: false, paused: true, enabled: false }
        })
      }
    }
    return states
  }

  function intervalOf(states: Array<{ state: SpectrumFrameConsumerState }>) {
    const active = states.filter(({ state }) => state.enabled !== false && state.playing && !state.paused && state.session >= 0)
    if (!active.length) return 250
    if (host.hidden?.()) return 250
    if (active.some(({ state }) => state.fps === 0)) return 0
    const fps = Math.max(...active.map(({ state }) =>
      Number.isFinite(state.fps) && state.fps! > 0 ? state.fps! : 60
    ))
    return 1000 / Math.max(1, Math.min(60, fps))
  }

  function ensureSource(session: number) {
    if (source && sourceSession === session && source.current()) return source
    closeSource()
    sourceSession = session
    source = openSource(session)
    return source
  }

  function deliver(states: ReturnType<typeof activeStates>, now: number, base?: SpectrumFrame) {
    const id = base?.frameId ?? frameId
    for (const { subscriber, state } of states) {
      if (subscriber.closed) continue
      if (state.enabled === false) {
        subscriber.latest = undefined
        continue
      }
      const live = base && state.session === base.session && state.playing && !state.paused
      const paused = state.paused ?? (!state.playing || !base)
      const last = subscriber.latest
      if (live ? last === base : last?.source === 'silent' && last.session === state.session &&
          last.paused === paused && last.frameId === id) continue
      const frame = live ? base : silentFrame(state.session, now, id, paused)
      subscriber.latest = frame
      // 一处绘制异常不能中断后续订阅，也不能阻止窗口调度下一帧。
      try { subscriber.receive?.(frame) } catch { deliveryErrors++ }
    }
  }

  function sampleAt(now: number, force = false) {
    const states = activeStates()
    if (!states.length) return
    const live = states.find(({ state }) => state.enabled !== false && state.playing && !state.paused && state.session >= 0)
    const interval = intervalOf(states)
    if (!live) {
      if (lastSession !== undefined) closeSource()
      lastSession = undefined
      lastSample = now
      deliver(states, now)
      return
    }
    const session = live.state.session
    // 背景已按绘制预算选好时隙。没有主动推送时只合并同帧读取，避免拿到上一时隙的拍点。
    const cacheWindow = listeners && interval ? interval * 0.9 : 2
    if (lastSession === session && sharedFrame && (!source || source.current()) &&
        (now === lastSample || (!force && now >= lastSample && now - lastSample < cacheWindow))) {
      // 订阅者可能在同一帧中新建、停用或暂停。复核投递资格，保留已取得的唯一快照。
      deliver(states, now, sharedFrame)
      return sharedFrame
    }
    const active = ensureSource(session)
    const bins = active?.read(now)
    const energy = active?.energy(now)
    if (active) reads++
    const frame = sourceFrame(
      session,
      ++frameId,
      now,
      active,
      bins,
      energy,
      true,
      false
    )
    // 一次 FFT 只查一次媒体时钟。可选时钟失效或分析缺失都不能中断基础频谱发布。
    if (frame.source === 'live' && active?.mediaTime && !host.hidden?.()) {
      const analysis = states.find(({ state }) => state.enabled !== false && state.playing &&
        !state.paused && state.session === session && state.analysis?.beatTimes.length)?.state.analysis
      if (analysis || stages.size || (clock?.session === session && now - clock.now < 150)) {
        try {
          const time = active.mediaTime()
          if (time !== undefined && Number.isFinite(time) && time >= 0) {
            frame.mediaTime = time
            if (analysis) frame.onset = beatOnset(analysis.beatTimes, time, analysis.coverage)
          }
        } catch { /* 音频设备交接时媒体时钟可能已释放，本帧仍使用原始频段。 */ }
      }
    }
    lastSample = now
    lastSession = session
    sharedFrame = frame
    due = now + interval
    publishes++
    deliver(states, now, frame)
    return frame
  }

  // 播放时钟只唤醒停绘的合成预览，不把实播的频段、位置或帧号交给它。
  function deliverPreviews(now: number, delayed = false) {
    if (previews.size && !host.hidden?.()) {
      for (const preview of previews.values()) {
        if (delayed) {
          if (now < preview.fallback) continue
          // 只补偿单个采样周期内的时钟偏差。长间隔后从当前时刻重排，不补发积压帧。
          const anchor = now - preview.fallback < previewPeriod ? preview.fallback : now
          // 适配补绘的舞台约每两个播放时钟唤醒一次。提前 8 毫秒接收轻微抖动，由宿主补足间距。
          preview.fallback = preview.early ? now + 2 * previewPeriod - 8 : anchor + fallbackPeriod
          preview.due = now + previewPeriod
        } else {
          // 只要窗口还在正常刷新，提前唤醒就从最新窗口帧起算，不能与常规采样重复。
          if (preview.early) preview.fallback = now + previewPeriod
          // 其他舞台的空刷新只延续停绘保护。宿主停帧 100 毫秒后才接受中继，再留 10 毫秒给跨文档的帧相位。
          // 每次都从空刷新重排三个采样周期，可能刚好错过下一个播放时钟，额外等近 40 毫秒。
          if (now < preview.due - 0.25) {
            if (!preview.early) preview.fallback = Math.max(preview.fallback, now + 110)
            continue
          }
          if (!preview.early) preview.fallback = now + fallbackPeriod
          preview.due = (now - preview.due < previewPeriod ? preview.due : now) + previewPeriod
        }
        try { preview.emit(now) } catch { deliveryErrors++ }
      }
    }
  }

  function tick(now: number) {
    raf = 0
    if (listeners && (!due || now >= due - 0.25)) {
      if (!sampleAt(now, true)) due = now + 250
    }
    deliverPreviews(now)
    schedule()
  }

  function subscribe(state: () => SpectrumFrameConsumerState, receive?: (frame: SpectrumFrame) => void) {
    const subscriber: Subscriber = { state, receive, closed: false }
    subscribers.add(subscriber)
    if (receive) listeners++
    wake()
    return {
      sample(now: number) {
        if (subscriber.closed) return
        sampleAt(now)
        return subscriber.latest
      },
      wake,
      close() {
        if (subscriber.closed) return
        subscriber.closed = true
        subscriber.latest = undefined
        subscribers.delete(subscriber)
        if (receive) listeners--
        cancelIdle()
        if (!subscribers.size) {
          due = 0
          lastSample = -Infinity
          lastSession = undefined
          closeSource()
        } else {
          wake()
        }
      }
    }
  }

  // 原有播放时钟只附带一个序号。舞台可能晚于下一次 FFT 才处理时钟，最多留一份对应的本地副本。
  function stampClock(session: number, time: number, now: number) {
    if (session < 0 || !Number.isFinite(time) || time < 0 || host.hidden?.()) return
    const previous = clock?.session === session ? clock.id : 0
    const shared = matchesSpectrum(sharedFrame, session, time, now) &&
      sharedFrame.frameId >= previous && source?.current() ? sharedFrame : undefined
    const id = shared?.frameId ?? ++frameId
    const snapshot = shared && stages.size ? { ...shared, bins: shared.bins.slice() } : undefined
    clock = { session, id, time, now, snapshot }
    return id
  }

  // React 可能合并相邻的时钟更新。先把本次时钟交给当前舞台，仍由播放器负责窗口间广播。
  function publishClock(packet: Clock, now: number) {
    const id = stampClock(packet.session, packet.time, now)
    if (id === undefined) return
    packet.spectrumFrameId = id
    for (const listener of playback.values()) {
      if (listener.session !== packet.session) continue
      try { listener.emit(now, packet) } catch { deliveryErrors++ }
    }
    deliverPreviews(now, true)
  }

  // 实际舞台沿用播放时钟，工作室独立订阅合成帧。两者都不持有音频图。
  function attachStage() {
    const token = {}
    stages.add(token)
    let lastId = -1
    let sent: Clock | undefined
    return {
      read(input: StageSpectrumInput) {
        if (!stages.has(token)) return
        const visible = host.hidden?.() ? { ...input, mode: 'silent' as const } : input
        if (visible.mode !== 'live') sent = undefined
        const matched = visible.mode === 'live' && clock && clock.id === input.spectrumFrameId &&
          clock.id >= lastId && clock.session === input.session && input.timestamp >= clock.now &&
          input.timestamp - clock.now <= 65 && Math.abs(input.mediaTime - clock.time) <= 0.08 ? clock : undefined
        const candidate = matched ? matched.snapshot : sharedFrame
        const shared = candidate && candidate.frameId >= lastId && source?.current() ? candidate : undefined
        const frame = stageSpectrum(visible, shared, () => matched && !matched.snapshot ? matched.id : ++frameId)
        lastId = frame.frameId
        return frame
      },
      followClock(initial: Clock, now: number, emit: ClockListener) {
        const entry = { session: initial.session, emit: (timestamp: number, packet: Clock) => {
          emit(timestamp, packet)
          sent = packet
        } }
        if (stages.has(token)) {
          // 首次显示、恢复以及旧版时钟需要立即补锚点。晚到的组件提交不能重发或倒回已经交付的帧。
          if (sent?.session !== initial.session || !initial.spectrumFrameId ||
              initial.spectrumFrameId > (sent.spectrumFrameId ?? 0)) entry.emit(now, initial)
          if (stages.has(token)) playback.set(token, entry)
        }
        return () => {
          if (playback.get(token) === entry) playback.delete(token)
        }
      },
      followPreview(now: number, emit: (now: number) => void, early = false) {
        const entry = { due: now + previewPeriod, fallback: now + (early ? previewPeriod : fallbackPeriod), early, emit }
        if (stages.has(token)) {
          previews.set(token, entry)
          schedule()
        }
        return () => {
          if (previews.get(token) !== entry) return
          previews.delete(token)
          cancelIdle()
        }
      },
      close() {
        stages.delete(token)
        playback.delete(token)
        sent = undefined
        previews.delete(token)
        cancelIdle()
      }
    }
  }

  return {
    subscribe,
    attachStage,
    stampClock,
    publishClock,
    preview(session: number, now: number) {
      // 设置窗口不持有分析器。只借用已绘制的能量，绝不暴露可变的 FFT 或模型结果。
      const frame = sharedFrame
      if (frame?.source !== 'live' || frame.session !== session || now < frame.timestamp ||
          now - frame.timestamp > 100 || !source?.current() || host.hidden?.()) return
      return { source: 'preview' as const, frameId: frame.frameId, energy: copyEnergy(frame.energy) }
    },
    wake,
    getStats(): SpectrumFrameSchedulerStats {
      return {
        subscribers: subscribers.size,
        sourceSession,
        frameId,
        reads,
        publishes,
        deliveryErrors
      }
    },
    close() {
      if (raf) host.cancelFrame(raf)
      raf = listeners = due = 0
      lastSample = -Infinity
      lastSession = undefined
      for (const subscriber of subscribers) {
        subscriber.closed = true
        subscriber.latest = undefined
      }
      subscribers.clear()
      stages.clear()
      playback.clear()
      previews.clear()
      closeSource()
    }
  }
}

// 每个渲染窗口各自加载一个模块实例，因此该单例就是窗口级调度器。
export const spectrumFrameScheduler = createSpectrumFrameScheduler()
