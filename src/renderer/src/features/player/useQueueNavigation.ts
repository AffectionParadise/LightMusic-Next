import { useLayoutEffect, useImperativeHandle, useRef, useState, type Ref, type MouseEvent, type KeyboardEvent } from 'react'
import { compositionKey } from '../../../../shared/keys'
import type { QueueCommand } from '../../../../shared/queue'
import type { Shared } from '../../lib/appContract'
import { useMotion, usePaneMotion } from '../../lib/useMotion'
import { choice, recall, useRecord } from '../../ui/browseMemory'
import { listDelete, listPrimary, rowDestination } from '../../ui/listKeys'
import type { ListControls } from '../../ui/listControls'
import type { MenuAnchor } from '../../ui/Popups'
import { useBrowsePosition, listRows } from '../../ui/useBrowsePosition'
import type { MenuState } from './QueueMenu'
import { useQueueResults, type Tab, type QueueReview } from './useQueueResults'
import { useQueueWindow } from './queueWindow'
import { useQueueReorder } from './useQueueReorder'
import { pickQueueRow, queueHasOther, replaceVisibleSelection } from './queueSelection'

export type QueueContext = {
  tab: Tab
  review?: QueueReview
  query: string
  filter: boolean
  selected: string[]
  cursor: string
  anchor: string
  top: string
  offset: number
}
export type Expansion = (view: QueueContext) => void

export type QueueNavigationOptions = Pick<Shared, 's' | 'en' | 'send' | 'open'> & {
  expand?: Expansion
  initial?: QueueContext
  locate?: boolean
  api?: Ref<ListControls>
  onJot?: (ids: string[]) => void
}
const groupHeight = 24

