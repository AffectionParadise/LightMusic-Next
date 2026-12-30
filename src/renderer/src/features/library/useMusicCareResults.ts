import { useLayoutEffect, useRef, useState } from 'react'
import { readComparison, readExclusions, type Comparison, type Exclusion } from './musicCareModel'

export type CareTab = 'summary' | 'copies' | 'similar' | 'ignored'

export function useMusicCareResults(tab: CareTab) {
  const [result, setResult] = useState<Comparison | null>()
  const [excluded, setExcluded] = useState<Exclusion[] | null>()
  const [revision, reload] = useState(0)
  const [restoring, markRestoring] = useState(false)
  const visit = useRef<AbortController | undefined>(undefined)
  const retry = () => reload(n => n + 1)
  useLayoutEffect(() => {
    if (tab !== 'copies' && tab !== 'ignored') return
    const request = new AbortController()
    visit.current = request
    markRestoring(false)
    setResult(undefined)
    setExcluded(undefined)
    void window.light.send({ type: 'musicCare', action: tab === 'copies' ? 'compare' : 'ignored' })
      .then(value => {
        if (request.signal.aborted) return
        if (tab === 'ignored') setExcluded(readExclusions(value))
        else setResult(readComparison(value))
      })
      .catch(() => {
        if (request.signal.aborted) return
        if (tab === 'ignored') setExcluded(null)
        else setResult(null)
      })
    return () => {
      request.abort()
      visit.current = undefined
      if (tab === 'copies') void window.light.send({ type: 'musicCare', action: 'cancel' }).catch(() => {})
    }
  }, [tab, revision])

  async function restore(id: string) {
    const request = visit.current
    if (tab !== 'ignored' || !request || restoring) return
    markRestoring(true)
    try {
      await window.light.send({ type: 'musicCare', action: 'unignore', items: [id] })
      // 返回原栏目也属于新访问。旧操作不可刷新新列表，更不能取消另一轮文件比较。
      if (!request.signal.aborted) retry()
    } catch {
      if (!request.signal.aborted) setExcluded(null)
    } finally {
      if (!request.signal.aborted) markRestoring(false)
    }
  }

  return { result, excluded, restoring, restore, retry }
}
