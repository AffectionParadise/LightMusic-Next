import { memo, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import type { Shared } from '../../App'
import { Check, ChevronRight, GripVertical, ListMusic } from 'lucide-react'
import { active, duration, trackByline } from '../../../../shared/model'
import { tileCover } from '../../../../shared/picture'
import { Icon, Segments } from '../../ui/Controls'
import { Cover } from '../../ui/Cover'
import { ClearField } from '../../ui/Inputs'
import { Reveal } from '../../ui/Disclosure'
import { PageTabs } from '../../ui/PageTabs'
import { QueueNow } from './QueueNow'
import { useWallReorder } from './useWallReorder'
import { wallDirectory, type WallPath } from './wallLayout'

const suites = ['grid', 'bravais', 'poster', 'radio']
const layoutArt = ['wallGrid', 'wallBravais', 'wallPoster', 'wallRadio'] as const
const tabs = ['queue', 'tracks', 'folders']
const rowHeight = 52
export function WallChoice({ en, value, change, illustrated }: {
  illustrated?: boolean
  en: boolean
  value: string
  change: (key: string) => void
}) {
  return <Segments className="wall-choice" label={en ? 'Cover layout' : '封面墙布局'}
    icons={illustrated ? layoutArt.map(name => <Icon key={name} name={name} size={16} />) : undefined}
    items={en ? ['Grid', 'Bravais', 'Poster', 'Radio'] : ['网格', '布拉维', '海报', '电台']}
    value={suites.indexOf(value)} change={i => change(suites[i])} />
}

type Props = Pick<Shared, 's' | 'send' | 'en'> & {
  collection: string
  remember: boolean
  cancelReorder: RefObject<(() => boolean) | null>
  close: () => void
}
type Item = { id: string; key: string; label: string; folder?: WallPath }
type Selection = { text: string; marked: string[] }
type Offset = { top?: number; result?: { query: string; top: number } }
const emptySelection: Selection = { text: '', marked: [] }

export const WallIndex = memo(function WallIndex({ s, send, en, collection, remember, cancelReorder, close }: Props) {
  const [tab, select] = useState(0)
  const [path, enter] = useState<WallPath>([])
  const [trail, nameFolders] = useState<string[]>([])
  const source = tab === 2 ? 'local' : tab === 1 ? collection : ''
  const scope = JSON.stringify([tab, source])
  const [selections, setSelections] = useState(() => new Map<string, Selection>())
  const { text, marked } = selections.get(scope) ?? emptySelection
  function update(next: Selection, key = scope) {
    setSelections(old => {
      const views = new Map(remember ? old : undefined)
      views.delete(key)
      if (next.text || next.marked.length) views.set(key, next)
      if (views.size > 32) views.delete(views.keys().next().value!)
      return views
    })
  }
  const queue = !source
  const view = useRef<HTMLDivElement>(null)
  const [locate, requestLocate] = useState(0)
  const lastLocate = useRef(0)
  const offsets = useRef(new Map<string, Offset>())
  const moving = useRef<string | null>(null)
  const now = active(s)
  const cn = (zh: string, english: string) => en ? english : zh
  const query = text.normalize('NFKC').trim().toLowerCase()
  const entries = useMemo(() => {
    const terms = query.split(/\s+/)
    const rows: Item[] = []
    const dirs = new Map<string, Item>()
    const items = queue ? s.queue : s.lists.find(l => l.id === source)?.ids.map((id, i) => ({ key: i+'-'+id, id })) ?? []
    for (const { id, key } of items) {
      const t = s.tracks[id]
      if (!t || t.video || t.missing) continue
      const label = [t.title, trackByline(t)].filter(Boolean).join(' · ')
      if (query) {
        const text = [t.title, t.artist, t.album, t.filename, t.folder].join(' ').normalize('NFKC').toLowerCase()
        if (!terms.every(term => text.includes(term))) continue
      }
      if (tab === 2) {
        const dir = wallDirectory(t, path, en ? 'Other' : '其他')
        if (!dir) continue
        if (dir !== 'track') {
          dirs.set(dir.key, { id, ...dir })
          continue
        }
      }
      rows.push({ id, key, label })
    }
    return dirs.size ? Array.from(dirs.values()).sort((a,b) => a.label.localeCompare(b.label)).concat(rows) : rows
  }, [queue, s.queue, s.tracks, s.lists, source, query, tab, path, en])
  const virtual = useVirtualizer({
    count: entries.length, getScrollElement: () => view.current, estimateSize: () => rowHeight, overscan: 4
  })
  const selected = useMemo(() => new Set(marked), [marked])
  const chosen = useMemo(() => entries.filter(item => selected.has(item.key)).map(item => item.id), [entries,selected])
  const section = JSON.stringify([tab, source, path])
  const current = useMemo(() => queue ? entries.findIndex(item => item.key === s.current) : -1,
    [queue, entries, s.current])
  const previous = useRef<{ section: string; query: string; key: string } | null>(null)
  useLayoutEffect(() => {
    if (!remember) {
      offsets.current.clear()
      setSelections(old => old.size ? new Map() : old)
    }
  }, [remember, scope])
  useLayoutEffect(() => {
    const old = previous.current
    previous.current = { section, query, key: s.current }
    const locating = locate !== lastLocate.current
    lastLocate.current = locate
    const reset = !old || section !== old.section || query !== old.query
    if (reset) moving.current = null
    const offset = offsets.current.get(section)
    if (offset?.result && offset.result.query !== query) delete offset.result
    const saved = query ? offset?.result?.top : offset?.top
    const follow = !query && (old?.key !== s.current || (reset && saved === undefined))
    if (tab === 0 && current >= 0 && (locating || follow)) {
      if (locating || reset) {
        const count = Math.floor((view.current?.clientHeight ?? 0) / rowHeight)
        const top = current < count && !locating ? 0 : Math.max(0, current - Math.floor(count / 2))
        virtual.scrollToIndex(top, { align: 'start' })
      } else virtual.scrollToIndex(current, { align: 'auto' })
    } else if (reset) view.current?.scrollTo(0, saved ?? 0)
    if (moving.current) {
      const index = entries.findIndex(item => item.key === moving.current)
      moving.current = null
      if (index >= 0) virtual.scrollToIndex(index, { align: 'auto' })
    }
  }, [query, section, tab, current, locate, s.current, entries, virtual])
  const sortable = tab === 0 && !query
  function move(key: string, anchor: string, after: boolean, version?: number) {
    if (sortable && anchor !== key && s.queueView?.version === version)
      send({ type: 'queueEdit', action: after ? 'after' : 'before', version, keys: [key], anchor })
  }
  const reorder = useWallReorder({
    view, cancel: cancelReorder, enabled: sortable, entries, version: s.queueView?.version, rowHeight, move
  })
  function changeFolder(dir: WallPath, label?: string) {
    update({ text, marked: [] })
    enter(dir)
    nameFolders(old => label ? [...old, label] : old.slice(0, dir.length))
    view.current?.focus()
  }
  const back = cn('返回目录','Back to folders')
  const closeLabel = cn('关闭索引','Close index')
  const locateLabel = cn('定位当前曲目', 'Locate current track')
  function changeTab(i: number) {
    if (i === tab) return
    if (tab === 2) update(emptySelection)
    select(i)
    enter([])
    nameFolders([])
  }
  return <div className="wall-index queue-board" role="region" aria-label={cn('索引', 'Index')}>
    <div className="row queue-heading">
      <h2>{cn('索引','Index')}</h2>
      <span className="muted">{entries.length}</span>
      <span className="grow" />
      <button className="btn" aria-label={closeLabel} data-tip={closeLabel} onClick={close}>
        <Icon name="close" />
      </button>
    </div>
    {now && <QueueNow track={now} en={en} playing={s.playing} failed={!!s.error}
      strategy={cn('正在播放', 'Now playing')} credit={trackByline(now)}>
      <button className="btn" aria-label={locateLabel} data-tip={locateLabel}
        onClick={() => {
          update(emptySelection, JSON.stringify([0, '']))
          changeTab(0)
          requestLocate(n => n + 1)
        }}>
        <Icon name="locatePlaying" />
      </button>
    </QueueNow>}
    <div className="row queue-bar">
      <PageTabs className="qb-tabs" en={en} label={cn('索引视图', 'Index views')}
        items={[
          { id: tabs[0], label: cn('队列','Queue'), icon: 'queueEntries' },
          { id: tabs[1], label: cn('歌曲','Tracks'), icon: 'track' },
          { id: tabs[2], label: cn('目录','Folders'), icon: 'folder' }
        ]}
        current={tabs[tab]} onChange={id => changeTab(tabs.indexOf(id))} />
      <ClearField searchIcon="search" aria-label={cn('查找索引','Filter index')} value={text}
        change={value => update({ text: value, marked: [] })}
        placeholder={cn('歌名、歌手、专辑或目录','Song, artist, album or folder')} clearLabel={cn('清空搜索','Clear search')} />
    </div>
    <Reveal>{path.length > 0 &&
      <button className="btn wall-parent" aria-label={back} data-tip={back + ' · ' + trail.join(' / ')}
        onClick={() => changeFolder(path.slice(0,-1))}>
        <Icon name="back" /><span>{trail.join(' / ')}</span>
      </button>}</Reveal>
    <div className="wall-entries scroll" ref={view} tabIndex={0} role="group" aria-label={cn('索引条目','Index entries')}
      onScroll={e => {
        const views = offsets.current
        const offset = views.get(section) ?? {}
        const top = e.currentTarget.scrollTop
        if (query) offset.result = { query, top }
        else offset.top = top
        views.delete(section)
        views.set(section, offset)
        if (views.size > 32) views.delete(views.keys().next().value!)
      }}
      onDragStart={e => e.preventDefault()} data-reordering={!!reorder.source}
      data-pointer-focus={reorder.source ? '' : undefined}>
      {!entries.length && <div className="wall-empty"><ListMusic />{cn('暂无匹配条目','No matching entries')}</div>}
      <div style={{ height: virtual.getTotalSize(), position: 'relative' }}>
        {virtual.getVirtualItems().map(({ index, start, size }) => {
          const { key, folder, label, id } = entries[index]
          const track = s.tracks[id]
          const active = queue && key === s.current
          return <button className="wall-entry" key={key} data-tip={label} aria-label={label} style={{ top: start, height: size - 2 }}
            data-placement={reorder.landing?.key === key ? reorder.landing.side : undefined}
            data-moving={reorder.source?.key === key || undefined} data-key={key} aria-current={active || undefined}
            aria-pressed={tab > 0 && !folder ? selected.has(key) : undefined} draggable={sortable}
            onPointerDown={e => reorder.press(e, index)}
            onKeyDown={e => {
              const delta = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
              if (!delta || !entries[index + delta]) return
              e.preventDefault()
              e.stopPropagation()
              if (sortable && e.altKey) {
                moving.current = key
                move(key, entries[index + delta].key, delta > 0, s.queueView?.version)
              } else {
                const next = entries[index + delta].key
                virtual.scrollToIndex(index + delta, { align: 'auto' })
                requestAnimationFrame(() => view.current?.querySelector<HTMLButtonElement>('[data-key="'+CSS.escape(next)+'"]')?.focus())
              }
            }}
            onClick={e => {
              if (e.detail && reorder.suppress.current) return
              if (folder) changeFolder(folder, label)
              else if (!tab) send(active ? { type: 'toggle' } : { type: 'select', id: key })
              else update({ text, marked: selected.has(key) ? marked.filter(x => x !== key) : [...marked, key] })
            }}>
            {folder ? <>
              <Icon name="folder" />
              <span className="wall-entry-label">{label}</span>
              <ChevronRight size={16} aria-hidden />
            </> : <>
              {tab === 0 ? <small>{index + 1}</small> :
                <span className="wall-mark" aria-hidden><Check size={13} strokeWidth={2.6} /></span>}
              <Cover src={tileCover(track.cover)} paused={false} tilt={false} reduce />
              <span className="wall-entry-label">
                <span>{track.title}</span>
                <small>{trackByline(track)}</small>
              </span>
              {track.duration > 0 && <small className="wall-time">{duration(track.duration)}</small>}
              {sortable && <GripVertical className="wall-grip" size={16} aria-hidden />}
            </>}
          </button>
        })}
      </div>
    </div>
    <Reveal mode="overlay" className="wall-drag-preview">{reorder.source &&
      <div aria-hidden>
        <Cover src={tileCover(s.tracks[reorder.source.id]?.cover)} paused={false} tilt={false} reduce />
        <span>{reorder.source.label}</span>
      </div>}</Reveal>
    <Reveal className="wall-sort-note">{sortable && <small>{cn('拖动排序，或按 Alt + ↑ / ↓','Drag or use Alt + ↑ / ↓ to reorder')}</small>}</Reveal>
    <Reveal>{!!chosen.length && <button className="btn primary wall-insert" onClick={() => {
      send({ type: 'insert', ids: chosen })
      update({ text, marked: [] })
      view.current?.focus()
    }}><Icon name="playNext" />{cn('下一首播放','Play next')} · {chosen.length}</button>}</Reveal>
  </div>
})
