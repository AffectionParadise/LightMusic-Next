import { readSpectrumBands, spectrumPower, type SpectrumEnergy } from '../../../core/spectrumEnergy'
import { beatOnset } from '../../../core/spectrumBeat'
import type { FoliaFeatures } from '../../../shared/foliaAnalysis'
import {
  emptySpectrumBands,
  emptySpectrumEnergy,
  type SpectrumFrame,
  type SpectrumFrameSource
} from '../../../shared/spectrumFrame'
import { shareSpectrum } from './spectrumBus'
import { stageSpectrum, type StageSpectrumInput } from './stageSpectrum'

export type SpectrumFrameConsumerState = {
  session: number
  playing: boolean
  paused?: boolean
  enabled?: boolean
  fps?: number
  analysis?: FoliaFeatures
}

type SpectrumSource = Exclude<ReturnType<typeof shareSpectrum>, undefined>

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
  let sharedFrame: SpectrumFrame | undefined
  const stages = new Set<object>()

  function closeSource() {
    sharedFrame = undefined
    source?.close()
    source = undefined
    sourceSession = undefined
  }

  function schedule() {
    if (!listeners || raf) return
    raf = host.requestFrame(tick)
  }

  function wake() {
    due = 0
    lastSample = -Infinity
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
    const active = states.filter(({ state }) => state.enabled !== false && state.playing && state.session >= 0)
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

  function publish(
    base: SpectrumFrame,
    states: Array<{ subscriber: Subscriber; state: SpectrumFrameConsumerState }>,
    activeSession: number,
    now: number
  ) {
    publishes++
    for (const { subscriber, state } of states) {
      if (subscriber.closed || state.enabled === false) continue
      let frame: SpectrumFrame
      if (!state.playing) {
        frame = silentFrame(state.session, now, base.frameId, state.paused ?? true)
      } else if (state.session === activeSession && !state.paused) {
        frame = base
      } else {
        frame = silentFrame(state.session, now, base.frameId, state.paused ?? false)
      }
      subscriber.latest = frame
      subscriber.receive?.(frame)
    }
  }

  function publishSilent(states: Array<{ subscriber: Subscriber; state: SpectrumFrameConsumerState }>, now: number) {
    for (const { subscriber, state } of states) {
      if (subscriber.closed || state.enabled === false) continue
      const frame = silentFrame(state.session, now, frameId, state.paused ?? true)
      subscriber.latest = frame
      subscriber.receive?.(frame)
    }
  }

  function sampleAt(now: number, force = false) {
    const states = activeStates()
    if (!states.length) return
    const live = states.find(({ state }) => state.enabled !== false && state.playing && !state.paused && state.session >= 0)
    const interval = intervalOf(states)
    if (!live) {
      if (!force && lastSession === undefined && lastSample !== -Infinity && now - lastSample < interval * 0.9) return
      closeSource()
      lastSession = undefined
      publishSilent(states, now)
      lastSample = now
      return
    }
    const session = live.state.session
    // 背景已按绘制预算选好时隙。没有主动推送时只合并同帧读取，避免拿到上一时隙的拍点。
    const cacheWindow = listeners && interval ? interval * 0.9 : 2
    if (lastSession === session && (now === lastSample || (!force && now - lastSample < cacheWindow))) {
      return live.subscriber.latest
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
      if (analysis || stages.size) {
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
    publish(frame, states, session, now)
    return frame
  }

  function tick(now: number) {
    raf = 0
    if (!subscribers.size) return
    if (!due || now >= due - 0.25) {
      if (!sampleAt(now, true)) due = now + 250
    }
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
        if (receive && --listeners === 0 && raf) {
          host.cancelFrame(raf)
          raf = 0
        }
        if (!subscribers.size) {
          if (raf) host.cancelFrame(raf)
          raf = 0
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

  // 舞台只在原有媒体时钟消息到达时取快照。它不启动采样、创建分析器或持有音频图。
  function attachStage() {
    const token = {}
    stages.add(token)
    let lastId = -1
    return {
      read(input: StageSpectrumInput) {
        if (!stages.has(token)) return
        const shared = sharedFrame && sharedFrame.frameId >= lastId && source?.current() ? sharedFrame : undefined
        const frame = stageSpectrum(host.hidden?.() ? { ...input, mode: 'silent' } : input, shared, () => ++frameId)
        lastId = frame.frameId
        return frame
      },
      close() { stages.delete(token) }
    }
  }

  return {
    subscribe,
    attachStage,
    wake,
    getStats(): SpectrumFrameSchedulerStats {
      return {
        subscribers: subscribers.size,
        sourceSession,
        frameId,
        reads,
        publishes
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
      closeSource()
    }
  }
}

// 每个渲染窗口各自加载一个模块实例，因此该单例就是窗口级调度器。
export const spectrumFrameScheduler = createSpectrumFrameScheduler()
