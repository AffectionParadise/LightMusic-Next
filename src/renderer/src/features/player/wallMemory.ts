import { useEffectEvent, useLayoutEffect } from 'react'
import { viewId } from '../../../../core/browseMemory'
import { recall, remember } from '../../ui/browseMemory'
import type { WallEntry, WallPosition } from './wallLayout'

export const wallKey = (id: string) => 'wall.' + (id ? viewId(id) : 'queue')

// Save the final frame before browseMemory flushes. React does not unmount
// the tree on every Electron shutdown. Never serialize the list on scroll.
export function useWallSnapshot(save: () => void) {
  const snapshot = useEffectEvent(save)
  useLayoutEffect(() => {
    const capture = () => snapshot()
    const hide = () => { if (document.hidden) capture() }
    window.addEventListener('beforeunload', capture, true)
    window.addEventListener('pagehide', capture, true)
    document.addEventListener('visibilitychange', hide, true)
    return () => {
      window.removeEventListener('beforeunload', capture, true)
      window.removeEventListener('pagehide', capture, true)
      document.removeEventListener('visibilitychange', hide, true)
      capture()
    }
  }, [])
}

export function rememberQuery(key: string, text: string) {
  remember('text', key, text)
  // Results have their own anchor. Never put the query in a storage key
  // or a scroll record, which could outlive the text-filter preference.
  remember('scroll', key + '.result', '')
}

export function readScroll(key: string) {
  const raw = recall('scroll', key)
  if (raw) {
    try { return JSON.parse(raw) } catch { /* Ignore incomplete storage. */ }
  }
}

// Persist only opaque identifiers, never a track, a folder or a source URL.
const identifier = (value: unknown) => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,160}$/.test(value)
function item(value: unknown): value is WallEntry {
  return !!value && typeof value === 'object' && 'id' in value && identifier(value.id) &&
    'key' in value && identifier(value.key)
}

export function savePosition(key: string, pos: WallPosition | undefined, current: string) {
  const entry = (row?: WallEntry) => item(row) ? { id: row.id, key: row.key } : undefined
  if (!pos || !item(pos.top) || !item(pos.cursor)) return remember('scroll', key, '')
  const base = {
    top: entry(pos.top), cursor: entry(pos.cursor), fraction: pos.fraction, bottom: !!pos.bottom,
    playing: viewId(current)
  }
  const queue = key === 'wall.queue' || key === 'wall.queue.result'
  const raw = JSON.stringify(queue ? {
    ...base, next: entry(pos.next), previous: entry(pos.previous), below: entry(pos.below)
  } : base)
  remember('scroll', key, raw.length <= 1024 ? raw : JSON.stringify(base))
}

export function readPosition(key: string, follow?: string): WallPosition | undefined {
  const pos = readScroll(key)
  if (pos && item(pos.top) && item(pos.cursor) && typeof pos.bottom === 'boolean' &&
      [pos.next, pos.previous, pos.below].every(row => row === undefined || item(row)) &&
      Number.isFinite(pos.fraction) && pos.fraction >= 0 && pos.fraction < 1 &&
      (follow === undefined || viewId(follow) === pos.playing)) return pos
}

export function readMarked(key: string) {
  const raw = recall('filter', key)
  if (raw) {
    try {
      const ids: unknown = JSON.parse(raw)
      if (Array.isArray(ids) && ids.every(identifier)) return ids as string[]
    } catch { /* Old or invalid selection. */ }
  }
  return []
}

export function saveMarked(key: string, marked: string[]) {
  // Never silently restore just a subset of an oversized selection.
  const raw = marked.length && marked.length <= 128 && marked.every(identifier) ? JSON.stringify(marked) : ''
  remember('filter', key, raw.length <= 1024 ? raw : '')
}
