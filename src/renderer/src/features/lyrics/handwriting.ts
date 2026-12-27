import { renderCanon, glyphFeatures, isModelChar } from '../../../../../third-party/folia/inference/src/services/fontStrokes/fontStrokesRaster'
import type { GlyphInput, StrokeResult } from '../../../../core/handwriting'

type Status = 'off' | 'loading' | 'ready' | 'invalid' | 'failed'
let state: { status: Status; count: number } = { status: 'off', count: 0 }
let worker: Worker | undefined, deadline = 0, timer = 0, busy = false
const listeners = new Set<() => void>()
const queue = new Map<string, [string, string, number]>()
const cache = new Map<string, StrokeResult>()
const ports = new Set<MessagePort>()
const notify = (status: Status) => {
  state = { status, count: cache.size }
  listeners.forEach(fn => fn())
}
function stop(status: Status = 'off') {
  clearTimeout(deadline)
  clearTimeout(timer)
  timer = 0
  worker?.terminate()
  worker = undefined
  busy = false
  queue.clear()
  cache.clear()
  ports.forEach(p => p.postMessage({ strokeMode: false }))
  notify(status)
}
function sendBatch(weights?: Uint8Array[]) {
  if (!worker || busy || !queue.size) return
  // Keep the first visible character on the warmed pipeline. Return it before
  // batching the rest so the stage can redraw without waiting for the slowest glyph.
  // Queue only descriptors. A rasterized 3 × 256 × 256 glyph already costs 768 KiB.
  const glyphs: GlyphInput[] = []
  for (const [key, spec] of queue) {
    const glyph = renderCanon(...spec)
    if (!glyph) {
      queue.delete(key)
      ports.forEach(p => p.postMessage({ strokes: [{ key, paths: [] }] }))
      continue
    }
    glyphs.push({ ...glyph, key, img: glyphFeatures(glyph.img) })
    if (glyphs.length >= (cache.size <= 1 ? 1 : 4)) break
  }
  if (!glyphs.length) {
    if (weights) stop('failed')
    return
  }
  busy = true
  deadline = window.setTimeout(() => stop('failed'), 40000)
  worker.postMessage({ weights, glyphs }, glyphs.map(g => g.img.buffer as ArrayBuffer))
}
function enqueue(ch: string, family: string, weight: number) {
  const key = JSON.stringify([ch, family, weight])
  if (cache.has(key)) return cache.get(key)
  if (queue.has(key) || queue.size >= 128) return
  queue.set(key, [ch, family, weight])
}
export function strokePort(port: MessagePort) {
  ports.add(port)
  function receive({ data }: MessageEvent) {
    const spec = data?.strokeChar
    if (!Array.isArray(spec) || state.status !== 'ready' || spec.length !== 3) return
    const [ch, family, weight] = spec
    if (typeof ch !== 'string' || !isModelChar(ch) || typeof family !== 'string' || family.length > 512 ||
        !Number.isInteger(weight) || weight < 1 || weight > 1000) return
    const hit = enqueue(ch, family, weight)
    if (hit) port.postMessage({ strokes: [hit] })
    else if (!busy && !timer) timer = window.setTimeout(() => { timer = 0; sendBatch() }, 40)
  }
  port.addEventListener('message', receive)
  if (state.status === 'ready') port.postMessage({ strokeMode: true })
  return () => {
    port.removeEventListener('message', receive)
    ports.delete(port)
    port.postMessage({ strokeMode: false })
  }
}
async function load() {
  if (state.status === 'loading') return
  notify('loading')
  try {
    const weights = await window.light.strokeModels()
    if (!weights) return stop('off')
    if (weights.length !== 2) return stop('invalid')
    const w = worker = new Worker(new URL('./handwritingWorker.ts', import.meta.url), { type: 'module' })
    w.onerror = () => { if (w === worker) stop('failed') }
    w.onmessage = ({ data }: MessageEvent<StrokeResult[] | null>) => {
      if (w !== worker) return
      clearTimeout(deadline)
      busy = false
      if (!data || (state.status === 'loading' && !data[0]?.paths.length)) return stop('failed')
      const initial = state.status === 'loading'
      for (const item of data) {
        const { key } = item
        queue.delete(key)
        if (cache.size >= 512) cache.delete(cache.keys().next().value!)
        cache.set(key, item)
      }
      notify('ready')
      ports.forEach(p => p.postMessage(initial ? { strokeMode: true } : { strokes: data }))
      sendBatch()
    }
    enqueue('十', 'sans-serif', 600)
    if (!queue.size) return stop('failed')
    sendBatch(weights)
  } catch { stop('failed') }
}
export const handwriting = {
  read: () => state,
  subscribe: (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn) } },
  load, unload: () => stop()
}
