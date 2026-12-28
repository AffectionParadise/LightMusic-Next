import type { Shared } from '../../lib/appContract'
import { useRef, useState, useMemo, useLayoutEffect } from 'react'
import { miniQueueOrder, miniQueueSearch } from './miniQueueSearch'
import { queuePositions } from '../../../../core/queue'
import { Music2, AudioLines } from 'lucide-react'
import { Icon } from '../../ui/Controls'
import { ListViewport } from '../../ui/ListViewport'
import { compositionKey } from '../../../../shared/keys'
import fallback from '../../../../../resources/icon/brand/cover.svg'
import { TrackLinks } from '../tracks/TrackLinks'
import { QualityBadge } from '../tracks/TrackBadges'
import { duration } from '../../../../shared/model'
import { iconHint } from '../../ui/Tooltip'
import { ClearField } from '../../ui/Inputs'
import { Reveal } from '../../ui/Disclosure'

export function MiniQueue({ s, send, en }: Shared) {
  const list = useRef<HTMLDivElement>(null)
  const field = useRef<HTMLDivElement>(null)
  const composing = useRef(false)
  const [value, edit] = useState('')
  const [query, filter] = useState('')
  const [top, scroll] = useState(0)
  type Target = { key: string; pin?: boolean }
  const focused = useRef<Target | null>(null)
  const [target, focusRow] = useState<Target | null>(null)
  const order = useMemo(() => miniQueueOrder(s.queue, s.current, s.queueView?.upcoming),
    [s.queue, s.current, s.queueView?.upcoming])
  const search = useMemo(() => miniQueueSearch(order, s.tracks), [order, s.tracks])
  const queue = useMemo(() => search(query), [search, query])
  const numberWidth = Math.max(4, String(order.keys.length).length) + 'ch'
  const first = Math.max(0, Math.min(queue.length - 1, Math.floor(top / 44)) - 4)
  const focusSearch = () => field.current?.querySelector('input')?.focus({ preventScroll: true })
  const change = (text: string) => {
    edit(text)
    if (!composing.current) filter(text)
  }
  function play(key: string) {
    // 退场中的图层可能在卸载前重开，不能沿用过期筛选。
    focused.current = null
    change('')
    send({ type: 'select', id: key })
    send({ type: 'miniMenu', panel: null })
  }
  const previous = useRef({ current: s.current, query })
  useLayoutEffect(() => {
    const box = list.current
    if (!box) return
    const before = previous.current
    previous.current = { current: s.current, query }
    if (focused.current && (box.contains(document.activeElement) || document.activeElement === document.body)) {
      // 优先级变化或交接可能将焦点项移出虚拟切片。
      focusRow(focused.current)
    } else if (before.query !== query || (before.current !== s.current && queue[0]?.key === s.current)) {
      box.scrollTop = 0
    }
    scroll(box.scrollTop)
  }, [queue, query, s.current])
  useLayoutEffect(() => {
    const box = list.current
    if (!target || !box) return
    const row = queuePositions(queue).get(target.key) ?? -1
    const button = box.querySelector<HTMLButtonElement>('[data-row="' + row + '"]')
    if (row >= 0 && !button) {
      box.scrollTop = row * 44
      scroll(box.scrollTop)
      return
    }
    if (button) {
      const pin = target.pin && button.closest('.mini-queue-row')?.querySelector<HTMLButtonElement>('.mini-pin')
      const control = pin || button
      control.focus({ preventScroll: true })
      control.scrollIntoView({ block: 'nearest', behavior: 'instant' })
    } else focusSearch()
    focusRow(null)
  }, [target, first, queue])
  if (!s.queue.length)
    return (
      <div className="mini-empty">
        <Music2 />
        {en ? 'Queue is empty' : '队列还是空的'}
        <button onClick={() => send({ type: 'main' })}><Icon name="mainWindow" size={15} cls="action-symbol" />{en ? 'Browse music' : '去主窗口选歌'}</button>
      </div>
    )
  const results = (
    <ListViewport en={en}
      className="mini-list"
      ref={list}
      onScroll={(e) => scroll(e.currentTarget.scrollTop)}
      onFocusCapture={(e) => {
        if (!e.target.matches('[data-entry],.mini-pin')) {
          focused.current = null
          return
        }
        const row = e.target.closest('.mini-queue-row')?.querySelector<HTMLButtonElement>('[data-entry]')
        focused.current = row?.dataset.entry ? { key: row.dataset.entry, pin: e.target.matches('.mini-pin') } : null
      }}
      onBlurCapture={(e) => {
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) focused.current = null
      }}
      onKeyDown={(e) => {
        if (compositionKey(e.nativeEvent) || e.metaKey || e.ctrlKey || e.altKey) return
        const current = Number((e.target as HTMLElement).closest('button')?.dataset.row)
        if (!Number.isInteger(current)) return
        const next = (
          { ArrowUp: current - 1, ArrowDown: current + 1, Home: 0, End: queue.length - 1 } as Record<
            string,
            number
          >
        )[e.key]
        if (next === undefined) return
        e.preventDefault()
        e.stopPropagation()
        if (next < 0) focusSearch()
        else if (queue[next]) focusRow({ key: queue[next].key })
      }}
    >
      <div style={{ height: queue.length * 44, paddingTop: first * 44 }}>
        {queue.slice(first, first + 16).map((entry, i) => {
          const track = s.tracks[entry.id],
            current = entry.key === s.current
          const pinned = s.queueView?.pins.includes(entry.key)
          return (
            <div className="mini-queue-row" key={entry.key}>
            <div className="mini-entry">
            <button
              data-row={first + i}
              data-entry={entry.key}
              aria-label={[track?.title, track?.artist].filter(Boolean).join(' · ')}
              aria-current={current ? 'true' : undefined}
              onClick={() => play(entry.key)}
            />
              <small style={{ width: numberWidth }}>{current ? <AudioLines size={15} /> : (order.row(entry.key) ?? first + i) + 1}</small>
              <img
                src={track?.cover || fallback}
                alt=""
                onError={(e) => {
                  e.currentTarget.src = fallback
                }}
              />
              <span>
                <strong>{track?.title}</strong>
                <small className="credit-line">
                  {entry.key===s.queueView?.next ? (en?'Next · ':'下一首 · ') : ''}
                  {track && <TrackLinks track={track} en={en} only="artists" navigate={(_, slot) =>
                    send({ type: 'trackCredit', session: s.session, id: entry.id, entry: entry.key, slot })} />}
                </small>
              </span>
              {track && (
                <QualityBadge track={track} quality={current ? s.actualQuality : undefined} en={en} />
              )}
              <time>{duration(track?.duration || 0)}</time>
            </div>
            {!current&&<button className="mini-pin" aria-pressed={pinned}
              {...iconHint(pinned?(en?'Release priority':'取消优先'):(en?'Play next':'下一首播放'))}
              onClick={()=>send({type:'queueEdit',action:pinned?'release':'next',keys:[entry.key],version:s.queueView?.version})}>
              {pinned?<Icon name="releasePriority" size={15} />:<Icon name="queueMoveNext" size={15} />}
            </button>}
            </div>
          )
        })}
      </div>
    </ListViewport>
  )
  const label = en ? 'Find in queue' : '查找队列'
  return (
    <div
      className="mini-queue-pane"
      onKeyDownCapture={(e) => {
        if (compositionKey(e.nativeEvent) || composing.current) e.stopPropagation()
      }}
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || compositionKey(e.nativeEvent) || !value) return
        e.stopPropagation()
        e.preventDefault()
        change('')
        focusSearch()
      }}
    >
      <div className="mini-queue-find" ref={field}>
        <ClearField
          searchIcon="search"
          aria-label={label}
          placeholder={label}
          value={value}
          change={change}
          clearLabel={en ? 'Clear search' : '清除查找'}
          maxLength={256}
          autoComplete="off"
          onCompositionStart={() => { composing.current = true }}
          onCompositionEnd={(e) => {
            composing.current = false
            change(e.currentTarget.value)
          }}
          onKeyDown={(e) => {
            if (compositionKey(e.nativeEvent) || composing.current || e.ctrlKey || e.metaKey || e.altKey) return
            if (!['Enter', 'ArrowDown', 'ArrowUp'].includes(e.key)) return
            e.preventDefault()
            e.stopPropagation()
            const entry = queue[e.key === 'ArrowUp' ? queue.length - 1 : 0]
            if (!entry) return
            if (e.key === 'Enter') {
              if (query.trim() && !e.repeat) play(entry.key)
            } else focusRow({ key: entry.key })
          }}
        />
        <small role="status" aria-atomic="true">{queue.length} / {s.queue.length}</small>
      </div>
      <div className="mini-queue-results">
        {results}
        <Reveal mode="details">
          {!queue.length && <p role="status">{en ? 'No matching tracks' : '没有匹配的歌曲'}</p>}
        </Reveal>
      </div>
    </div>
  )
}
