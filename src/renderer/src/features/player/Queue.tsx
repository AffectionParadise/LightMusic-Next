import { ListPlus, ListChecks } from 'lucide-react'
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import { duration } from '../../../../shared/model'
import { matchIndex, moveRows, selectRows } from '../../../../core/queueView'
import { Btn, type Shared } from '../../App'
import { Icon } from '../../ui/Controls'
import { useDialogFocus } from '../../ui/Popups'
import { PlayCount } from '../tracks/PlayCount'
import { PlayingMark, TrackBadges } from '../tracks/TrackBadges'
import fallback from '../../../../../resources/icon/brand/cover.svg'

export function Queue({
  s,
  send,
  en,
  open,
  expand
}: Pick<Shared, 's' | 'en' | 'send' | 'open'> & { expand: () => void }) {
  const cn = (zh: string, english: string) => (en ? english : zh)
  const panel = useDialogFocus<HTMLElement>('queue')
  const list = useRef<HTMLDivElement>(null),
    search = useRef<HTMLInputElement>(null)
  const anchor = useRef(''),
    dragging = useRef<string[]>([])
  const [query, find] = useState(''),
    [cursor, point] = useState(s.current),
    [selected, select] = useState<string[]>([])
  const [target, over] = useState('')
  const { queue, tracks, current, prefs } = s
  const keys = useMemo(() => queue.map((e) => e.key), [queue])
  const liked = useMemo(() => new Set(s.lists.find((l) => l.id === 'liked')?.ids), [s.lists])
  const total = useMemo(
    () =>
      queue.reduce((sum, e) => {
        const seconds = tracks[e.id]?.duration
        return seconds > 0 ? sum + seconds : NaN
      }, 0),
    [queue, tracks]
  )
  const visibleSelection = useMemo(() => {
    const chosen = new Set(selected)
    return keys.filter((k) => chosen.has(k))
  }, [keys, selected])
  const needle = query.toLocaleLowerCase().trim()
  const matches = useMemo(
    () =>
      needle
        ? queue.flatMap(({ id }, i) => {
            const t = tracks[id]
            return t && [t.title, t.artist, t.album].join(' ').toLocaleLowerCase().includes(needle)
              ? [i]
              : []
          })
        : [],
    [queue, tracks, needle]
  )
  const index = keys.indexOf(cursor),
    now = keys.indexOf(current),
    size = prefs.compact ? 48 : 62
  const itemKey = useCallback((i: number) => keys[i], [keys])
  const v = useVirtualizer({
    count: queue.length,
    getScrollElement: () => list.current,
    estimateSize: () => size,
    getItemKey: itemKey,
    overscan: 5,
    initialOffset: () => Math.max(0, now - 2) * size
  })
  function focusRow(i: number, range = false) {
    if (!keys[i]) return
    const key = keys[i]
    select(selectRows(keys, key, anchor.current, visibleSelection, range, false))
    if (!range) anchor.current = key
    point(key)
    v.scrollToIndex(i, { align: 'center' })
  }
  useLayoutEffect(() => {
    // The cinema toolbar sits at the top. Audio controls sit at the bottom.
    const box = panel.current!
    const surface = box.parentElement!
    function layout() {
      const trigger = [...document.querySelectorAll<HTMLElement>('.queue-trigger')].find(
        (b) => b.offsetWidth
      )
      const area = surface.getBoundingClientRect()
      const rect = trigger?.getBoundingClientRect()
      const w = surface.clientWidth
      const h = surface.clientHeight
      const right = rect ? rect.right - area.left : w - 12
      const above = rect ? rect.top - area.top - 12 : h - 12
      const below = rect ? rect.bottom - area.top + 12 : 12
      const down = h - below > above
      const edge = Math.max(12, down ? below : h - above)
      const space = h - edge - 12
      const inset = space < 230 ? 12 : edge
      box.style.left = Math.max(12, Math.min(w - box.offsetWidth - 12, right - box.offsetWidth)) + 'px'
      box.style.top = down ? inset + 'px' : 'auto'
      box.style.bottom = down ? 'auto' : inset + 'px'
      box.style.maxHeight = Math.max(0, h - inset - 12) + 'px'
      box.dataset.anchor = down ? 'above' : 'below'
    }
    layout()
    const observer = new ResizeObserver(layout)
    observer.observe(surface)
    for (const button of document.querySelectorAll('.queue-trigger')) observer.observe(button)
    list.current?.focus({ preventScroll: true })
    if (now >= 0) v.scrollToIndex(now, { align: 'center' })
    return () => observer.disconnect()
  }, [!!tracks[queue[now]?.id]?.video])
  function match(back = false) {
    const next = matchIndex(matches, index, back)
    if (next !== undefined) focusRow(next)
  }
  function move(group: string[], to: string) {
    const ids = moveRows(keys, group, to)
    if (ids === keys) return
    send({ type: 'reorder', ids })
    select(group)
    point(group[0])
    anchor.current = group[0]
    v.scrollToIndex(ids.indexOf(group[0]), { align: 'auto' })
  }
  function remove(ids: string[]) {
    if (!ids.length) return
    send({ type: 'unqueue', ids })
    select([])
    const removed = new Set(ids)
    const rest = keys.filter((k) => !removed.has(k))
    point(rest[Math.min(Math.max(index, 0), rest.length - 1)] || '')
  }
  const invert = () => {
    const set = new Set(visibleSelection)
    select(keys.filter(key=>!set.has(key)))
  }
  const close = () => open('')
  const title = cn('播放队列', 'Queue')
  return (
    <div
      className="backdrop queue-screen"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <section
        className="queue-panel"
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        onKeyDown={(e) => {
          if (e.ctrlKey && e.key.toLowerCase() === 'f') {
            e.preventDefault()
            search.current?.focus()
            search.current?.select()
          }
          if (e.key === 'Escape' && query) {
            e.stopPropagation()
            find('')
          }
        }}
      >
        <div className="row queue-heading">
          <h2>{title}</h2>
          <span className="muted">{keys.length}</span>
          <span className="grow" />
          <Btn title={cn('反选队列', 'Invert selection')} disabled={!keys.length} click={invert}>
            <ListChecks />
          </Btn>
          <Btn
            title={cn('队列另存为歌单', 'Save queue as playlist')}
            disabled={!keys.length}
            click={() => open('saveQueue')}
          >
            <ListPlus />
          </Btn>
          <Btn
            title={cn('定位当前曲目', 'Locate current track')}
            disabled={now < 0}
            click={() => {
              focusRow(now)
              list.current?.focus()
            }}
          >
            <Icon name="locatePlaying" />
          </Btn>
          <Btn title={cn('打开完整队列', 'Open full queue')} click={expand}>
            <Icon name="expandQueue" />
          </Btn>
          <Btn title={cn('关闭队列', 'Close queue')} click={close}>
            <Icon name="close" />
          </Btn>
        </div>
        <div className="row queue-bar">
          <div className="filter">
            <Icon name="search" />
            <input
              placeholder={cn('查找队列', 'Find in queue')}
              aria-label={cn('查找队列', 'Find in queue')}
              ref={search}
              value={query}
              onChange={(e) => find(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                  e.preventDefault()
                  match(e.shiftKey)
                }
              }}
            />
            {needle && (
              <>
                <small aria-live="polite">
                  {matches.indexOf(index) + 1}/{matches.length}
                </small>
                <Btn
                  title={cn('下一个匹配项', 'Next match')}
                  disabled={!matches.length}
                  click={() => match()}
                >
                  <Icon name="down" />
                </Btn>
              </>
            )}
          </div>
          <Btn
            title={cn('队列去重', 'Deduplicate queue')}
            disabled={keys.length < 2}
            click={() => send({ type: 'dedupe' })}
          >
            <Icon name="deduplicate" />
          </Btn>
          <Btn
            title={cn('队列倒序', 'Reverse queue')}
            disabled={keys.length < 2}
            click={() => send({ type: 'reverse' })}
          >
            <Icon name="reverse" />
          </Btn>
          <Btn
            title={cn('撤销队列修改', 'Undo queue change')}
            disabled={!s.canUndo}
            click={() => send({ type: 'undo' })}
          >
            <Icon name="undoOrder" />
          </Btn>
          <Btn
            title={cn('清空队列', 'Clear queue')}
            disabled={!keys.length}
            click={() => {
              select([])
              send({ type: 'clear' })
            }}
          >
            <Icon name="clear" />
          </Btn>
        </div>
        <div
          className="queue-list scroll"
          ref={list}
          tabIndex={0}
          role="listbox"
          aria-label={title}
          aria-multiselectable="true"
          aria-activedescendant={index >= 0 ? 'queue-row-' + index : undefined}
          onKeyDown={(e) => {
            if (e.target !== e.currentTarget) return
            if (e.key === 'Enter' && index >= 0) send({ type: 'select', id: cursor })
            else if (e.key === 'Delete') remove(visibleSelection)
            else if (e.key === 'Home' || e.key === 'End')
              focusRow(e.key === 'Home' ? 0 : keys.length - 1, e.shiftKey)
            else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'i') invert()
            else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') select(keys)
            else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              const d = e.key === 'ArrowDown' ? 1 : -1
              if (e.altKey && visibleSelection.length) {
                const edge = keys.indexOf(
                  d < 0 ? visibleSelection[0] : visibleSelection[visibleSelection.length - 1]
                )
                if (keys[edge + d]) move(visibleSelection, keys[edge + d])
              } else focusRow(Math.min(keys.length - 1, Math.max(0, index + d)), e.shiftKey)
            } else return
            e.preventDefault()
            e.stopPropagation()
          }}
        >
          {!keys.length && (
            <div className="queue-empty">
              <Icon name="queue" />
              {cn('播放队列为空', 'Queue is empty')}
            </div>
          )}
          <div style={{ height: v.getTotalSize(), position: 'relative' }}>
            {v.getVirtualItems().map(({ index: i, start, size }) => {
              const { key, id } = queue[i],
                track = tracks[id]
              if (!track) return null
              const on = key === current,
                picked = visibleSelection.includes(key),
                favorite = liked.has(id)
              return (
                <div
                  key={key}
                  role="option"
                  id={'queue-row-' + i}
                  aria-selected={picked}
                  aria-current={on}
                  className={
                    'queue-entry item' +
                    (picked ? ' selected' : '') +
                    (on ? ' current' : '') +
                    (target === key ? ' drop-here' : '')
                  }
                  style={{ transform: 'translateY(' + start + 'px)', height: size }}
                  draggable
                  onClick={(e) => {
                    if ((e.target as Element).closest('button')) return
                    select(
                      selectRows(
                        keys,
                        key,
                        anchor.current,
                        visibleSelection,
                        e.shiftKey,
                        e.ctrlKey || e.metaKey
                      )
                    )
                    if (!e.shiftKey) anchor.current = key
                    point(key)
                    list.current?.focus({ preventScroll: true })
                  }}
                  onDoubleClick={(e) => {
                    if (!(e.target as Element).closest('button')) send({ type: 'select', id: key })
                  }}
                  onDragStart={(e) => {
                    dragging.current = picked ? visibleSelection : [key]
                    e.dataTransfer.effectAllowed = 'move'
                    e.dataTransfer.setData('text/plain', track.title)
                  }}
                  onDragOver={(e) => {
                    if (!dragging.current.length) return
                    e.preventDefault()
                    over(key)
                  }}
                  onDragEnd={() => {
                    dragging.current = []
                    over('')
                  }}
                  onDrop={(e) => {
                    if (!dragging.current.length) return
                    e.preventDefault()
                    e.stopPropagation()
                    move(dragging.current, key)
                    dragging.current = []
                    over('')
                  }}
                >
                  <button
                    className="number"
                    aria-label={cn('播放 ', 'Play ') + track.title}
                    onClick={() => send({ type: 'select', id: key })}
                  >
                    {on ? <PlayingMark playing={s.playing} /> : <span>{i + 1}</span>}
                    <Icon name="play" cls="hoverPlay" />
                  </button>
                  <img
                    src={track.cover || fallback}
                    alt=""
                    draggable={false}
                    onError={(e) => {
                      if (e.currentTarget.src !== fallback) e.currentTarget.src = fallback
                    }}
                  />
                  <div className="queue-text">
                    <strong data-tip={track.title}>{track.title}</strong>
                    <PlayCount value={track.plays ?? track.videoPlays} video={track.video} en={en} />
                    <div>
                      <TrackBadges track={track} quality={on ? s.actualQuality : undefined} en={en} />
                      <small>{track.artist || track.album}</small>
                    </div>
                  </div>
                  <Btn
                    title={favorite ? cn('取消收藏', 'Unlike') : cn('收藏', 'Favorite')}
                    click={() => send({ type: 'like', ids: [id] })}
                  >
                    <Icon name={favorite ? 'favorited' : 'favorite'} cls={favorite ? 'on' : ''} />
                  </Btn>
                  <small className="queue-length">{duration(track.duration)}</small>
                  <Btn
                    title={cn('移出队列', 'Remove from queue')}
                    cls="queue-remove"
                    click={() => remove([key])}
                  >
                    <Icon name="listRemove" />
                  </Btn>
                </div>
              )
            })}
          </div>
        </div>
        <div className="row queue-foot">
          {visibleSelection.length ? (
            <>
              {cn('已选 ', 'Selected ') + visibleSelection.length}
              <div className="grow" />
              <button className="pill" onClick={() => select([])}>
                <Icon name="clearSelection" />
                {cn('取消选择', 'Deselect')}
              </button>
              <button className="pill" onClick={() => remove(visibleSelection)}>
                <Icon name="listRemove" />
                {cn('移出队列', 'Remove')}
              </button>
            </>
          ) : (
            <>
              <span>
                {cn('总时长', 'Duration')} · {duration(total)}
              </span>
              <span className="grow" />
              <span>{cn('双击播放，拖动排序', 'Double-click to play · Drag to reorder')}</span>
            </>
          )}
        </div>
      </section>
    </div>
  )
}
