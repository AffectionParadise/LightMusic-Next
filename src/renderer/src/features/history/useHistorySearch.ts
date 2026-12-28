import { useEffect, useMemo, useRef, useState } from 'react'
import { historyDocuments, historyLookup, type HistoryDictionary } from '../../../../core/historySearch'
import type { HistoryIndex } from '../../../../core/historyView'
import type { State } from '../../../../shared/model'
import { sourceName } from './useHistory'
import { searchVersion } from '../../../../core/catalogSnapshot'

type Catalog = State['tracks']
type Documents = { data: HistoryIndex; tracks: Catalog; keys: string[]; dictionary: HistoryDictionary }
const platform = (id: string) => [id, sourceName(id, false), sourceName(id, true)].join('\n')

type Hits = { query: string; docs: Documents; keys: Set<string>; fallback: boolean }
export function useHistorySearch(snapshot: HistoryIndex, catalog: Catalog, input: string, enabled: boolean) {
  const revision = searchVersion(catalog)
  const tracks = useMemo(() => catalog, [revision])
  // 常规播放时钟不改变序号映射和可搜索字段。
  const data = useMemo(() => snapshot, [snapshot.ordinal, tracks])
  const query = input.trim()
  const active = enabled && !!query
  const [docs, prepare] = useState<Documents>()
  const [result, update] = useState<Hits>()
  const worker = useRef<Worker | undefined>(undefined)
  const seq = useRef(0)
  const sent = useRef<Documents | undefined>(undefined)
  // 加载大批历史时提前解析语言模块，小批量等首次搜索再加载。
  useEffect(() => {
    if (snapshot.timeline.length < 2048 || worker.current) return
    try {
      const instance = new Worker(new URL('../library/musicSearch.worker.ts', import.meta.url), {
        type: 'module'
      })
      instance.onerror = () => {
        if (worker.current === instance) worker.current = undefined
        instance.terminate()
      }
      worker.current = instance
    } catch {
      // 工作线程受阻时按需回退到字面查找。
    }
  }, [snapshot.timeline.length])
  const indexed = docs?.data === data && docs.tracks === tracks
  useEffect(() => {
    if ((!active && (!enabled || data.timeline.length < 2048)) || indexed) return
    let closed = false
    void historyDocuments(data, tracks, platform, () => closed).then((value) => {
      if (!closed && value) prepare({ data, tracks, ...value })
    })
    return () => {
      closed = true
    }
  }, [enabled, active, indexed, data, tracks])
  useEffect(() => {
    if (!active) {
      worker.current?.postMessage({ seq: ++seq.current, query: '' })
      update(undefined)
      if (!indexed) prepare(undefined)
    }
  }, [active, indexed])
  useEffect(() => () => {
    worker.current?.terminate()
    worker.current = undefined
    sent.current = undefined
  }, [])
  useEffect(() => {
    if (!active || !docs || docs.data !== data || docs.tracks !== tracks) return
    const id = ++seq.current
    const finish = (indices: number[], fallback = false) => {
      if (seq.current !== id) return
      const keys = new Set<string>()
      for (const index of indices) keys.add(docs.keys[index])
      update({ docs, query, keys, fallback })
    }
    const fallback = async () => {
      if (seq.current !== id) return
      worker.current?.terminate()
      worker.current = undefined
      sent.current = undefined
      const match = historyLookup(docs.dictionary).match(query)
      const indices: number[] = []
      let at = performance.now()
      for (let i = 0; i < docs.keys.length; i++) {
        if (match(i)) indices.push(i)
        if (i % 512 === 511 && performance.now() - at > 6) {
          await new Promise((resolve) => setTimeout(resolve, 0))
          if (seq.current !== id) return
          at = performance.now()
        }
      }
      finish(indices, true)
    }
    const timer = setTimeout(
      () => {
        try {
          const w = (worker.current ??= new Worker(
            new URL('../library/musicSearch.worker.ts', import.meta.url),
            { type: 'module' }
          ))
          w.onerror = fallback
          w.onmessage = ({ data }) => {
            if (data.seq === id) finish(data.hits)
          }
          w.postMessage({
            seq: id,
            query,
            dictionary: sent.current === docs ? undefined : docs.dictionary
          })
          sent.current = docs
        } catch {
          fallback()
        }
      },
      sent.current === docs ? 45 : 0
    )
    return () => {
      clearTimeout(timer)
      seq.current++
    }
  }, [active, query, docs, data, tracks])
  const ready =
    !!result && result.docs.data === data && result.docs.tracks === tracks && result.query === query
  return {
    pending: active && !ready,
    hits: active && ready ? result.keys : undefined,
    fallback: active && ready && result.fallback
  }
}
