import type { StrokeResult } from '../core/handwriting'

let host: MessagePort | undefined
const paths = new Map<string, StrokeResult>()
const pending = new Set<string>()
const listeners = new Set<() => void>()
export function watchInk(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
export function receiveInk(port: MessagePort, message: { strokeMode?: boolean; strokes?: StrokeResult[] }) {
  if (typeof message.strokeMode === 'boolean') {
    host = message.strokeMode ? port : undefined
    paths.clear()
    pending.clear()
  } else if (host === port && message.strokes) {
    let changed = false
    for (const item of message.strokes) {
      if (!pending.delete(item.key)) continue
      paths.set(item.key, item)
      changed = true
    }
    if (!changed) return
  } else return
  listeners.forEach(fn => fn())
}
export function ink(ch: string, family: string, weight: number) {
  const result = strokeResult(ch, family, weight)
  return result?.paths.length ? result.paths : undefined
}
export function strokeResult(ch: string, family: string, weight: number) {
  if (!host || !/^[\u3041-\u30fc\u4e00-\u9fff々]$/.test(ch) || family.length > 512) return
  const spec = [ch, family, weight], key = JSON.stringify(spec)
  const hit = paths.get(key)
  if (hit) return hit
  if (!pending.has(key) && pending.size < 128 && paths.size + pending.size < 512) {
    pending.add(key)
    host.postMessage({ strokeChar: spec })
  }
}