// 抽屉与整页共用位置键、可见选区和命令入口。交接时只传序列化状态，不保留旧视口和焦点。
export function useQueueNavigation(
  { s, en, send, open, expand, initial, locate, api, onJot }: QueueNavigationOptions,
  size: number,
  video: boolean
) {
  const full = !expand
  const { current, prefs, queueView: view } = s
  const list = useRef<HTMLDivElement>(null),
    search = useRef<HTMLInputElement>(null),
    root = useRef<HTMLDivElement>(null)
  const [review, inspect] = useState<QueueContext['review']>(initial?.review)
  const memoryKey = full ? 'queue.full' : 'queue.drawer'
  const [tab, changeTab] = useState<Tab>(() => {
    if (locate) return 'all'
    if (initial) return initial.tab
    const fallback = prefs.queueInitialTab === 'auto' ? (full ? 'all' : 'plan') : prefs.queueInitialTab
    return choice<Tab>('tab', memoryKey, ['all', 'plan', 'played'], fallback)
  })
  useRecord('tab', memoryKey, tab, !review)
  usePaneMotion(list, tab, useMotion(prefs).lists)
  const setTab = (id: Tab, kind?: QueueContext['review']) => {
    inspect(kind)
    changeTab(id)
  }
  const [query, find] = useState(() => initial?.query ?? recall('text', memoryKey) ?? ''),
    [filter, only] = useState(initial?.filter ?? (!!query && recall('filter', memoryKey) === '1'))
  useRecord('text', memoryKey, query)
  useRecord('filter', memoryKey, filter ? '1' : '')
  const [cursor, setCursor] = useState(initial?.cursor ?? (tab === 'plan' && !video ? view?.upcoming[0] ?? current : current)),
    [chosen, select] = useState<string[]>(initial?.selected ?? [])
  const [menu, popup] = useState<MenuState>()
  const [naming, namePanel] = useState(false)
  const anchor = useRef(initial?.anchor ?? ''),
    capture = useRef(false)
  const results = useQueueResults({ s, en, tab, review, query, filter, chosen, cursor })
  const { keys, groupAt, picked, allPicked, selected, selectedIds, index, hit, needle, matches } = results
  const v = useQueueWindow(list, keys.length, size, groupAt, groupHeight)
  const indexBefore = useRef(0)
  const dispatch = (command: QueueCommand) => send({ ...command, version: view?.version })
  const edit = (action: QueueCommand['action'], keys?: string[], extra?: Partial<QueueCommand>) => {
    dispatch({ type: 'queueEdit', action, keys, ...extra })
  }
  const pendingMatch = useRef<number | undefined>(undefined)
  // 迟到的匹配结果包括撤销排序后的结果，不能覆盖更新的键盘或指针导航并滚回旧位置。
  const point = (key: string) => {
    window.clearTimeout(pendingMatch.current)
    setCursor(key)
  }
  const pick = (key: string, shift = false, toggle = false, fromCursor?: string) => {
    const next = pickQueueRow(results, chosen, key, anchor.current, shift, toggle, fromCursor)
    if (!next) return
    point(key)
    select(next.chosen)
    anchor.current = next.anchor
  }
  const reveal = (key: string, center = true) => {
    const i = keys.indexOf(key)
    if (i < 0) return
    point(key)
    if (full) list.current?.scrollIntoView({ block: 'nearest' })
    v.scrollToIndex(i, { align: center ? 'center' : 'auto' })
  }
  const go = (step: number) => {
    window.clearTimeout(pendingMatch.current)
    if (!matches.length) return
    const start = hit < 0 ? (step < 0 ? 0 : -1) : hit
    reveal(matches[(start + matches.length + step) % matches.length])
  }
  const selectVisible = (next: string[]) => select(replaceVisibleSelection(results, chosen, next))
  const selectAll = () => selectVisible(keys)
  const invert = () => selectVisible(allPicked ? [] : keys.filter((k) => !picked.has(k)))
  const clear = () => {
    select([])
    anchor.current = ''
    list.current?.focus({ preventScroll: true })
  }
  const run = (action: QueueCommand['action'], group = selected) => {
    // 栏内按钮、删除键和曲库命令都遵守行菜单的限制。仅选中当前项时保留其选区。
    if (!group.length || !queueHasOther(group, current)) return
    edit(action, group)
    if (action === 'remove') {
      if (group === selected && group.length === chosen.length) select([])
      else {
        const removed = new Set(group)
        select(chosen.filter((k) => !removed.has(k)))
      }
    }
  }
  const reorder = useQueueReorder({
    list, results, tab, review, filter, query, version: view?.version,
    commit(command, moved) {
      dispatch(command)
      point(moved[0])
      if (picked.has(moved[0])) selectVisible(moved)
      else select(moved)
      anchor.current = moved[0]
    }
  })
  const beforeSearch = useRef<{ tab: Tab; top: number; version?: number } | undefined>(undefined)
  const locateCurrent = () => {
    beforeSearch.current = undefined
    find('')
    only(false)
    setTab('all')
    point(current)
    if (tab === 'all' && !review && !needle) reveal(current)
    else capture.current = true
    list.current?.focus({ preventScroll: true })
  }
  const input = (val: string) => {
    if (!needle && val.trim() && !review && list.current)
      beforeSearch.current = { tab, top: list.current.scrollTop, version: view?.version }
    find(val)
    if (!val) only(false)
  }
  const focusSearch = () => {
    search.current?.focus()
    search.current?.select()
    if (full) search.current?.closest('.filter')?.scrollIntoView({ block: 'nearest' })
  }
  useLayoutEffect(() => {
    list.current?.focus({ preventScroll: true })
    const first = initial?.top ? keys.indexOf(initial.top) : -1
    if (first >= 0) {
      const before = [...groupAt.keys()].filter((i) => i < first).length
      v.scrollToOffset(first * size + before * groupHeight + (initial?.offset ?? 0))
    } else if (index >= 0) v.scrollToIndex(index, { align: 'center' })
  }, [])
  useLayoutEffect(() => {
    if (capture.current && tab === 'all' && !needle && current) {
      reveal(current)
      capture.current = false
      return
    }
    if (index >= 0) indexBefore.current = index
    else if (keys.length) point(keys[Math.min(keys.length - 1, indexBefore.current)])
    else if (cursor) point('')
  }, [keys, cursor, tab, current, index, needle])
  useBrowsePosition(list, !review && !needle && !locate && keys.length ? memoryKey + '.' + tab : '',
    listRows(keys.length, (i) => keys[i], size))
  useLayoutEffect(() => {
    // 滚动偏移为零时同样恢复。不同队列和标签各有书签，不能继承旧偏移。
    const saved = beforeSearch.current
    if (!saved) return
    if (review || saved.tab !== tab || saved.version !== view?.version) beforeSearch.current = undefined
    else if (!needle && list.current) {
      list.current.scrollTop = saved.top
      beforeSearch.current = undefined
    }
  }, [needle, tab, review, view?.version])
  // 防抖期间首个匹配键可能不变，但队列顺序或分组高度已变。使用最新提交的视口。
  const revealMatch = useRef(reveal)
  useLayoutEffect(() => {
    revealMatch.current = reveal
  })
  const firstQuery = useRef(true)
  useLayoutEffect(() => {
    if (firstQuery.current) {
      firstQuery.current = false
      if (initial) return
    }
    if (!needle || !matches.length) return
    // 立即同步计数和命中键，只合并滚动。否则快速回车会从上一次搜索的游标继续。
    const first = matches[0]
    setCursor(first)
    pendingMatch.current = window.setTimeout(() => revealMatch.current(first, false), 85)
    return () => window.clearTimeout(pendingMatch.current)
  }, [needle, tab, filter, matches[0]])
  useLayoutEffect(() => {
    if (locate) locateCurrent()
  }, [locate])
  useLayoutEffect(() => {
    if (menu?.key && !keys.includes(menu.key)) popup(undefined)
  }, [keys, menu?.key])
  const controls = useRef<ListControls | null>(null)
  useImperativeHandle(api, () => {
    const commands: ListControls = {
      count: keys.length,
      selected: selected.length,
      filter: input,
      selectAll,
      invert,
      clear,
      play: () => {
        if (selected[0]) send({ type: 'select', id: selected[0] })
      },
      append: () => run('tail'),
      insert: () => run('next'),
      like: () => send({ type: 'like', ids: selectedIds() }),
      remove: () => run('remove'),
      jot: () => onJot?.(selectedIds()),
      saveSort: () => {},
      filtered: !!needle || !!review,
      visible: (action) => {
        if (action === 'play' && keys[0]) send({ type: 'select', id: keys[0] })
        else run(action === 'insert' ? 'next' : 'tail', keys)
      }
    }
    return Object.assign((controls.current ??= commands), commands)
  })
  function handoff() {
    const y = list.current?.scrollTop ?? 0
    const top = v.getVirtualItems().find((row) => row.end > y)
    expand?.({
      tab,
      query,
      filter,
      review,
      selected: chosen,
      cursor,
      anchor: anchor.current,
      top: keys[top?.index ?? 0],
      offset: y - (top?.start ?? 0)
    })
  }
  function show(e: MouseEvent, type: NonNullable<typeof menu>['type']) {
    if (e.currentTarget instanceof HTMLElement)
      popup(menu?.anchor === e.currentTarget ? undefined : { type, anchor: e.currentTarget })
  }
  function rowMenu(k: string, at: MenuAnchor, batch = false) {
    if (!picked.has(k)) pick(k)
    else if (!batch) point(k)
    popup({ type: 'row', key: k, anchor: at, batch })
  }
  function closeNaming() {
    namePanel(false)
    root.current?.querySelector<HTMLButtonElement>('.qb-manage')?.focus({ preventScroll: true })
  }
  function keyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.defaultPrevented || compositionKey(e.nativeEvent) || menu ||
        !e.currentTarget.contains(e.target as Node)) return
    const mod = listPrimary(e.nativeEvent),
      k = e.key.toLowerCase()
    if (k === 'escape') {
      if (naming) closeNaming()
      // 抽屉可恢复旧查询，Esc 只处理用户当前操作的区域，忽略其他控件的残留筛选。
      else if (picked.size && list.current?.contains(e.target as Node)) clear()
      else if (query) input('')
      else if (picked.size) clear()
      else if (review) setTab('all')
      else if (!full) open('')
      else return
    } else if (mod && k === 'f') focusSearch()
    else if (e.target instanceof HTMLInputElement) return
    else if ((mod && (k === 'z' || k === 'y')) ||
        (k === 'z' && e.shiftKey && !e.altKey && e.ctrlKey !== e.metaKey))
      edit(k === 'y' || e.shiftKey ? 'redo' : 'undo')
    else if (e.target !== list.current) return
    else if (mod && k === 'a') selectAll()
    else if (mod && k === 'i' && !e.repeat) invert()
    else if (e.ctrlKey || e.metaKey || (e.altKey && k !== 'arrowup' && k !== 'arrowdown')) return
    else if (k === 'enter' && index >= 0 && !e.repeat) send({ type: 'select', id: cursor })
    else if (k === ' ' && index >= 0) {
      if (!e.repeat) pick(cursor, e.shiftKey, !e.shiftKey)
    } else if (listDelete(e.nativeEvent)) run('remove')
    else if ((k === 'contextmenu' || (k === 'f10' && e.shiftKey)) && index >= 0) {
      const rect =
        list.current?.querySelector('[data-index="' + index + '"]')?.getBoundingClientRect() ??
        list.current!.getBoundingClientRect()
      rowMenu(cursor, { x: rect.left + 40, y: rect.top + 22, origin: list.current! })
    } else if (['arrowdown', 'arrowup', 'home', 'end'].includes(k)) {
      if (e.altKey) {
        const target = reorder.nudge(k === 'arrowup' ? -1 : 1)
        if (target !== undefined) v.scrollToIndex(target, { align: 'auto' })
      } else {
        const i = rowDestination(e.key, index, keys.length)
        if (i !== undefined && keys[i]) {
          if (e.shiftKey) pick(keys[i], true, false, cursor)
          else anchor.current = keys[i]
          reveal(keys[i], false)
        }
      }
    } else return
    e.preventDefault()
    e.stopPropagation()
  }
  return {
    root, list, search, tab, setTab, review, query, input, filter, only, cursor,
    menu, popup, show, rowMenu, naming, namePanel, closeNaming, results, v, groupHeight,
    edit, run, pick, invert, clear, locateCurrent, go, focusSearch, handoff, keyDown, reorder
  }
}
