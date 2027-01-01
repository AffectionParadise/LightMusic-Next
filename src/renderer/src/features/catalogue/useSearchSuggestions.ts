import { useEffectEvent, useLayoutEffect, useState } from 'react'
import { supports } from '../../../../shared/catalogue'
import { api } from '../../audio/audio'
import { useResultSelection } from '../../lib/Interactions'
import { searchTerms } from '../../ui/searchHighlight'

export function useSearchSuggestions(source: string, kind: string, term: string, enabled: boolean, delayMs = 300) {
  const [suggestions, setSuggestions] = useState<{ key: string; items: string[] }>()
  const { selection: active, select: setActive, pointerProps, clearPreview } = useResultSelection(-1)
  const tipKey = JSON.stringify([source, kind, term])
  const tips = enabled && suggestions?.key === tipKey ? suggestions.items : []
  const keywords = tips.length ? searchTerms(term) : []
  // 切换停顿时长不能把旧草稿再发送一次，也不重排已启动的计时器。
  const delay = useEffectEvent(() => delayMs)

  // 渲染时先核对身份，提交时再作废旧回调，覆盖快速改回相同关键词的情况。
  useLayoutEffect(() => {
    setSuggestions(undefined)
    setActive(-1)
    if (!enabled || !supports(source, 'suggest')) return
    let alive = true
    const task = setTimeout(() => {
      void api.discover('suggest', term, 1, source).then((r) => {
        if (!alive) return
        const items = [...new Set(r.notes || [])].filter(Boolean).slice(0, 7)
        setSuggestions({ key: tipKey, items })
      }).catch(() => {})
    }, delay())
    return () => {
      alive = false
      clearTimeout(task)
    }
  }, [source, tipKey, term, enabled])

  return { tipKey, tips, keywords, active, setActive, pointerProps, clearPreview }
}
