import { useState } from 'react'
import { commandIds } from '../../../../shared/commandKeys'

const storageKey = 'lightmusic.commands.v1'
const recentLimit = 5
type Usage = { pinned: string[]; recent: string[]; frequency: Record<string, number> }
function loadUsage(): Usage {
  const ids = (value: unknown) =>
    Array.isArray(value) ? [...new Set(value.filter((x): x is string => commandIds.includes(x)))] : []
  try {
    const data = JSON.parse(localStorage.getItem(storageKey) || '{}')
    const frequency: Record<string, number> = {}
    for (const id of commandIds) {
      const value = data.frequency?.[id]
      if (Number.isSafeInteger(value) && value > 0) frequency[id] = value
    }
    return { pinned: ids(data.pinned), recent: ids(data.recent).slice(0, recentLimit), frequency }
  } catch {
    return { pinned: [], recent: [], frequency: {} }
  }
}

export function useCommandUsage() {
  const [usage, update] = useState(loadUsage)
  function save(value: Usage) {
    update(value)
    // 仅持久化命令编号，保护搜索、参数及曲目信息。
    try {
      localStorage.setItem(storageKey, JSON.stringify(value))
    } catch {
      // 只读资料下仍允许在本次会话使用面板。
    }
  }
  function togglePin(id: string) {
    const pinned = usage.pinned.includes(id) ? usage.pinned.filter(x => x !== id) : [id, ...usage.pinned]
    save({ ...usage, pinned })
  }
  function record(id: string) {
    save({
      ...usage,
      frequency: { ...usage.frequency, [id]: Math.min(Number.MAX_SAFE_INTEGER, (usage.frequency[id] || 0) + 1) },
      recent: [id, ...usage.recent.filter(x => x !== id)].slice(0, recentLimit)
    })
  }
  return { usage, togglePin, record }
}
