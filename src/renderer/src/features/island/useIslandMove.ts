import { useLayoutEffect, useEffect, useRef, useState, type PointerEvent as Pointer } from 'react'
import type { IslandBridge, IslandLayout, IslandMove } from '../../../../shared/island'
import { compositionKey, editingShortcut } from '../../../../shared/keys'

export const send = (c: IslandMove) => (window.light as unknown as IslandBridge).act('position', c)
export type T = (zh: string, en: string) => string
type Contact = {
  id: number
  pointer: number
  el: HTMLElement
  x: number
  y: number
  touch: boolean
  started: boolean
  frame?: number
}
let token = 0

export function islandInputOwnsKey(e: KeyboardEvent) {
  // 进度滑块保留音乐岛的 Esc 和菜单命令。
  return (
    compositionKey(e) ||
    (!(e.target instanceof HTMLInputElement && e.target.type === 'range') && editingShortcut(e))
  )
}

export function useIslandMove(layout: IslandLayout, compact: boolean, cn: T) {
  const pointer = useRef<Contact | null>(null)
  const suppress = useRef(false)
  const [blocked, block] = useState(false)
  const [learned, learn] = useState(false)
  const mode = layout.keyboard
  const unavailable = layout.locked || layout.managed || (!compact && layout.found)
  // 原生弹窗可能在触发按钮收到点击前失焦，即使布局消息先到也保留按下时的意图。
  const closing = useRef(false)
  const closedAt = useRef(-1)
  useLayoutEffect(() => {
    if (!layout.positionOpen) return
    return () => {
      closedAt.current = performance.now()
    }
  }, [layout.positionOpen])
  const menu = (point?: { clientX: number; clientY: number }, pointer = !!point) => {
    const trigger = document.querySelector('[data-action="position"]')?.getBoundingClientRect()
    const anchor = point
      ? { x: Math.round(point.clientX), y: Math.round(point.clientY), height: 0 }
      : trigger && {
          x: Math.round(trigger.left + trigger.width / 2),
          y: Math.round(trigger.top),
          height: Math.round(trigger.height)
        }
    send({ kind: 'menu', anchor, pointer })
  }
  const trigger = {
    onPointerDown(e: Pointer<HTMLButtonElement>) {
      closing.current = !!layout.positionOpen || e.timeStamp <= closedAt.current
    },
    onClick(e: React.MouseEvent<HTMLButtonElement>) {
      if (e.detail && closing.current) send({ kind: 'dismiss' })
      else menu(undefined, e.detail > 0)
    }
  }
  const cancel = () => {
    const p = pointer.current
    if (!p) return
    pointer.current = null
    suppress.current = true
    if (p.frame) cancelAnimationFrame(p.frame)
    if (p.el.hasPointerCapture(p.pointer)) p.el.releasePointerCapture(p.pointer)
    if (p.started) send({ kind: 'cancel', id: p.id })
  }
  useEffect(() => {
    if (!blocked) return
    const id = setTimeout(() => block(false), 1500)
    return () => clearTimeout(id)
  }, [blocked])
  useEffect(() => {
    if (unavailable || layout.focus) cancel()
  }, [unavailable, layout.focus])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.defaultPrevented || islandInputOwnsKey(e) || document.querySelector('dialog[open]')) return
      if (e.key === 'Escape' && pointer.current) {
        e.preventDefault()
        if (!e.repeat) cancel()
      } else if (mode) {
        if (e.altKey || e.metaKey || e.ctrlKey) return
        if (['Enter', 'Escape', 'Tab'].includes(e.key)) {
          e.preventDefault()
          if (!e.repeat) send({ kind: e.key === 'Enter' ? 'confirm' : 'cancel', id: mode })
        } else if (e.key.startsWith('Arrow')) {
          e.preventDefault()
          const step = e.shiftKey ? 1 : 8
          send({
            kind: 'step',
            id: mode,
            x: e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0,
            y: e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0
          })
        } else return
      } else if (
        !layout.focus &&
        !pointer.current &&
        (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10'))
      ) {
        e.preventDefault()
        if (!e.repeat) menu()
      } else return
      e.stopImmediatePropagation()
    }
    const blur = () => {
      cancel()
      if (mode) send({ kind: 'cancel', id: mode })
    }
    window.addEventListener('keydown', key, true)
    window.addEventListener('blur', blur)
    return () => {
      window.removeEventListener('keydown', key, true)
      window.removeEventListener('blur', blur)
    }
  }, [mode, layout.focus])
  useEffect(() => cancel, [])
  function advance(e: Pointer<HTMLElement>, end = false) {
    const p = pointer.current
    if (!p || p.pointer !== e.pointerId) return
    const x = e.screenX,
      y = e.screenY,
      alt = e.altKey
    if (p.frame) cancelAnimationFrame(p.frame)
    if (!p.started && Math.hypot(x - p.x, y - p.y) >= (p.touch ? 9 : 5)) {
      p.started = true
      suppress.current = true
      learn(true)
      if (unavailable) block(true)
      else {
        send({ kind: 'start', id: p.id, x: p.x, y: p.y, touch: p.touch })
        send({ kind: 'drag', id: p.id, x, y, alt })
      }
    } else if (p.started && !end && !unavailable)
      p.frame = requestAnimationFrame(() => send({ kind: 'drag', id: p.id, x, y, alt }))
    if (end) {
      pointer.current = null
      if (p.started && !unavailable) send({ kind: 'end', id: p.id, x, y, alt })
    }
  }
  const handle = {
    onPointerDown(e: Pointer<HTMLElement>) {
      if (e.button !== 0 || !e.isPrimary || pointer.current || layout.focus || mode) return
      suppress.current = false
      e.currentTarget.setPointerCapture(e.pointerId)
      pointer.current = {
        id: ++token,
        pointer: e.pointerId,
        el: e.currentTarget,
        x: e.screenX,
        y: e.screenY,
        touch: e.pointerType === 'touch',
        started: false
      }
    },
    onPointerMove: (e: Pointer<HTMLElement>) => advance(e),
    onPointerUp: (e: Pointer<HTMLElement>) => advance(e, true),
    onPointerCancel: (e: Pointer) => {
      if (e.pointerId === pointer.current?.pointer) cancel()
    },
    onLostPointerCapture: (e: Pointer) => {
      if (e.pointerId === pointer.current?.pointer) cancel()
    },
    onContextMenu(e: React.MouseEvent) {
      e.preventDefault()
      if (!pointer.current && !layout.focus) menu(e)
    }
  }
  const hint = layout.locked
    ? cn('位置已锁定', 'Position locked')
    : layout.managed
      ? cn('位置由系统管理', 'Position managed by system')
      : !compact && layout.found
        ? cn('请先保留或还原位置', 'Keep or restore the position first')
        : compact
          ? cn('点按歌词展开，拖动移动', 'Click lyrics to expand, drag to move')
          : cn('拖动可独立放置', 'Drag to place separately')
  const [x, y, off] = layout.preview?.split('/') || []
  const preview = [
    x === 'start' ? cn('左', 'Left') : x ? cn('右', 'Right') : '',
    y === 'start' ? cn('上', 'Top') : y ? cn('下', 'Bottom') : '',
    off ? cn('移出任务栏', 'Undock') : ''
  ]
    .filter(Boolean)
    .join(' · ')
  const message = blocked
    ? hint
    : mode
      ? cn('方向键移动，回车确认，Esc 取消', 'Arrows to move, Enter to apply, Esc to cancel')
      : preview
        ? cn('松开 · ', 'Release · ') + preview
        : ''
  const [screen, xPos, yPos] = layout.announcement?.split(',') || []
  const result = screen
    ? cn('已移至屏幕 ', 'Moved to display ') + screen + ' · X ' + xPos + ' · Y ' + yPos
    : ''
  return { handle, menu, trigger, pointer, suppress, learned, hint, message, result }
}
