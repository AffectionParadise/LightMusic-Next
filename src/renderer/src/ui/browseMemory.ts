import { useLayoutEffect, useRef, useState } from 'react'
import { startupChoices } from '../../../core/libraryPage'
import type { Prefs, State } from '../../../shared/model'
import { privateMode } from '../../../shared/playHistory'
import { browsePaused, maxEntries, memorySwitches, readMemory, type MemoryKind, type MemoryRow } from '../../../core/browseMemory'

const storageKey = 'lightmusic.browse.v1'
let rows = new Map<string, MemoryRow>()
const session = new Map<string, string>()
let prefs: Prefs | undefined
let paused = false
let covers = false
let pending: ReturnType<typeof setTimeout> | undefined
let dirty = false

function flush() {
  clearTimeout(pending)
  pending = undefined
  if (!dirty) return
  try {
    if (rows.size) localStorage.setItem(storageKey, JSON.stringify([...rows.values()]))
    else localStorage.removeItem(storageKey)
    dirty = false
  } catch { /* 存储不可用时保留本次会话功能。 */ }
}
function schedule() {
  dirty = true
  pending ??= setTimeout(flush, 350)
}
function sessionResult(key: string, prefs: Prefs) {
  return !prefs.rememberFilterText && key.startsWith('wall.') && key.endsWith('.result')
}
export function configureMemory(s: State) {
  if (!prefs) {
    try { rows = readMemory(localStorage.getItem(storageKey)) } catch { /* 新用户资料。 */ }
    window.addEventListener('pagehide', flush)
    window.addEventListener('beforeunload', flush)
    document.addEventListener('visibilitychange', () => { if (document.hidden) flush() })
  }
  const next = s.prefs
  // 即使关闭隐私浏览，选择器也有更严的隐私要求。卸载时拒绝迟到的保存。
  const enabled = next.wallRemember && !privateMode(s) && !s.privateTrack
  if (!enabled && (covers || !prefs)) clearMemory('wall.')
  covers = enabled
  const privacy = browsePaused(s)
  if (privacy !== paused) session.clear()
  paused = privacy
  if (!prefs || prefs.searchLimit !== next.searchLimit || Object.values(memorySwitches).some((name) => prefs?.[name] !== next[name])) {
    for (const [id, row] of rows) {
      if (!next[memorySwitches[row.kind]] || (row.kind === 'search' && !next.searchLimit) || sessionResult(row.key, next)) {
        rows.delete(id)
        session.delete(id)
        dirty = true
      }
    }
    flush()
  }
  if (!prefs && !next.rememberLibraryPage && next.fixedPage) {
    // 固定启动位置仅本次覆盖已保存标签。
    const tabs = startupChoices(next.fixedPage)
    if (tabs?.items.some(([id]) => id === next.fixedSection)) session.set('tab:' + tabs.key, next.fixedSection)
  }
  prefs = next
}

export function recall(kind: MemoryKind, key: string) {
  if ((kind === 'command' || kind === 'settings') && !prefs?.[memorySwitches[kind]]) return
  const id = kind + ':' + key
  return session.get(id) ?? (!paused ? rows.get(id)?.value : undefined)
}
export function remember(kind: MemoryKind, key: string, value: string) {
  if (!covers && key.startsWith('wall.')) return
  if (!prefs || !key || key.length > 220 || value.length > 1024) return
  const id = kind + ':' + key
  session.delete(id)
  session.set(id, value)
  if (session.size > maxEntries) session.delete(session.keys().next().value!)
  if (paused || !prefs[memorySwitches[kind]] || sessionResult(key, prefs)) return
  if (kind === 'search' && (!prefs.searchLimit || /https?:\/\//i.test(value))) value = ''
  if (rows.get(id)?.value === value) return
  const removed = rows.delete(id)
  if (value) rows.set(id, { kind, key, value, at: Date.now() })
  if (rows.size > maxEntries) rows.delete(rows.keys().next().value!)
  if (removed || value) schedule()
}
export function clearMemory(prefix = '') {
  for (const id of session.keys()) if (id.slice(id.indexOf(':') + 1).startsWith(prefix)) session.delete(id)
  for (const [id, row] of rows) if (row.key.startsWith(prefix)) rows.delete(id)
  dirty = true
  flush()
  return !dirty
}
export function choice<T extends string>(kind: MemoryKind, key: string, allowed: readonly T[], fallback: T): T {
  return allowed.find((id) => id === recall(kind, key)) ?? fallback
}

// 仅持久化用户改动。挂载页面、清空记忆或退出隐私模式时不得静默写回所有当前控件。
export function useRecord(kind: MemoryKind, key: string, value: string, active = true) {
  const previous = useRef({ key, value, active })
  useLayoutEffect(() => {
    const old = previous.current
    previous.current = { key, value, active }
    if (active && (key !== old.key || !old.active || value !== old.value)) remember(kind, key, value)
  }, [kind, key, value, active])
}

export function useChoice<T extends string>(kind: MemoryKind, key: string, allowed: readonly T[], fallback: T) {
  const [value, set] = useState(() => choice(kind, key, allowed, fallback))
  useRecord(kind, key, value)
  return [value, set] as const
}
export function useText(key: string, kind: 'text' | 'search' = 'text') {
  const [value, set] = useState(() => recall(kind, key) ?? '')
  useRecord(kind, key, value)
  return [value, set] as const
}
