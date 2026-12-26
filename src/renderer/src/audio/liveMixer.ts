import { active, type Bridge, type State } from '../../../shared/model'
import { mixes, rate, blockPosition, firstMixWindow, nativeStart, stemJoin, stemEligibility, type MixBlock } from '../../../core/stemMixer'
import { windowSamples } from '../../../core/foliaAnalysis'

export type StemStatus = 'local' | 'route' | 'model' | 'off' | 'loading' | 'ready' | 'waiting' | 'dry' | 'failed'
type Backend = 'webgpu' | 'mnn'
let snapshot = { status: 'local' as StemStatus, gains: mixes.original, backend: undefined as Backend | undefined }
const listeners = new Set<() => void>()
let request: ((values: number[]) => void) | undefined
export const stemControls = {
  read: () => snapshot,
  subscribe: (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn) } },
  set: (values: number[]) => {
    if (values.length === 4 && values.every(v => Number.isFinite(v) && v >= 0 && v <= 1)) request?.(values)
  }
}

// Each block has its own envelope. Its tail always fades to the original unless
// the next block has actually arrived and has been scheduled on the audio clock.
export function liveMixer(ctx: AudioContext, input: AudioNode, api: Bridge, media: () => HTMLMediaElement) {
  const output = ctx.createGain(), dry = ctx.createGain()
  input.connect(dry).connect(output)
  const gains = mixes.original.map(() => { const node = ctx.createGain(); node.connect(output); return node })
  let session = -1, route = '', playing = false, issue: ReturnType<typeof stemEligibility>
  let timer: number | undefined
  type Run = { backend?: Backend; worker?: Worker; generation: number; inference?: number; sent: number; index: number }
  let run: Run | undefined, generation = 0, preferNative = false
  let count = 0, next = 0, shift = 0, pending = false, anchor = NaN, until = 0, started = 0
  let deadline = 0, stalled = 0
  const sources = new Set<AudioBufferSourceNode>()
  // Keep only references to Web Audio buffers already queued for this route.
  // A short pause can then resume while a fresh native process is loading.
  type Buffered = { offset: number; index: number; buffers: AudioBuffer[] }
  let scheduled: Buffered[] = []
  let paused: { blocks: Buffered[]; shift: number; count: number } | undefined
  let expiry: number | undefined
  function discardPause() {
    clearTimeout(expiry)
    expiry = undefined
    paused = undefined
  }
  const publish = (status: StemStatus, values = snapshot.gains) => {
    const backend = run?.backend
    if (status === snapshot.status && values === snapshot.gains && snapshot.backend === backend) return
    snapshot = { status, gains: values, backend }
    listeners.forEach(fn => fn())
  }
  function reset() {
    generation++
    const now = ctx.currentTime
    dry.gain.cancelAndHoldAtTime(now)
    dry.gain.linearRampToValueAtTime(1, now + 0.025)
    for (const source of sources) {
      const env = envelopes.get(source)!
      env.gain.cancelAndHoldAtTime(now)
      env.gain.linearRampToValueAtTime(0, now + 0.025)
      source.stop(now + 0.026)
    }
    sources.clear()
    scheduled = []
    discardPause()
    until = 0
    anchor = NaN
    stalled = 0
  }
  const envelopes = new WeakMap<AudioBufferSourceNode, GainNode>()
  function stop(keepSource = false) {
    reset()
    clearInterval(timer)
    timer = undefined
    if (run) {
      run.worker?.terminate()
      if (!keepSource) void api.stemWindow(session, -2).catch(() => {})
    }
    run = undefined
    weights = undefined
    count = shift = 0
    pending = false
  }
  function fail() {
    stop()
    publish('failed', mixes.original)
  }
  function schedule(block: MixBlock | Buffered, index: number) {
    const el = media(), now = ctx.currentTime
    if (el.seeking || el.paused || el.readyState < 2) return
    const size = 'buffers' in block ? block.buffers[0].length : block.channels[0][0].length
    const adjacent = until ? stemJoin(now, until, anchor + block.offset) : undefined
    const base = adjacent ? anchor : now - el.currentTime
    const end = base + block.offset + size / rate
    const from = adjacent?.from ?? Math.max(now + 0.025, base + block.offset)
    const fadeEnd = adjacent?.fadeEnd ?? from + 0.05
    if (end - from < 0.12 || (!adjacent && until > from)) return
    anchor = base
    const buffers = 'buffers' in block ? block.buffers : block.channels.map(pair => {
      const buf = ctx.createBuffer(2, size, rate)
      for (let c = 0; c < 2; c++) buf.getChannelData(c).set(pair[c])
      return buf
    })
    for (let k = 0; k < 4; k++) {
      const buf = buffers[k]
      const src = ctx.createBufferSource(), env = ctx.createGain()
      src.buffer = buf
      src.connect(env).connect(gains[k])
      env.gain.setValueAtTime(0, from)
      env.gain.linearRampToValueAtTime(1, fadeEnd)
      env.gain.setValueAtTime(1, end - 0.05)
      env.gain.linearRampToValueAtTime(0, end)
      src.onended = () => { sources.delete(src); src.disconnect(); env.disconnect() }
      envelopes.set(src, env)
      sources.add(src)
      src.start(from, Math.max(0, from - base - block.offset))
    }
    if (run?.backend === 'mnn') {
      scheduled = adjacent ? scheduled.filter(b => b.offset + b.buffers[0].duration > el.currentTime) : []
      scheduled.push({ offset: block.offset, index, buffers })
    }
    if (adjacent) dry.gain.cancelAndHoldAtTime(from)
    else dry.gain.setValueAtTime(1, from)
    dry.gain.linearRampToValueAtTime(0, fadeEnd)
    dry.gain.setValueAtTime(0, end - 0.05)
    dry.gain.linearRampToValueAtTime(1, end)
    until = end
    if (!adjacent) started = from
    else stalled = 0
    return true
  }
  function fallback(w: Run) {
    if (run !== w) return
    if (w.backend !== 'webgpu') { fail(); return }
    // The main process can reuse verified PCM for a backend change on the same track.
    stop(count > 0)
    start(true)
  }
  function accept(w: Run, block?: MixBlock | null) {
    if (run !== w) return
    pending = false
    if (!block) { fallback(w); return }
    // Returning to unity or pausing should not retry a failed GPU on the same route.
    if (w.backend === 'mnn') preferNative = true
    try {
      const elapsed = (performance.now() - w.sent) / 1000
      // Leave enough material for the following inference after a seek or an underrun.
      if (w.generation === generation && block.offset === blockPosition(w.index, shift)) {
        if (w.backend === 'mnn') w.inference = elapsed
        if (!schedule(block, w.index) && !until && !media().seeking && !media().paused && ++stalled >= 3) {
          fallback(w)
          return
        }
      }
      pump()
    } catch { fallback(w) }
  }
  function pump() {
    const w = run
    if (!w) return
    const el = media(), now = ctx.currentTime
    if (pending && performance.now() > deadline) { fallback(w); return }
    if (el.paused || el.seeking || el.readyState < 2 || el.playbackRate !== 1 ||
        ctx.state !== 'running' || Math.abs(now - anchor - el.currentTime) > 0.075) {
      if (until) reset()
      publish('waiting')
      return
    }
    if (paused && w.backend === 'mnn') {
      const saved = paused
      discardPause()
      const blocks = saved.blocks.filter(b => b.offset + b.buffers[0].duration > el.currentTime + 0.15)
      if (blocks.length && blocks[0].offset <= el.currentTime + 0.05 && (!count || saved.count === count)) {
        shift = saved.shift
        count = saved.count
        for (const block of blocks) {
          if (!schedule(block, block.index)) break
          next = block.index + 1
        }
      }
    }
    if (!until && !pending) {
      if (w.backend === 'mnn') {
        const start = nativeStart(el.currentTime, count, w.inference!)
        next = start.index
        shift = start.shift
      } else next = firstMixWindow(el.currentTime, count)
    } else if (until && until <= now && (pending || next * windowSamples + shift < count)) {
      if (++stalled >= 3) { fallback(w); return }
      publish('dry')
      until = 0
      return
    } else if (until > now && now >= started) publish('ready')
    // CPU inference has more jitter. Keep an extra block in reserve once audio is
    // running, without waiting for the reserve before starting playback.
    const horizon = w.backend === 'mnn' ? 8.4 : 4
    if (pending || !count || next * windowSamples + shift >= count || (until && blockPosition(next, shift) > el.currentTime + horizon)) return
    const index = next++
    pending = true
    deadline = performance.now() + 20000
    w.index = index
    w.generation = generation
    w.sent = performance.now()
    void api.stemWindow(session, index, w.backend === 'mnn', shift).then(part => {
      if (w !== run) return
      if (!part) return fallback(w)
      if ('channels' in part) { accept(w, part); return }
      if (!('pcm' in part) || !w.worker) return fallback(w)
      w.worker.postMessage({ ...part, count, index, weights }, weights ? [part.pcm.buffer, weights.buffer] : [part.pcm.buffer])
      weights = undefined
    }).catch(() => fallback(w))
  }
  let weights: Uint8Array | undefined
  function start(cpu = preferNative) {
    if (run) return
    const w: Run = { generation, index: -1, sent: 0 }
    run = w
    publish('loading')
    pending = true
    deadline = performance.now() + 35000
    const prepare = async () => {
      const adapter = !cpu && await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' }).catch(() => null)
      if (w !== run) return
      if (adapter && !adapter.info.isFallbackAdapter) {
        w.backend = 'webgpu'
        const worker = w.worker = new Worker(new URL('./htdemucs/foliaWorker.ts', import.meta.url), { type: 'module' })
        worker.onerror = () => fallback(w)
        worker.onmessage = ({ data }: MessageEvent<MixBlock | null>) => accept(w, data)
      } else {
        w.backend = 'mnn'
      }
      publish('loading')
      const preparing = performance.now()
      const info = await api.stemWindow(session, -1, w.backend === 'mnn')
      if (w !== run) return
      if (!info || !('count' in info) || (w.worker && !info.weights)) return fallback(w)
      // First-time CPU pressure is visible in the time to prepare the graph
      // and decode PCM. Subsequent starts use measured window durations.
      if (w.backend === 'mnn') w.inference = performance.now() - preparing > 3000 ? 2.65 : 1.95
      if (count && count !== info.count) reset()
      count = info.count
      weights = info.weights
      pending = false
      pump()
    }
    void prepare().catch(() => fallback(w))
    timer = window.setInterval(pump, 50)
  }
  function set(values: number[]) {
    if (issue || values.every(v => v === 1)) {
      stop()
      publish(issue ?? 'off', mixes.original)
      return
    }
    gains.forEach((node, i) => node.gain.setTargetAtTime(values[i], ctx.currentTime, 0.012))
    publish(playing ? snapshot.status : 'waiting', values)
    if (playing) start()
  }
  request = set
  return {
    output,
    reset() {
      reset()
      if (run) publish('waiting')
    },
    update(s: State) {
      issue = stemEligibility(s, active(s))
      const key = JSON.stringify([s.prefs.output, s.prefs.device, s.session, s.current, issue])
      playing = s.playing && !s.error && !s.stopping
      if (route !== key) {
        stop()
        preferNative = false
        route = key
        session = s.session
        publish(issue ?? 'off', mixes.original)
      } else if (snapshot.gains !== mixes.original) {
        if (playing) start()
        else {
          if (s.stopping || s.error) stop()
          else if (run) {
            const save = run.backend === 'mnn' && scheduled.length ? { blocks: scheduled, shift, count } : undefined
            stop()
            if (save) {
              paused = save
              expiry = window.setTimeout(discardPause, 12000)
            }
          }
          publish('waiting')
        }
      }
    },
    close() { request = undefined; stop() }
  }
}
