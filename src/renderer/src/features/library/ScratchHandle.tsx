import { useRef, type PointerEvent } from 'react'
import { Icon } from '../../ui/Controls'
import { Choice, MenuButton } from '../../ui/Popups'
import { scratchpadCommands } from '../commands/collectionCommands'
import type { PaletteContext } from '../commands/playerCommands'
import './scratchHandle.css'

// Read selection when the popup mounts. A selection can change without a
// parent render, and the clock can be stopped while browsing.
function ScratchChoices({ ctx }: { ctx: PaletteContext }) {
  const { en } = ctx
  const { actions, track, saved, count, selected } = scratchpadCommands(ctx)
  const { jotSelected, scratchpad, playLater } = actions
  const song = track && [track.title, track.artist].filter(Boolean).join(' · ')
  const current = saved ? actions.unjot : actions.jot
  const quantity = (n: number) => en ? (n === 1 ? '1 track' : n + ' tracks') : n + ' 首'
  return <>
    <div className="menu-heading" aria-hidden="true">
      {en ? 'Listen later' : '稍后再听'}
      <small>{quantity(count)}</small>
    </div>
    {track && (
      <Choice icon={current.icon} click={current.run} disabled={!!current.disabled} hint={current.disabled || song}>
        {saved
          ? en ? 'Remove current track' : '移除当前曲目'
          : en ? 'Save current track' : '加入当前曲目'}
        <small className="scratch-track" aria-hidden="true">{song}</small>
      </Choice>
    )}
    {selected > 0 && (
      <Choice icon={jotSelected.icon} click={jotSelected.run}>
        {en ? 'Save selection' : '加入所选曲目'}
        <small className="scratch-selection">{quantity(selected)}</small>
      </Choice>
    )}
    {!track && !selected && (
      <div className="scratch-empty">
        {en ? 'Play or select tracks to save them here.' : '播放或选中曲目后，可在这里添加。'}
      </div>
    )}
    {!scratchpad.disabled && <>
      <hr />
      <Choice icon={scratchpad.icon} click={scratchpad.run}>
        {en ? 'Open list' : '打开列表'}
      </Choice>
      {count > 0 && (
        <Choice icon={playLater.icon} click={playLater.run} disabled={!!playLater.disabled} hint={playLater.disabled}>
          {en ? 'Play all' : '播放全部'}
        </Choice>
      )}
    </>}
    <hr />
    <Choice icon="appearanceSettings" click={() => ctx.open('settings:appearance:scratchHandle')}>
      {en ? 'Appearance settings' : '外观设置'}
    </Choice>
  </>
}

export function ScratchHandle({ ctx }: { ctx: PaletteContext }) {
  const { s, en } = ctx
  const drag = useRef<{ id: number; y: number; start: number; height: number; value: number } | null>(null)
  const moved = useRef(false)
  function finish(e: PointerEvent<HTMLDivElement>, commit: boolean) {
    const hold = drag.current
    if (!hold || hold.id !== e.pointerId) return
    drag.current = null
    delete e.currentTarget.dataset.dragging
    if (!moved.current) return
    if (commit) ctx.set({ scratchPosition: hold.value })
    else e.currentTarget.style.top = s.prefs.scratchPosition + '%'
  }
  const count = s.lists.find(list => list.id === 'scratchpad')?.ids.length ?? 0
  const title = (en ? 'Listen later' : '稍后再听') + ' · ' + count
  return <div className="scratch-edge">
    <div className="scratch-position" style={{ top: s.prefs.scratchPosition + '%' }}
      onPointerDown={e => {
        // Menu content is portalled but still bubbles through the React tree.
        if (!e.isPrimary || e.button !== 0 || !e.currentTarget.contains(e.target as Node)) return
        moved.current = false
        const handle = e.currentTarget.querySelector('button')
        const height = e.currentTarget.parentElement?.getBoundingClientRect().height
        if (!height || !handle || handle.getAttribute('aria-expanded') === 'true') return
        const start = s.prefs.scratchPosition
        drag.current = { id: e.pointerId, y: e.clientY, start, height, value: start }
        handle.setPointerCapture(e.pointerId)
      }}
      onPointerMove={e => {
        const hold = drag.current
        if (!hold || hold.id !== e.pointerId) return
        const dy = e.clientY - hold.y
        if (!moved.current && Math.abs(dy) < 5) return
        moved.current = true
        hold.value = Math.max(0, Math.min(100, Math.round(hold.start + dy * 100 / hold.height)))
        e.currentTarget.dataset.dragging = 'true'
        e.currentTarget.style.top = hold.value + '%'
      }}
      onPointerUp={e => finish(e, true)}
      onLostPointerCapture={e => finish(e, false)}
      onPointerCancel={e => finish(e, false)}
      onClickCapture={e => {
        if (!moved.current || e.detail === 0 || !e.currentTarget.contains(e.target as Node)) return
        moved.current = false
        e.preventDefault()
        e.stopPropagation()
      }}
    >
      <MenuButton title={title} hint={title + (en ? ' · Drag to position' : ' · 上下拖动调整位置')} cls={'scratch-handle ' + s.prefs.scratchHandle}
        menuClass="scratch-menu" content={<ScratchChoices ctx={ctx} />}>
        <Icon name="scratchpad" size={16} />
        <b aria-hidden="true">{count > 99 ? '99+' : count}</b>
        {s.prefs.scratchHandle === 'shapes' && <span aria-hidden="true" className="scratch-shapes"><i /><i /><i /></span>}
      </MenuButton>
    </div>
  </div>
}
