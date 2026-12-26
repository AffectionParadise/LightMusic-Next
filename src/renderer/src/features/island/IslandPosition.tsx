import {
  useLayoutEffect,
  useEffect,
  useRef,
  useState,
  type PointerEvent as Pointer,
  type CSSProperties
} from 'react'
import type { IslandBridge, IslandLayout, IslandMove, IslandState } from '../../../../shared/island'
import { brightness } from '../../../../core/palette'
import { bindFont, cssFont } from '../../../../shared/registerFont'
import { fontFamily } from '../../../../shared/fonts'
import { compositionKey, editingShortcut } from '../../../../shared/keys'
import { Choice, PopupMenu } from '../../ui/Popups'
import { Icon } from '../../ui/Controls'
import { Hints } from '../../ui/Tooltip'
import { useDialogSurface } from '../../ui/useDialogSurface'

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
  // A native popup can blur before the click reaches its opener. Keep the
  // intent of the original press, even when the layout IPC arrives first.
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

const below = { x: 0, y: 0 }
const above = { x: 0, y: window.innerHeight + 6 }
export function PositionMenu({ layout: l, state }: { layout: IslandLayout; state: IslandState }) {
  const { prefs: p, dialog, menuColors } = state
  useDialogSurface(dialog)
  const en = p.language === 'en'
  const cn: T = (zh, english) => (en ? english : zh)
  const [mounted, mount] = useState(false)
  const [preview, point] = useState(-1)
  useLayoutEffect(() => {
    document.documentElement.lang = en ? 'en' : 'zh-CN'
    bindFont('island-ui', p.uiFont)
    mount(true)
  }, [en, p.uiFont])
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
  const trying = preview !== -1 && preview !== l.preset && !disabled
  const current = names[l.preset] ?? (l.docked ? cn('任务栏', 'Taskbar') : cn('自由位置', 'Custom'))
  const keys = cn(
    '方向键移动，Shift 精调，回车确认，Esc 取消',
    'Arrow keys to move, Shift for fine steps, Enter to apply, Esc to cancel'
  )
  const reduce = p.reduce || p.reduceOverlays || p.powerSave
  const colors = dialog ?? menuColors
  if (!colors) return null
  const light = brightness(colors.base) > brightness(colors.fg)
  return (
    <main
      data-above={l.menuAbove || undefined}
      className={
        'island-menu-host' + (light ? ' light' : ' dark') + (reduce ? ' reduce still-overlays' : '')
      }
      style={
        {
          '--base': colors.base,
          '--fg': colors.fg,
          '--accent': colors.accent,
          '--ui-type': cssFont(fontFamily(p.uiFont) || 'Segoe UI')
        } as CSSProperties
      }
    >
      <Hints />
      {mounted && (
        <PopupMenu
          anchor={l.menuAbove ? above : below}
          label={cn('窗口位置', 'Window position')}
          close={() => send({ kind: 'dismiss' })}
          cls="island-position-menu tool-panel"
          initialFocus={l.menuPointer ? 'pointer' : 'first'}
        >
          <div
            className="island-moves"
            role="group"
            aria-label={cn('键盘移动', 'Move with keyboard')}
            data-menu-grid={l.expanded || undefined}
          >
            <Choice
              icon="moveIslandStrip"
              hint={keys}
              disabled={disabled}
              click={() => send({ kind: 'move', target: 'strip' })}
            >
              {cn('移动播放条', 'Move strip')}
            </Choice>
            {l.expanded && (
              <Choice
                icon="moveIslandCard"
                hint={l.found ? cn('请先保留或还原位置', 'Keep or restore the position first') : keys}
                disabled={disabled || l.found}
                click={() => send({ kind: 'move', target: 'card' })}
              >
                {cn('移动卡片', 'Move card')}
              </Choice>
            )}
          </div>
          <div className="island-map">
            <div className="menu-heading">
              <strong>{cn('播放条位置', 'Strip position')}</strong>
              <span data-preview={trying || undefined}>
                {l.managed
                  ? cn('系统管理', 'System managed')
                  : l.locked
                    ? cn('已锁定', 'Locked')
                    : trying
                      ? cn('预览 · ', 'Preview · ') + names[preview]
                      : current}
              </span>
            </div>
            <div
              className="island-grid"
              role="group"
              aria-label={cn('快速定位播放条', 'Position playback strip')}
              data-menu-grid
              onPointerLeave={() => point(-1)}
              onBlur={() => point(-1)}
            >
              {names.map((name, index) => (
                <button
                  key={index}
                  role="menuitemradio"
                  aria-label={name}
                  aria-checked={l.preset === index}
                  disabled={disabled}
                  onPointerMove={() => point(index)}
                  onFocus={() => point(index)}
                  onClick={() => send({ kind: 'preset', index })}
                >
                  {l.preset === index ? (
                    <Icon name="musicIsland" />
                  ) : (
                    <i aria-hidden="true" className="island-slot" />
                  )}
                </button>
              ))}
            </div>
          </div>
          {l.multi &&
            l.displays.map((d, index) => (
              <Choice
                key={d.id}
                icon="moveIslandDisplay"
                disabled={disabled || d.current}
                click={() => send({ kind: 'display', index: d.id })}
              >
                {(d.current ? cn('屏幕 ', 'Display ') : cn('移到屏幕 ', 'Move to display ')) +
                  (index + 1) +
                  (d.primary ? cn(' · 主屏', ' · Primary') : '')}
                {d.current && <small>{cn('当前', 'Current')}</small>}
              </Choice>
            ))}
          {l.expanded && (
            <Choice
              icon="followIslandStrip"
              toggle
              active={!l.pinned}
              disabled={disabled || l.found}
              hint={cn('关闭后，卡片独立留在当前位置', 'Turn off to keep this card in place')}
              click={() => send({ kind: l.pinned ? 'follow' : 'pin' })}
            >
              {cn('卡片跟随播放条', 'Card follows strip')}
            </Choice>
          )}
          <Choice icon="lock" toggle active={l.locked} click={() => send({ kind: 'lock' })}>
            {cn('锁定位置', 'Lock position')}
          </Choice>
          {l.canDock && (
            <Choice
              icon={l.docked || l.pendingDock ? 'undockIsland' : 'dockIsland'}
              disabled={disabled}
              click={() => send({ kind: 'dock' })}
            >
              {l.pendingDock
                ? cn('取消贴靠', 'Cancel docking')
                : l.docked
                  ? cn('移出任务栏', 'Undock from taskbar')
                  : l.autoHide
                    ? cn('贴靠在任务栏上方', 'Dock above taskbar')
                    : cn('贴到任务栏', 'Dock to taskbar')}
              {l.pendingDock ? (
                <small>{cn('暂不可用', 'Unavailable')}</small>
              ) : (
                !l.docked && !l.autoHide && <small>{cn('可能遮挡图标', 'May hide icons')}</small>
              )}
            </Choice>
          )}
          <hr />
          <Choice icon="users" click={() => send({ kind: 'musicAccounts' })} hint={cn('在主窗口管理音源账号', 'Manage music accounts in the main window')}>
            {cn('音源账号', 'Music accounts')}
          </Choice>
          {l.found && (
            <>
              <Choice icon="keepIsland" click={() => send({ kind: 'keep' })}>
                {cn('保留此位置', 'Keep position')}
              </Choice>
              <Choice icon="restoreIsland" click={() => send({ kind: 'revert' })}>
                {cn('还原', 'Restore')}
              </Choice>
            </>
          )}
          {l.back && (
            <Choice icon="returnIslandDisplay" click={() => send({ kind: 'return' })}>
              {cn('返回原屏', 'Return to display')}
            </Choice>
          )}
          <Choice
            icon="findIsland"
            click={() => send({ kind: 'find' })}
            hint={cn('临时移到主窗口所在屏幕', 'Temporarily move to the main window’s display')}
          >
            {cn('找回音乐岛', 'Move to this display')}
          </Choice>
          <Choice
            icon="resetIsland"
            click={() => send({ kind: 'reset' })}
            hint={cn('恢复左下角、横卡跟随并解除锁定', 'Restore bottom left, wide card, follow and unlock')}
          >
            {cn('重置位置', 'Reset position')}
          </Choice>
          {l.undo && (
            <Choice icon="undoIsland" click={() => send({ kind: 'undo' })}>
              {cn('撤销定位', 'Undo positioning')}
            </Choice>
          )}
        </PopupMenu>
      )}
    </main>
  )
}
