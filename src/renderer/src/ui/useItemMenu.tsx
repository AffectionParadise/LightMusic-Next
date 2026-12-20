import { useLayoutEffect, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react'
import { PopupMenu, type MenuAnchor } from './Popups'

type Point = { x: number; y: number; origin?: HTMLElement }

// Rows may also contain controls or a portalled menu. Keep text editing and nested menus independent.
export function itemMenuEvents(open: (point: Point, row: HTMLElement) => void) {
  function show(e: MouseEvent<HTMLElement> | KeyboardEvent<HTMLElement>, point?: Point) {
    const row = e.currentTarget
    const target = e.target
    if (e.defaultPrevented || !(target instanceof Element) || !row.contains(target) ||
        target.closest('input,textarea,select,[contenteditable=true],.popup-menu')) return
    e.preventDefault()
    e.stopPropagation()
    const hit = target.closest<HTMLElement>('button:enabled,[tabindex],a[href]')
    const trigger = hit && row.contains(hit) ? hit : row.querySelector<HTMLElement>('button:enabled,[tabindex]')
    trigger?.focus({ preventScroll: true })
    if (!point) {
      const rect = (trigger ?? row).getBoundingClientRect()
      point = { x: rect.left + Math.min(24, rect.width / 2), y: rect.bottom + 4 }
    }
    open({ ...point, origin: trigger ?? undefined }, row)
  }
  return {
    onContextMenu: (e: MouseEvent<HTMLElement>) => show(e, { x: e.clientX, y: e.clientY }),
    onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
      if (!e.repeat && !e.nativeEvent.isComposing &&
          (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey))) show(e)
    }
  }
}

// A press on the same button toggles its menu. Arrow keys always open it.
export function menuTrigger(expanded: boolean, open: (button: HTMLButtonElement) => void, close?: () => void) {
  return {
    'aria-haspopup': 'menu' as const,
    'aria-expanded': expanded,
    onClick: (e: MouseEvent<HTMLButtonElement>) => {
      e.stopPropagation()
      if (expanded && close) close()
      else open(e.currentTarget)
    },
    onKeyDown: (e: KeyboardEvent<HTMLButtonElement>) => {
      if (e.nativeEvent.isComposing || e.repeat || !(e.key === 'ArrowDown' || e.key === 'ArrowUp' ||
          e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey))) return
      e.preventDefault()
      e.stopPropagation()
      open(e.currentTarget)
    }
  }
}

// Store only the identity. Resolve actions from the current render, even after a reorder or a data refresh.
export function useItemMenu() {
  const [target, set] = useState<{ key: string; point: MenuAnchor; row: HTMLElement }>()
  useLayoutEffect(() => {
    if (target && (!target.row.isConnected || target.row.closest('[inert],[data-hidden=true]'))) set(undefined)
  })
  function bind(key: string) {
    return itemMenuEvents((point, row) => set({ key, point, row }))
  }
  function trigger(key: string) {
    return menuTrigger(target?.key === key && target.point instanceof HTMLElement,
      (button) => set({ key, point: button, row: button.parentElement! }), () => set(undefined))
  }
  function render(key: string, label: string, actions: (row: HTMLElement) => ReactNode, cls?: string) {
    if (target?.key !== key) return null
    return (
      <PopupMenu anchor={target.point} label={label} cls={cls} close={() => set(undefined)}>
        {actions(target.row)}
      </PopupMenu>
    )
  }
  return { bind, trigger, render }
}
