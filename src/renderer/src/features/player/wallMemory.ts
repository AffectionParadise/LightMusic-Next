import { useEffectEvent, useLayoutEffect } from 'react'
import { viewId } from '../../../../core/browseMemory'
import { recall, remember } from '../../ui/browseMemory'
import type { WallEntry, WallPosition } from './wallLayout'

export const wallKey = (id: string) => 'wall.' + (id ? viewId(id) : 'queue')
const radioKey = 'wall.queue.radio'

// 搜索文字在同一队列的布局间共用，位置按实际展示范围分开。结果键沿用浏览记忆的隐私规则。
export function wallPositionKey(collection: string, limited: boolean, filtered = false) {
  return (limited ? radioKey : wallKey(collection)) + (filtered ? '.result' : '')
}

// 主动定位优先于两个范围的旧位置，避免换布局后又从浏览记忆读回旧锚点。
export function forgetWallPositions(collection: string, onlyRadio = false) {
  for (const key of collection ? [wallKey(collection)] : onlyRadio ? [radioKey] : [wallKey(''), radioKey]) {
    for (const name of [key, key + '.result']) {
      if (recall('scroll', name)) remember('scroll', name, '')
    }
  }
}

// 浏览记忆写出前保存末帧。Electron 关闭时 React 不一定卸载，滚动时禁止序列化列表。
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
  // 搜索结果单独保存锚点，存储键和滚动记录可能比筛选偏好保留更久，不可包含查询内容。
  remember('scroll', key + '.result', '')
  if (key === wallKey('')) remember('scroll', radioKey + '.result', '')
}

export function readScroll(key: string) {
  const raw = recall('scroll', key)
  if (raw) {
    try { return JSON.parse(raw) } catch { /* 忽略不完整的存储数据。 */ }
  }
}

// 仅持久化不透明标识，禁止保存曲目、文件夹或来源网址。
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
  const queue = key === wallKey('') || key.startsWith('wall.queue.')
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
    } catch { /* 选区过旧或无效。 */ }
  }
  return []
}

export function saveMarked(key: string, marked: string[]) {
  // 超大选区不能悄悄只恢复一部分。
  const raw = marked.length && marked.length <= 128 && marked.every(identifier) ? JSON.stringify(marked) : ''
  remember('filter', key, raw.length <= 1024 ? raw : '')
}
