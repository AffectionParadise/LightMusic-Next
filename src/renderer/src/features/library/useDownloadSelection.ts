import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from 'react'
import { blockedShortcut, editingShortcut } from '../../../../shared/keys'
import type { Job } from '../../../../shared/model'
import type { Shared } from '../../lib/appContract'
import { listDelete, listPrimary } from '../../ui/listKeys'
import { jobAction } from './downloadJob'
import {
  downloadDestination, invertDownloads, selectDownloadGroup, toggleAllDownloads, validDownloadFocus
} from './downloadListInteractionModel'
import { type downloadBatches, selectDownloadRange, type SelectionMode } from './downloadListModel'

type SelectionOptions = {
  jobs: Job[]
  view: ReturnType<typeof downloadBatches>
  send: Shared['send']
  scroll: RefObject<HTMLDivElement | null>
  searchInput: RefObject<HTMLInputElement | null>
  closeMenu: () => void
  cancelDrag: () => boolean
  scrollTo: (index: number) => void
}

export function useDownloadSelection({
  jobs, view, send, scroll, searchInput, closeMenu, cancelDrag, scrollTo
}: SelectionOptions) {
  const { visible } = view
  const [selection, select] = useState(new Set<string>())
  const [explicitMulti, setMulti] = useState(false)
  const anchor = useRef('')
  const pending = useRef<{ index: number; id: string; source: HTMLElement } | null>(null)
  function focusRow() {
    const target = pending.current
    if (!target) return
    const lost = !target.source.isConnected && document.activeElement === document.body
    if (!validDownloadFocus(view, target) || (!lost && document.activeElement !== target.source)) {
      pending.current = null
      return
    }
    const row = scroll.current?.querySelector<HTMLElement>('.dl-slot[data-index="' + target.index + '"] .job')
    if (row) {
      pending.current = null
      row.focus({ preventScroll: true })
      row.scrollIntoView({ block: 'nearest' })
    }
  }
  useLayoutEffect(focusRow)
  const selected = useMemo(() => jobs.filter((j) => selection.has(j.id)), [jobs, selection])
  const removeSelected = useMemo(() => jobAction(selected, 'remove', send), [selected, send])
  const all = jobs.length > 0 && selected.length === jobs.length
  function replace(ids: Set<string>, start = '') {
    pending.current = null
    anchor.current = start
    select(ids)
  }
  const clearPicked = () => replace(new Set())
  const clearSelection = () => {
    if (document.activeElement?.closest('.dl-batch')) {
      scroll.current?.querySelector<HTMLInputElement>('.dl-labels input')?.focus({ preventScroll: true })
    }
    closeMenu()
    clearPicked()
    setMulti(false)
  }
  const chooseAll = () => {
    const next = toggleAllDownloads(jobs, selection)
    if (!next) return
    replace(next)
  }
  const pick = (index: number, shift: boolean, mode: SelectionMode) => {
    const next = selectDownloadRange(view, index, shift ? anchor.current : '', selected, mode)
    if (!next) return
    replace(next.ids, next.anchor)
  }
  function chooseGroup(members: Job[], start: string) {
    const next = selectDownloadGroup(members)
    if (!next) return false
    replace(next, start)
    return true
  }
  function onKeyDown(e: KeyboardEvent<HTMLElement>) {
    const target = e.target as HTMLElement
    if (!e.currentTarget.contains(target) || blockedShortcut(e.nativeEvent)) return
    if (e.key === 'Escape' && cancelDrag()) {
      e.preventDefault()
      e.stopPropagation()
      return
    }
    if (e.key === 'Escape' && (selected.length || multi)) {
      e.preventDefault()
      e.stopPropagation()
      clearSelection()
      return
    }
    if (editingShortcut(e.nativeEvent) && !target.matches('input[data-multi]')) return
    const key = e.key.toLowerCase()
    if (listPrimary(e.nativeEvent) && ['a', 'i', 'f'].includes(key)) {
      e.preventDefault()
      e.stopPropagation()
      if (key === 'f') {
        searchInput.current?.focus()
        searchInput.current?.select()
      } else if (key === 'a') {
        if (!all) chooseAll()
      } else if (!e.repeat) {
        const next = invertDownloads(jobs, selection)
        if (next) replace(next)
      }
      return
    }
    if (listDelete(e.nativeEvent)) {
      if (removeSelected.count && target.matches('.job, input[data-multi], .dl-group button, .dl-batch button')) {
        e.preventDefault()
        e.stopPropagation()
        removeSelected.run()
      }
      return
    }
    if (!target.matches('.job,.job input[data-multi]') || e.ctrlKey || e.altKey || e.metaKey) return
    const step = downloadDestination(
      view, e.key, Number(target.closest<HTMLElement>('.dl-slot')?.dataset.index),
      pending.current?.source === target ? pending.current : undefined
    )
    if (!step) return
    e.preventDefault()
    e.stopPropagation()
    const { from, to } = step
    if (e.shiftKey) {
      if (!anchor.current || !selected.length) anchor.current = visible[from].id
      pick(to, true, 'replace')
    } else anchor.current = visible[to].id
    pending.current = { index: to, id: visible[to].id, source: target }
    scrollTo(to)
    focusRow()
  }

  const multi = explicitMulti || !!selected.length
  function toggleMulti() {
    if (multi) clearSelection()
    else setMulti(true)
  }
  return {
    selection, selected, removeSelected, multi, all, toggleMulti, clearSelection, clearPicked,
    chooseAll, chooseGroup, pick, onKeyDown
  }
}
