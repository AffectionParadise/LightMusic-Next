import { useRecord, useChoice, recall } from '../../ui/browseMemory'
import { viewId } from '../../../../core/browseMemory'
import { changedIds, searchVersion } from '../../../../core/catalogSnapshot'
import { browseViews } from '../../../../core/musicGroups'
import { useEffect, useMemo, useRef, useState } from 'react'
import { loadLayout, layoutKey, type MusicLayout } from './musicLayout'
import { musicGroups, groupOrder, musicCounts, type BrowseView } from '../../../../core/musicGroups'
import type { State } from '../../../../shared/model'
import { smartRows, type MusicRule } from '../../../../core/musicRules'
import {
  musicIndex,
  matchesWords,
  matchesMusic,
  musicTerms,
  type MusicIndex,
  type MusicFilter,
  type MusicRow
} from '../../../../core/localMusic'

export function useMusic(s: State, active: boolean, filter: string, liked: Set<string>) {
  const [layout, apply] = useState(loadLayout)
  function changeLayout(value: MusicLayout) {
    apply(value)
    try {
      localStorage.setItem(layoutKey, JSON.stringify(value))
    } catch {
      /* Keep this session's layout. */
    }
  }
  const [view, switchView] = useChoice<BrowseView>('tab', 'local.view', browseViews, 'songs')
  const [group, pick] = useState<string>()
  const [resume, setResume] = useState(() => recall('detail', 'local.group'))
  const [conditions, setConditions] = useState<MusicFilter>(() => {
    const value = recall('filter', 'local.conditions')
    const clean: MusicFilter = {}
    if (value) try {
      const raw = JSON.parse(value)
      for (const key of ['tags','format','quality','cover','lyrics','state','played','min','max','yearFrom',
        'yearTo','genre','minBpm','maxBpm','media'] as const) {
        if (typeof raw?.[key] === 'string' && raw[key].length < 100) clean[key] = raw[key]
      }
    } catch { return {} }
    return clean
  })
  useRecord('filter', 'local.conditions', JSON.stringify(conditions), active)
  const [rule, activate] = useState<MusicRule>()
  const [today, tick] = useState(0)
  useEffect(() => {
    if (!active || !rule?.days) return
    const timer = setInterval(() => tick((n) => n + 1), 60000)
    return () => clearInterval(timer)
  }, [active, rule?.days])
  const [panel, show] = useState('')
  const ids = active ? s.lists.find((l) => l.id === 'local')?.ids : undefined
  const previous = useRef<{
    tracks: State['tracks']; ids?: string[]
    source: { rows: MusicRow[]; index: MusicIndex; bytes: number; albums: number; artists: number }
  } | undefined>(undefined)
  const source = useMemo(() => {
    const prior = previous.current
    if (prior && ids && prior.ids === ids && prior.source.rows.length === ids.length &&
        searchVersion(prior.tracks) === searchVersion(s.tracks)) {
      const updates = changedIds(prior.tracks, s.tracks)
      if (updates && updates.length <= 8) {
        const old = prior.source
        let rows = old.rows, bytes = old.bytes, counts = false
        for (const id of updates) {
          const t = s.tracks[id]
          for (let i = ids.indexOf(id); i >= 0; i = ids.indexOf(id, i + 1)) {
            if (rows === old.rows) rows = old.rows.slice()
            const before = rows[i].t
            bytes += (t.bytes || 0) - (before.bytes || 0)
            counts ||= before.year !== t.year || before.folderId !== t.folderId ||
              before.artists !== t.artists || before.album !== t.album ||
              before.albumArtist !== t.albumArtist || before.artist !== t.artist
            rows[i] = { t, i }
          }
        }
        if (rows === old.rows) return old
        return { ...old, rows, bytes, ...(counts ? musicCounts(rows) : {}) }
      }
    }
    const start = s.performanceSequence ? performance.now() : 0
    const rows: MusicRow[] = []

    let bytes = 0
    ids?.forEach((id, i) => {
      const t = s.tracks[id]
      if (!t) return
      rows.push({ t, i })
      bytes += t.bytes || 0
    })
    const index = prior && prior.ids === ids && searchVersion(prior.tracks) === searchVersion(s.tracks)
      ? prior.source.index : musicIndex(rows, prior?.source.index)
    const result = { rows, index, bytes, ...musicCounts(rows) }
    if (s.performanceSequence && ids) {
      performance.clearMeasures('lm.localIndex')
      performance.measure('lm.localIndex', { start, detail: s.performanceSequence })
    }
    return result
  }, [ids, s.tracks])
  const { index } = source
  useEffect(() => {
    previous.current = { source, tracks: s.tracks, ids }
  }, [source, s.tracks, ids])
  const [aliases, setAliases] = useState<{ index: MusicIndex; query: string; hits: Set<number> }>()
  const worker = useRef<Worker | undefined>(undefined)
  const prior = useRef<MusicIndex | undefined>(undefined)
  const seq = useRef(0)
  const query = active ? filter.trim() : ''
  useEffect(() => {
    if (!active || !index.raw.length) {
      worker.current?.terminate()
      worker.current = undefined
      prior.current = undefined
      setAliases(undefined)
      return
    }
    if (!query) {
      worker.current?.postMessage({ seq: ++seq.current, query: '' })
      setAliases(undefined)
      return
    }
    const id = ++seq.current
    const timer = setTimeout(() => {
      const w = (worker.current ??= new Worker(new URL('./musicSearch.worker.ts', import.meta.url), {
        type: 'module'
      }))
      w.onmessage = ({ data }) => {
        if (seq.current === data.seq) setAliases({ index, query, hits: new Set(data.hits) })
      }
      w.onerror = () => {
        if (seq.current === id) setAliases({ index, query, hits: new Set() })
        worker.current?.terminate()
        prior.current = undefined
        worker.current = undefined
      }
      w.postMessage({ seq: id, query, rows: prior.current === index ? undefined : index.raw })
      prior.current = index
    }, 100)
    return () => {
      clearTimeout(timer)
      seq.current++
    }
  }, [index, query, active])
  useEffect(() => () => worker.current?.terminate(), [])
  const played = useMemo(() => new Set(s.history), [s.history])
  const filtered = useMemo(() => {
    const terms = musicTerms(query)
    const extra = aliases?.index === index && aliases.query === query ? aliases.hits : undefined
    if (active && rule)
      return smartRows(source.rows, index.text, { ...rule, query, conditions }, played, liked, extra)
    if (!terms.length && !Object.values(conditions).some(Boolean)) return source.rows
    return source.rows.filter(
      ({ t }, i) =>
        (!terms.length || matchesWords(index.text[i], terms) || extra?.has(i)) &&
        matchesMusic(t, conditions, played, liked)
    )
  }, [source, query, aliases, conditions, played, liked, active, rule, today, index])
  const groups = useMemo(
    () => musicGroups(filtered, view, s.prefs.language === 'en'),
    [filtered, view, s.prefs.language]
  )
  const current = groups.find((g) => group !== undefined ? g.key === group : !!resume && viewId(g.key) === resume)
  useEffect(() => {
    if (!active || !resume || !source.rows.length) return
    setResume(undefined)
    pick(current?.key)
  }, [resume, active, source.rows.length, current])
  useRecord('detail', 'local.group', current ? viewId(current.key) : '', active && !!source.rows.length)
  const browsing = active && view !== 'songs' && view !== 'recent' && !current
  const visible = useMemo(
    () => (browsing ? filtered : groupOrder(current?.rows ?? filtered, view)),
    [browsing, current, view, filtered]
  )
  const narrowed = !!rule || Object.values(conditions).some(Boolean) || view !== 'songs'
  useEffect(() => {
    if (!active) {
      show('')
    }
  }, [active])
  const searching = !!query && index.raw.length > 0 && (aliases?.index !== index || aliases.query !== query)
  const gridKey = useMemo(() => 'local.grid.' + view + '.' + viewId(JSON.stringify([query, rule, conditions])),
    [view, query, rule, conditions])
  const restoreGroup = useRef<string | undefined>(undefined)
  const groupOffset = useRef(0)
  return {
    restoreGroup,
    ruleRows: (entry: MusicRule) => smartRows(source.rows, index.text, entry, played, liked),
    gridKey,
    groupOffset,
    searching,
    rule,
    activate,
    layout,
    changeLayout,
    source,
    conditions,
    setConditions,
    panel,
    show,
    originalRows: () => {
      const rows = rule ? smartRows(source.rows,index.text,rule,played,liked) : source.rows
      if (!current) return groupOrder(rows,view)
      const original = musicGroups(rows,view,s.prefs.language==='en').find(g=>g.key===current.key)
      return original ? groupOrder(original.rows,view) : visible
    },
    filtered: visible,
    narrowed,
    view,
    switchView,
    browsing,
    groups,
    current,
    pick
  }
}
export type MusicState = ReturnType<typeof useMusic>
