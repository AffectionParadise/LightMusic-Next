import { useLayoutEffect, useState, type CSSProperties } from 'react'
import type { IslandLayout, IslandLyricPatch, IslandState } from '../../../../shared/island'
import { miniLimits } from '../../../../core/mini'
import { brightness } from '../../../../core/palette'
import { bindFont, cssFont } from '../../../../shared/registerFont'
import { fontFamily } from '../../../../shared/fonts'
import { compositionKey } from '../../../../shared/keys'
import { Choice, PopupMenu } from '../../ui/Popups'
import { Icon, Segments } from '../../ui/Controls'
import { Reveal } from '../../ui/Disclosure'
import { useRangeField } from '../../ui/RangeField'
import { Hints } from '../../ui/Tooltip'
import { useDialogSurface } from '../../ui/useDialogSurface'
import { send, type T } from './useIslandMove'
export { islandInputOwnsKey, useIslandMove } from './useIslandMove'

const setLyrics = (patch: IslandLyricPatch) => send({ kind: 'lyrics', patch })
const alignments = ['left', 'center', 'right'] as const

function LyricControls({ p, cn, docked }: { p: IslandState['prefs']; cn: T; docked: boolean }) {
  const alignment = cn('歌词文字对齐', 'Lyric text alignment')
  const size = cn('歌词文字字号', 'Lyric text size')
  const [min, max] = miniLimits.islandLyricSize
  const { field, displayed } = useRangeField({
    label: size,
    min,
    max,
    value: p.islandLyricSize,
    unit: ' px',
    change: (islandLyricSize) => setLyrics({ islandLyricSize })
  })
  return (
    <div
      className="island-lyric-controls"
      onKeyDownCapture={(event) => {
        if (compositionKey(event.nativeEvent)) event.stopPropagation()
      }}
    >
      <div data-menu-control="">
        <div className="menu-heading">
          <strong>{alignment}</strong>
          {!docked && <small>{cn('贴靠后生效', 'When docked')}</small>}
        </div>
        <Segments
          label={alignment}
          items={[cn('左对齐', 'Left'), cn('居中', 'Center'), cn('右对齐', 'Right')]}
          keys={[...alignments]}
          value={alignments.findIndex((a) => a === p.islandLyricAlign)}
          change={(index) => setLyrics({ islandLyricAlign: alignments[index] })}
        />
      </div>
      <Choice
        icon="islandLyricBackground"
        toggle
        active={p.islandLyricBackground}
        click={() => setLyrics({ islandLyricBackground: !p.islandLyricBackground })}
      >
        {cn('显示歌词背景', 'Show lyric background')}
      </Choice>
      <label className="island-lyric-size" data-menu-control="">
        <span>{size}</span>
        <output>{displayed} px</output>
        {field}
      </label>
    </div>
  )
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
      data-card-material={p.cardMaterial}
      data-card-tint={p.cardTint}
      data-above={l.menuAbove || undefined}
      className={
        'island-menu-host corners-' + p.corners + (light ? ' light' : ' dark') + (reduce ? ' reduce still-overlays' : '')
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
          label={l.windows ? cn('窗口位置与歌词', 'Window position and lyrics') : cn('窗口位置', 'Window position')}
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
          {l.windows && (
            <>
              <Choice
                icon="islandLyrics"
                toggle
                active={p.islandLyricOnly}
                click={() => setLyrics({ islandLyricOnly: !p.islandLyricOnly })}
              >
                {cn('任务栏仅显示歌词', 'Lyrics only in taskbar')}
              </Choice>
              <Reveal className="island-lyric-reveal">
                {p.islandLyricOnly && <LyricControls p={p} cn={cn} docked={l.docked} />}
              </Reveal>
            </>
          )}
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
