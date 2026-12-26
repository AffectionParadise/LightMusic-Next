import { createRequire } from 'node:module'
import { setTimeout as sleep } from 'node:timers/promises'
import { availableParallelism } from 'node:os'
import { verified } from './mixCatalog'
import type { InferenceSession } from 'onnxruntime-web'
import { spectrum, wheel, type MixFeatures, type Tempo } from '../core/mixAnalysis'

type Run = (name: string, input: Float32Array, shape: number[]) => Promise<InferenceSession.ReturnType>
function peaks(data: Float32Array) {
  const result: number[] = []
  for (let i = 0; i < data.length; i++) {
    if (
      data[i] > 0 &&
      data[i] === Math.max(...data.subarray(Math.max(0, i - 3), i + 4)) &&
      i / 50 - (result.at(-1) ?? -1) > 0.21
    )
      result.push(i / 50)
  }
  return result
}
function grid(beats: number[], bars: number[], from: number, to: number): Tempo | undefined {
  const chosen = beats.filter((v) => v >= from && v <= to)
  if (chosen.length < 12) return
  const gaps = chosen
    .slice(1)
    .map((t, i) => t - chosen[i])
    .sort((x, y) => x - y)
  const median = gaps[Math.floor(gaps.length / 2)]
  const valid = gaps.filter((g) => Math.abs(g - median) < 0.041)
  const step = valid.reduce((x, y) => x + y, 0) / valid.length
  const confidence = gaps.filter((g) => Math.abs(g - step) <= 0.025).length / gaps.length
  if (!Number.isFinite(step) || step < 0.25 || step > 1.2) return
  const detected = bars.filter((t) => t >= from && t <= to && chosen.some((v) => Math.abs(t - v) < 0.09))
  // Suppress isolated false downbeats between regular bar lines.
  const phases = [0, 0, 0, 0]
  for (const t of detected) phases[Math.round((t - chosen[0]) / step) % 4]++
  const phase = phases.indexOf(Math.max(...phases))
  const strong = detected.filter((t) => Math.round((t - chosen[0]) / step) % 4 === phase)
  return { bpm: 60 / step, confidence, bars: strong, stable: confidence >= 0.8 }
}

// Some very regular percussive inputs produce a bar logit on almost every
// beat. In those stretches retain only independently audible model candidates.
export function strongBeats(beats: number[], bars: number[], mono: Float32Array) {
  let cursor = 0
  const candidates = beats.map(time => {
    while (bars[cursor] < time - 0.09) cursor++
    return Math.abs(bars[cursor] - time) < 0.09
  })
  const power = beats.map(time => {
    const frame = Math.round(time * 22050)
    let sum = 0
    for (let i = Math.max(0, frame - 1764); i < Math.min(mono.length, frame + 2646); i++) sum += mono[i] ** 2
    return sum
  })
  return beats.filter((t, i) => {
    if (!candidates[i]) return false
    const nearby = candidates.slice(Math.max(0, i - 8), i + 9)
    if (nearby.length < 5 || nearby.filter(Boolean).length <= nearby.length / 2) return true
    const left = t - beats[i - 1] <= 1.5 ? power[i - 1] : 0
    const right = beats[i + 1] - t <= 1.5 ? power[i + 1] : 0
    return power[i] > 1.25 * Math.max(left, right, 1e-6)
  })
}

export async function beats(run: (name: string, input: Float32Array, shape: number[]) =>
  Promise<{ beat: { data: unknown }; downbeat: { data: unknown } }>, dir: string, mono: Float32Array, f: MixFeatures, whole: boolean) {
  const raw = await verified(dir, 3)
  const bank = new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4)
  const frames = Math.floor(mono.length / 441) + 1,
    beat = new Float32Array(frames),
    bar = new Float32Array(frames)
  const fft = spectrum(1024),
    frame = new Float32Array(1024)
  const bands = Array.from({ length: 513 }, (_, k) =>
    Array.from({ length: 128 }, (_, m) => m).filter((m) => bank[k * 128 + m] > 0)
  )
  const coverage: [number, number][] = []
  for (let start = -6; start + 6 < frames; start += 1488) {
    if (!whole && start > 3000 && start + 1500 < frames - 3000) continue
    const from = (start + 6) / 50, to = Math.min(f.duration, (start + 1494) / 50)
    const previous = coverage.at(-1)
    if (previous && previous[1] >= from) previous[1] = to
    else coverage.push([from, to])
    const block = new Float32Array(1500 * 128)
    for (let i = 0; i < 1500; i++) {
      const t = start + i
      if (t < 0 || t >= frames) continue
      for (let j = 0; j < 1024; j++) {
        const q = Math.abs(t * 441 - 512 + j)
        frame[j] = mono[q < mono.length ? q : 2 * mono.length - 2 - q]
      }
      fft.run(frame, 0)
      for (let k = 0; k <= 512; k++) {
        const amplitude = Math.hypot(fft.real[k], fft.imag[k]) / 32
        for (const m of bands[k]) block[i * 128 + m] += bank[k * 128 + m] * amplitude
      }
      for (let m = i * 128; m < i * 128 + 128; m++) block[m] = Math.log1p(1000 * block[m])
    }
    const result = await run('spect', block, [1, 1500, 128])
    const length = Math.min(1488, frames - start - 6)
    beat.set((result.beat.data as Float32Array).subarray(6, 6 + length), start + 6)
    bar.set((result.downbeat.data as Float32Array).subarray(6, 6 + length), start + 6)
  }
  // The last STFT frame can be centered exactly at EOF. It has no audible sample.
  const times = peaks(beat).filter(t => t < f.duration),
    bars = peaks(bar).filter(t => t < f.duration)
  const a = grid(times, bars, f.head, f.head + 48),
    b = grid(times, bars, f.tail - 48, f.tail)
  if (!a && !b) throw Error('No beats')
  f.beatTimes = times
  f.downbeats = strongBeats(times, bars, mono)
  f.beatCoverage = coverage
  if (a) f.intro = a
  if (b) f.outro = b
}

