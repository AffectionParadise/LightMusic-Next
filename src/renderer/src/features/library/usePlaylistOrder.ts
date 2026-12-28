import { recall, remember } from '../../ui/browseMemory'
import { useRef, useLayoutEffect, useState } from 'react'
import type { Shared } from '../../lib/appContract'
import { playlistOrder } from './playlistOrder'

export function usePlaylistOrder(orderKey: string, p: Shared['s']['prefs'], set: Shared['set']) {
  // 同步主进程排序，确保保存的顺序与用户所见一致。
  const priorOrder = useRef<string | undefined>(undefined)
  const [defaultOrder] = useState(() => p.sort + (p.desc ? '/desc' : '/asc'))
  useLayoutEffect(() => {
    const changed = priorOrder.current !== orderKey
    priorOrder.current = orderKey
    if (!orderKey || !p.rememberSort) return
    if (changed) {
      const savedOrder = recall('sort', orderKey) ?? defaultOrder
      if (savedOrder) {
        const { sort, desc } = playlistOrder(savedOrder)
        if (sort !== p.sort || desc !== p.desc) {
          set({ sort, desc })
          return
        }
      }
    }
    remember('sort', orderKey, p.sort + (p.desc ? '/desc' : '/asc'))
  }, [orderKey, p.sort, p.desc, p.rememberSort])
  return defaultOrder
}
