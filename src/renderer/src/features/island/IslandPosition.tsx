import { useLayoutEffect, useEffect, useRef, useState, type PointerEvent as Pointer } from 'react'
import type { IslandBridge, IslandLayout, IslandMove } from '../../../../shared/island'
import { compositionKey, editingShortcut } from '../../../../shared/keys'
import { PopupMenu } from '../../ui/Popups'
import { Icon } from '../../ui/Controls'
import { Hints } from '../../ui/Tooltip'

const send = (c: IslandMove) => (window.light as unknown as IslandBridge).act('position', c)
type T = (zh: string, en: string) => string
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
  // The progress slider keeps the normal island Escape and menu commands.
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
  const menu = () => send({ kind: 'menu' })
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
      if (!pointer.current && !layout.focus) menu()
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
  return { handle, menu, pointer, suppress, learned, hint, message, result }
}

const anchor = { x: 0, y: 0 }
export function PositionMenu({
  layout: l,
  en,
  reduce
}: {
  layout: IslandLayout
  en: boolean
  reduce: boolean
}) {
  const cn: T = (zh, english) => (en ? english : zh)
  const [mounted, mount] = useState(false)
  useLayoutEffect(() => {
    document.documentElement.lang = en ? 'en' : 'zh-CN'
    mount(true)
  }, [en])
  const disabled = l.locked || l.managed
  const names = en
    ? [
        'Top left',
        'Top center',
        'Top right',
        'Center left',
        'Center',
        'Center right',
        'Bottom left',
        'Bottom center',
        'Bottom right'
      ]
    : ['左上', '顶部居中', '右上', '左侧居中', '居中', '右侧居中', '左下', '底部居中', '右下']
  function action(c: IslandMove, label: string, blocked = false, checked?: boolean) {
    return (
      <button
        key={c.kind + ('target' in c ? c.target : 'index' in c ? c.index : '')}
        role={checked === undefined ? 'menuitem' : 'menuitemcheckbox'}
        aria-checked={checked}
        disabled={blocked}
        onClick={() => send(c)}
      >
        <span>{label}</span>
        {checked && <Icon name="apply" />}
      </button>
    )
  }
  return (
    <main className={'island-menu-host' + (reduce ? ' reduce still-overlays' : '')}>
      <Hints />
      {mounted && (
        <PopupMenu
          anchor={anchor}
          label={cn('窗口位置', 'Window position')}
          close={() => send({ kind: 'dismiss' })}
          cls="island-position-menu"
          initialFocus="first"
        >
          {action({ kind: 'move', target: 'strip' }, cn('移动播放条', 'Move playback strip'), disabled)}
          {l.expanded &&
            action({ kind: 'move', target: 'card' }, cn('移动卡片', 'Move card'), disabled || l.found)}
          <small>
            {l.managed
              ? cn('位置由系统管理', 'Position managed by system')
              : cn('快速定位播放条', 'Position playback strip')}
          </small>
          <div className="island-grid" role="group" aria-label={cn('快速定位', 'Quick position')}>
            {names.map((name, index) => (
              <button
                key={index}
                role="menuitemradio"
                aria-label={name}
                aria-checked={l.preset === index}
                disabled={disabled}
                data-tip={name}
                onClick={() => send({ kind: 'preset', index })}
              >
                <i />
                {l.preset === index && <Icon name="apply" />}
              </button>
            ))}
          </div>
          {l.multi &&
            l.displays.map((d, index) =>
              action(
                { kind: 'display', index: d.id },
                cn('移到屏幕 ', 'Move to display ') +
                  (index + 1) +
                  (d.primary ? cn(' · 主屏', ' · Primary') : '') +
                  (d.current ? cn(' · 当前', ' · Current') : ''),
                disabled || d.current
              )
            )}
          {l.expanded &&
            action(
              { kind: 'follow' },
              cn('跟随播放条', 'Follow playback strip'),
              disabled || !l.pinned,
              !l.pinned
            )}
          {action({ kind: 'lock' }, cn('锁定位置', 'Lock position'), false, l.locked)}
          {l.canDock &&
            action(
              { kind: 'dock' },
              l.pendingDock
                ? cn('暂未贴靠 · 取消贴靠', 'Dock unavailable · Cancel')
                : l.docked
                  ? cn('移出任务栏', 'Undock')
                  : l.autoHide
                    ? cn('贴靠在任务栏上方', 'Dock above taskbar')
                    : cn('贴到任务栏（可能遮挡图标）', 'Dock (may cover icons)'),
              disabled,
              l.docked
            )}
          {l.found && action({ kind: 'keep' }, cn('保留此位置', 'Keep position'))}
          {l.found && action({ kind: 'revert' }, cn('还原', 'Restore'))}
          {l.back && action({ kind: 'return' }, cn('返回原屏', 'Return to display'))}
          {action({ kind: 'find' }, cn('找回音乐岛', 'Move to this display'))}
          {action({ kind: 'reset' }, cn('重置位置', 'Reset position'))}
          {l.undo && action({ kind: 'undo' }, cn('撤销定位', 'Undo positioning'))}
        </PopupMenu>
      )}
    </main>
  )
}