// 7680 = 15 × 512. Transform each residue class, then combine only
// the 3072 positive-frequency bins consumed by the vocal model.
export function vocalSpectrum() {
  const fft = spectrum(512),
    frame = new Float32Array(7680)
  const cos = new Float32Array(7680),
    sin = new Float32Array(7680)
  for (let i = 0; i < 7680; i++) {
    cos[i] = Math.cos((2 * Math.PI * i) / 7680)
    sin[i] = -Math.sin((2 * Math.PI * i) / 7680)
  }
  const re = new Float32Array(3072),
    im = new Float32Array(3072)
  return (pcm: Int16Array, center: number, channel: number, gain: number) => {
    re.fill(0)
    im.fill(0)
    for (let j = 0; j < 7680; j++) {
      const i = Math.abs(center - 3840 + j)
      frame[j] =
        pcm[2 * (i < pcm.length / 2 ? i : pcm.length - 2 - i) + channel] * (0.5 - 0.5 * cos[j]) * gain
    }
    for (let r = 0; r < 15; r++) {
      fft.run(frame, r, 15, false)
      for (let k = 3; k < 3072; k++) {
        const w = (k * r) % 7680,
          q = k % 512
        re[k] += fft.real[q] * cos[w] - fft.imag[q] * sin[w]
        im[k] += fft.real[q] * sin[w] + fft.imag[q] * cos[w]
      }
    }
    return { re, im }
  }
}
async function vocals(run: Run, pcm: Int16Array, f: MixFeatures, side?: 'a' | 'b' | 'whole') {
  const transform = vocalSpectrum()
  const frames = Math.ceil(pcm.length / 2048)
  // Retain a compact MDX time/frequency mask. Bin width = 44100/7680.
  // Do not send model tensors or decoded music through the playback store.
  const edges = [0, 24, 49, 98, 195, 390, 780, 1560, 3072]
  const bandMix = new Float64Array(8),
    bandVoice = new Float64Array(8)
  const rows: string[] = []
  const out = new Float32Array(frames),
    mix = new Float32Array(frames)
  let peak = 1
  for (let j = 0; j < pcm.length; j++) peak = Math.max(peak, Math.abs(pcm[j]))
  const gain = Math.min(1 / 32768, 0.9 / peak)
  const block = new Float32Array(4 * 3072 * 256)
  // MDX is the expensive pass. Spend at most four overlapping windows
  // on the boundary that will actually be heard (about 21 seconds).
  const first = side === 'a' ? Math.max(0, frames - 928) : 0
  const maskStart = Math.floor((first * 1024) / 4410)
  const end = side === 'b' ? Math.min(frames, 928) : frames
  for (let start = first; start < end; start += 224) {
    if (!side && start > 928 && start + 256 < frames - 928) continue
    block.fill(0)
    for (let i = 0; i < 256 && start + i < frames; i++) {
      for (let ch = 0; ch < 2; ch++) {
        const { re, im } = transform(pcm, (start + i) * 1024, ch, gain)
        for (let k = 3; k < 3072; k++) {
          const dst = (ch * 6144 + k) * 256 + i
          block[dst] = re[k]
          block[dst + 3072 * 256] = im[k]
        }
      }
    }
    const output = (await run('input', block, [1, 4, 3072, 256])).output.data as Float32Array
    const last = start + 256 >= frames
    for (let i = start ? 16 : 0; i < (last ? frames - start : 240); i++) {
      let v = 0,
        m = 0
      const row = Math.floor(((start + i) * 1024) / 4410) - maskStart
      for (let band = 0; band < 8; band++) {
        let voice = 0,
          total = 0
        for (let plane = 0; plane < 4; plane++) {
          const base = plane * 3072 * 256 + i
          for (let k = base + edges[band] * 256; k < base + edges[band + 1] * 256; k += 256) {
            voice += output[k] ** 2
            total += block[k] ** 2
          }
        }
        v += voice
        m += total
        bandMix[band] += total
        bandVoice[band] += voice
      }
      if (Math.floor(((start + i + 1) * 1024) / 4410) - maskStart !== row) {
        let packed = ''
        for (let band = 0; band < 8; band++) {
          const power = bandVoice[band] / Math.max(1e-8, bandMix[band])
          packed += Math.round(15 * Math.min(1, Number.isFinite(power) ? power : 0)).toString(16)
        }
        rows[row] = packed
        bandMix.fill(0)
        bandVoice.fill(0)
      }
      out[start + i] = v
      mix[start + i] = m
    }
    if (last) break
  }
  f.vocalMask = { start: maskStart, rows }
  const floor = mix.reduce((x, y) => Math.max(x, y), 0) * 0.01
  for (let i = 0; i < f.vocals.length; i++) {
    const frame = Math.floor((i * 4410) / 1024)
    let v = 0,
      m = 0
    for (let k = Math.max(0, frame - 9); k <= Math.min(frame + 9, frames - 1); k++) {
      v += out[k]
      m += mix[k]
    }
    if (m > 0) f.vocals[i] = m > floor * 19 ? Math.min(1, v / m) : 0
  }
}

