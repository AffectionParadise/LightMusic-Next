import type { Paths } from '../core/handwriting'

let host: MessagePort | undefined
const paths = new Map<string, Paths>()
const pending = new Set<string>()
const listeners = new Set<() => void>()
export function watchInk(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
export function receiveInk(port: MessagePort, message: { strokeMode?: boolean; strokes?: { key: string; paths: Paths }[] }) {
  if (typeof message.strokeMode === 'boolean') {
    host = message.strokeMode ? port : undefined
    paths.clear()
    pending.clear()
  } else if (host === port && message.strokes) {
    let changed = false
    for (const item of message.strokes) {
      if (!pending.delete(item.key)) continue
      paths.set(item.key, item.paths)
      changed = true
    }
    if (!changed) return
  } else return
  listeners.forEach(fn => fn())
}
export function ink(ch: string, family: string, weight: number) {
  if (!host || !/^[\u3041-\u30fc\u4e00-\u9fff々]$/.test(ch)) return
  const spec = [ch, family, weight], key = JSON.stringify(spec)
  const hit = paths.get(key)
  if (hit) return hit.length ? hit : undefined
  if (!pending.has(key) && pending.size < 128 && paths.size + pending.size < 512) {
    pending.add(key)
    host.postMessage({ strokeChar: spec })
  }
}
