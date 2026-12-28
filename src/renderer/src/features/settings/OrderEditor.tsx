import { useLayoutEffect, useRef, useState } from 'react'
import type { Shared } from '../../lib/appContract'
import { fillOrder } from '../../../../shared/fillOrder'
import { sourceName } from '../../../../shared/catalogue'
import {
  barActions,
  barExtras,
  barGroups,
  barSlots,
  toggleBarSlot,
  companionTypes
} from '../../../../shared/playerChoices'
import { Icon, PlaybackToggleIcon, type IconName } from '../../ui/Controls'
import { useMotion } from '../../lib/useMotion'
import { SettingExplanation } from './SettingExplanation'

export type Props = Pick<Shared, 's' | 'en' | 'set'>
const icons: Record<string, IconName> = {
  speed: 'speed',
  quality: 'qualitySwitch',
  volume: 'volume',
  covers: 'browseCovers',
  queue: 'queue',
  lyrics: 'lyricsOptions',
  like:'favorite', sleep:'sleep', mark:'bookmarkAdd', addToPlaylist:'addToPlaylist',
  loopStart:'flagA', loopEnd:'flagB', desktop:'desktop', mini:'mini', comments:'comment'
}
export function BarPreview({ s, en }: Pick<Props, 's' | 'en'>) {
  const p = s.prefs
  const { tools, shortcuts } = barGroups(p.barLayout)
  return (
    <div className="bar-preview" aria-hidden>
      <div className="preview-launch">
        {en ? 'Player' : '播放页'}
        {shortcuts.map(({ id, hover }) => (
          <Icon key={id} name={icons[id]} size={14} cls={hover ? 'preview-hover' : ''} />
        ))}
      </div>
      <div className="preview-transport">
        <Icon name="previousSolid" size={14} />
        <PlaybackToggleIcon playing={false} size={19} />
        <Icon name="nextSolid" size={14} />
        <div className="preview-rail" data-hidden={p.hideAudioProgress || undefined} />
      </div>
      <div className="preview-actions" data-hidden={p.hideAudioTools || undefined}>
        {tools.map((item) =>
          item === 'float' ? (
            <span className="preview-split" key={item} />
          ) : (
            <Icon key={item} name={icons[item]} size={14} />
          )
        )}
      </div>
    </div>
  )
}
export function OrderEditor({ s, set, en, bar = false, metadata = false }: {
  s: Pick<Props['s'],'prefs'>; en:boolean; set:(patch:Partial<Props['s']['prefs']>)=>void; bar?:boolean; metadata?:boolean
}) {
  const key = metadata ? 'fillOrder' : bar ? 'barLayout' : 'lyricPreference'
  const raw = s.prefs[key]
  const items = raw ? raw.split(',') : metadata ? fillOrder : bar ? [...barActions, 'float'] : companionTypes
  const slots = bar ? barSlots(raw) : []
  const labels = Object.fromEntries(
    [...barActions, 'float'].map((item, i) => [
      item,
      (en
        ? ['Quality', 'Speed', 'Volume', 'Lyrics', 'Covers', 'Queue', 'On hover']
        : ['音质', '倍速', '音量', '歌词', '封面', '队列', '悬停显示'])[i]
    ])
  )
  if (bar) {
    const names = en
      ? ['Like','Sleep timer','Bookmark','Add to playlist','Set A','Set B','Desktop lyrics','Mini player','Comments']
      : ['收藏','定时停止','添加播放书签','添加到歌单','设置 A 点','设置 B 点','桌面歌词','迷你模式','查看评论']
    barExtras.forEach((key,i)=>{ labels[key] = names[i] })
  }
  if (metadata) {
    for (const item of items) labels[item] = item === 'float' ? (en ? 'More sources' : '更多音源') : en ? item : sourceName(item)
  }
  const title = metadata ? (en ? 'Metadata source order' : '补全音源顺序') : bar
    ? en
      ? 'Toolbar arrangement'
      : '底栏工具编排'
    : en
      ? 'Sidecar priority'
      : '同名歌词格式优先级'
  const group = useRef<HTMLDivElement>(null)
  const reduce = useMotion(s.prefs).feedback
  const motion = useRef<Animation[]>([])
  const previous = useRef(new Map<Element, DOMRect>())
  const focus = useRef<HTMLButtonElement | null>(null)
  useLayoutEffect(() => {
    const el = group.current
    if (!el) return
    const active = focus.current
    if (active && document.activeElement === document.body) active.focus({ preventScroll: true })
    focus.current = null
    if (!reduce)
      for (const item of el.children) {
        const before = previous.current.get(item)
        if (!before) continue
        const after = item.getBoundingClientRect()
        const x = before.left - after.left,
          y = before.top - after.top
        if (Math.abs(x) + Math.abs(y) < 1) continue
        motion.current.push(
          item.animate([{ translate: x + 'px ' + y + 'px' }, { translate: '0 0' }], {
            duration: 220,
            easing: 'cubic-bezier(.2,.8,.2,1)'
          })
        )
      }
    previous.current.clear()
    return () => {
      for (const animation of motion.current) animation.cancel()
      motion.current = []
    }
  }, [raw, reduce])
  const held = useRef('')
  const touch = useRef<number | null>(null)
  function hit(x: number, y: number) {
    const found = document.elementFromPoint(x,y)?.closest('button[data-order]')
    if (found instanceof HTMLButtonElement && group.current?.contains(found)) return found.dataset.order
  }
  const [over, mark] = useState('')
  const tip = en ? 'Drag or use arrow keys to reorder' : '拖动或按方向键调整顺序'
  function move(item: string, index: number) {
    const origin = items.indexOf(item)
    if (origin < 0 || index === origin || index < 0 || index >= items.length) return
    if (group.current) {
      for (const el of group.current.children) previous.current.set(el, el.getBoundingClientRect())
      focus.current = group.current.querySelector('button:focus-visible')
    }
    const next = items.slice()
    next.splice(origin, 1)
    next.splice(index, 0, item)
    if (metadata && next[0] === 'float') return
    set({ [key]: next.join(',') })
  }
  return (
    <div className="choice-studio">
      <SettingExplanation pref={key} title={title} en={en}>
        <div className="choice-head">
          <strong>{title}</strong>
          <button type="button" className="pill" disabled={!raw} onClick={() => set({ [key]: '' })}>
            {metadata ? (en ? 'Reset order' : '恢复顺序') : bar ? (en ? 'Reset' : '恢复布局') : en ? 'Auto' : '自动择优'}
          </button>
        </div>
      </SettingExplanation>
      {bar && <div className="action-order slot-options" role="group" aria-label={en ? 'Track shortcuts, up to two' : '曲目快捷操作，最多两项'}>
        {barExtras.map(id => {
          const on = slots.includes(id)
          const full = !on && slots.length >= 2
          return <button type="button" key={id} className="pill" aria-pressed={on} disabled={full}
            data-tip={full ? (en ? 'Remove a shortcut first' : '请先取消一项快捷操作') : labels[id]}
            onClick={()=>set({barLayout:toggleBarSlot(raw,id)})}>
            <Icon name={on ? 'apply' : icons[id]} size={15} />{labels[id]}
          </button>
        })}
      </div>}
      <div ref={group} className="action-order" aria-label={tip} role="group">
        {items.map((item, i) => (
          <button
            type="button"
            key={item}
            data-order={item}
            draggable
            className={'pill' + (item === 'float' ? ' separator' : '') + (over === item ? ' over' : '')}
            data-tip={tip}
            aria-label={(labels[item] ?? item.toUpperCase()) + ' · ' + (i + 1) + ' / ' + items.length}
            onPointerDown={e => {
              if (e.pointerType==='mouse' || !e.isPrimary || e.button!==0) return
              e.preventDefault()
              e.currentTarget.setPointerCapture(e.pointerId)
              touch.current=e.pointerId
              held.current=item
              mark(item)
            }}
            onPointerMove={e => {
              if (touch.current===e.pointerId) mark(hit(e.clientX,e.clientY)??'')
            }}
            onPointerUp={e => {
              if (touch.current!==e.pointerId) return
              move(item,items.indexOf(hit(e.clientX,e.clientY)??''))
              touch.current=null
              held.current=''
              mark('')
            }}
            onLostPointerCapture={e=>{
              if (touch.current!==e.pointerId) return
              touch.current=null
              held.current=''
              mark('')
            }}
            onDragStart={(e) => {
              held.current = item
              e.dataTransfer.effectAllowed = 'move'
              e.dataTransfer.setData('text/plain', item)
            }}
            onDragOver={(e) => {
              if (held.current) {
                e.preventDefault()
                mark(item)
              }
            }}
            onDrop={(e) => {
              e.preventDefault()
              move(held.current, i)
              held.current = ''
              mark('')
            }}
            onDragEnd={() => {
              held.current = ''
              mark('')
            }}
            onKeyDown={(e) => {
              const step = ['ArrowLeft', 'ArrowUp'].includes(e.key)
                ? -1
                : ['ArrowRight', 'ArrowDown'].includes(e.key)
                  ? 1
                  : 0
              if (step || e.key==='Home' || e.key==='End') {
                e.preventDefault()
                e.stopPropagation()
                move(item, e.key==='Home' ? 0 : e.key==='End' ? items.length-1 : i+step)
              }
            }}
          >
            <small>{String(i + 1).padStart(2, '0')}</small>
            {labels[item] ?? item.toUpperCase()}
          </button>
        ))}
      </div>
      <small>
        {metadata ? (en ? 'Providers after the divider require separate confirmation for each batch.' : '分隔项后的音源仅在本批次另行确认后参与补全。') : bar
          ? en
            ? 'Pinned · ' + items.indexOf('float') + '　On hover or focus · ' + (items.length-1-items.indexOf('float'))
            : '常驻 ' + items.indexOf('float') + ' 项　分隔项后 ' + (items.length-1-items.indexOf('float')) + ' 项在悬停或聚焦时显示'
          : en
            ? 'Drag to prioritize a format. Untimed text is kept as a fallback.'
            : '拖动排序后重新匹配，保留无时间轴文本作为后备。'}
      </small>
    </div>
  )
}