export async function enhanceMix(
  f: MixFeatures,
  mono: Float32Array,
  pcm: Int16Array,
  channels: number,
  dir: string,
  enabled: boolean[],
  progress: () => void,
  side?: 'a' | 'b' | 'whole',
  threads = 1,
  runtime?: string,
  device?: number
) {
  let native: typeof import('onnxruntime-web') | undefined
  if (runtime) {
    try {
      native = createRequire(import.meta.url)(runtime)
    } catch {
      /* Missing native dependencies use WASM. */
    }
  }
  const count = Math.max(1, Math.min(8, availableParallelism(), threads))
  for (const i of [1, 0, 2]) {
    if (!enabled[i] || (i === 2 && channels !== 2)) continue
    const data = await verified(dir, i).catch(() => undefined)
    if (!data) continue
    // As in Nightday only Beat This! uses DirectML. Each model retries
    // independently, leaving prior valid results in place.
    const backends = native ? [...(i === 0 && device != null ? ['dml'] : []), 'cpu', 'wasm'] : ['wasm']
    for (const backend of backends) {
      let session: InferenceSession | undefined
      try {
        const gpu = backend === 'dml'
        const ort = backend === 'wasm' ? await import('onnxruntime-web') : native!
        if (backend === 'wasm') ort.env.wasm.numThreads = count
        ort.env.logLevel = 'error'
        session = await ort.InferenceSession.create(data, {
          executionProviders: gpu ? [{ name: 'dml', deviceId: device }] : [backend],
          logSeverityLevel: 3,
          graphOptimizationLevel: i === 0 ? 'disabled' : 'all',
          ...(backend === 'wasm'
            ? {}
            : {
                enableCpuMemArena: false,
                enableMemPattern: false,
                executionMode: 'sequential' as const,
                intraOpNumThreads: i === 2 ? count : Math.min(2, count),
                interOpNumThreads: 1,
                extra: { session: { 'intra_op.allow_spinning': '0', 'inter_op.allow_spinning': '0' } },
                ...(gpu ? { freeDimensionOverrides: { windows: 1, frames: 1500 } } : {})
              })
        })
        let first = true
        const run: Run = async (name, values, dims) => {
          if (gpu && !first) await sleep(120)
          first = false
          return session!.run({ [name]: new ort.Tensor('float32', values, dims) })
        }
        if (i === 0) {
          await beats(async (name, values, dims) => {
            const result = await run(name, values, dims)
            return { beat: result.beat, downbeat: result.downbeat }
          }, dir, mono, f, side === 'whole')
          f.beatProvider = gpu ? 'DirectML #' + device : backend === 'cpu' ? 'CPU' : 'WASM'
        }
        if (i === 1) {
          const n = Math.min(mono.length, 22050 * 240),
            start = Math.floor((mono.length - n) / 2)
          const scores = (await run('audio', mono.subarray(start, start + n), [1, n])).scores
            .data as Float32Array
          if (scores.length !== 24 || !scores.every(Number.isFinite)) continue
          const label = scores.indexOf(Math.max(...scores))
          f.key = wheel((label + (label < 12 ? 9 : 11)) % 12, label >= 12)
        }
        if (i === 2) await vocals(run, pcm, f, side)
        f.models.push(['Beat This!', 'S-KEY', 'MDX-Net'][i])
        progress()
        break
      } catch {
        // A failed device or unsupported operator must not interrupt playback.
      } finally {
        await session?.release().catch(() => {})
      }
    }
  }
}
