import { validQuery } from '../../../../core/listeningRange'
import { choice, recall, useRecord } from '../../ui/browseMemory'
import { useState, useLayoutEffect } from 'react'
import { type HistoryFilter } from '../../../../core/historyView'
import type { ReportBookmark } from '../annual/AnnualReport'
import { HistorySelection } from '../../../../core/historySelection'

export type HistoryMemory = {
  filter: HistoryFilter
  top: number
  returnTo?: ReportBookmark
  revision?: number
  from?: HistoryMemory
  picked?: HistorySelection
  detail?: string
  gather?: boolean
  expanded?: boolean
  folded?: Set<string>
  focus?: string
  drawerTop?: number
}

export function useHistoryMemory(memory: HistoryMemory) {
  const [f, filter] = useState(() => {
    const saved = memory.filter
    if (memory.returnTo || saved.reportOnly || memory.picked || memory.focus || memory.top) return saved
    const view = choice<HistoryFilter['view']>('tab', 'history.view', ['recent','timeline','resume'], saved.view)
    const sort = choice<HistoryFilter['sort']>('sort', 'history.sort', ['latest','count','time','progress'], saved.sort)
    let range = saved.range
    try {
      const parsed = JSON.parse(recall('filter', 'history.range') ?? 'null')
      if (validQuery(parsed) && typeof parsed !== 'number') range = parsed
    } catch { /* 沿用默认范围。 */ }
    return { ...saved, view, sort, range, search: recall('text', 'history.query') ?? saved.search,
      sessions: view === 'timeline' && recall('filter', 'history.sessions') === '1' }
  }),
    [reset, bump] = useState(0)
  const [picked, pick] = useState(() => memory.picked ?? HistorySelection.of()),
    [detail, setDetail] = useState(memory.detail)
  const [expanded, expand] = useState(!!memory.expanded),
    [gather, group] = useState(memory.gather ?? recall('filter', 'history.gather') !== '0')
  const ordinary = !memory.returnTo && !f.reportOnly
  useRecord('tab', 'history.view', f.view, ordinary)
  useRecord('filter', 'history.range', JSON.stringify(f.range), ordinary)
  useRecord('filter', 'history.sessions', f.sessions ? '1' : '', ordinary)
  useRecord('filter', 'history.gather', gather ? '1' : '0', ordinary)
  useRecord('sort', 'history.sort', f.sort, ordinary)
  useRecord('text', 'history.query', f.search, ordinary)
  useLayoutEffect(() => { memory.filter = f }, [memory, f])
  return { f, filter, reset, bump, picked, pick, detail, setDetail, expanded, expand, gather, group }
}
