import { useLayoutEffect, useRef, type RefObject } from 'react'
import type { Shared } from '../../lib/appContract'

type GripEvent = React.PointerEvent<HTMLDivElement>

export function useDownloadGrip(scroll: RefObject<HTMLDivElement | null>, send: Shared['send']) {
  // 手柄排序限于列表内部，避免原生拖动被窗口管理器取消或虚拟化时丢失原行。
  const pointer = useRef<{ id: number; job: string; index: number; over?: HTMLElement } | null>(null)
  function clearGrip() {
    const current = pointer.current
    pointer.current = null
    if (!current) return
    if (current.over) delete current.over.dataset.over
    const list = scroll.current
    if (list?.hasPointerCapture(current.id)) list.releasePointerCapture(current.id)
    if (list) delete list.dataset.moving
  }
  function gripOver(e: React.PointerEvent<HTMLDivElement>) {
    const current = pointer.current
    if (!current || e.pointerId !== current.id) return
    const hit = document
      .elementFromPoint(e.clientX, e.clientY)
      ?.closest<HTMLElement>('.dl-slot[data-movable]')
    const next =
      hit && e.currentTarget.contains(hit) && hit.dataset.movable !== current.job ? hit : undefined
    if (current.over && current.over !== next) delete current.over.dataset.over
    current.over = next
    if (next) next.dataset.over = Number(next.dataset.index) > current.index ? 'after' : 'true'
    return next?.dataset.movable
  }
  function cancel(e: GripEvent) {
    if (pointer.current?.id === e.pointerId) clearGrip()
  }
  function start(e: GripEvent) {
    if (!e.isPrimary || e.button !== 0 || pointer.current) return
    const element = e.target as Element
    if (element.closest('button,input,label,a,[role="button"]')) return
    const row = element.closest('.job')?.closest<HTMLElement>('.dl-slot[data-movable]')
    const job = row?.dataset.movable
    if (!row || !job) return
    e.preventDefault()
    e.currentTarget.focus({ preventScroll: true })
    e.currentTarget.setPointerCapture(e.pointerId)
    e.currentTarget.dataset.moving = 'true'
    pointer.current = { id: e.pointerId, job, index: Number(row.dataset.index) }
  }
  function drop(e: GripEvent) {
    const current = pointer.current
    if (!current || e.pointerId !== current.id) return
    const target = gripOver(e)
    clearGrip()
    if (target) send({ type: 'downloadCenter', operation: 'move', jobIds: [current.job], target })
  }
  useLayoutEffect(() => clearGrip, [scroll])
  return {
    cancelDrag() {
      if (!pointer.current) return false
      clearGrip()
      return true
    },
    handlers: {
      onPointerDown: start,
      onPointerMove: gripOver,
      onPointerUp: drop,
      onPointerCancel: cancel,
      onLostPointerCapture: cancel
    }
  }
}
