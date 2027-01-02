import { ListViewport } from '../../ui/ListViewport'
import { memo, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { defaultRangeExtractor, useVirtualizer, type Range } from '@tanstack/react-virtual'
import type { Shared } from '../../lib/appContract'
import { Check, ChevronRight, GripVertical, ListMusic } from 'lucide-react'
import { active, duration, trackByline } from '../../../../shared/model'
import { tileCover } from '../../../../shared/picture'
import { Icon, Segments } from '../../ui/Controls'
import { Cover } from '../../ui/Cover'
import { ClearField, useSearchHint } from '../../ui/Inputs'
import { Reveal } from '../../ui/Disclosure'
import { PageTabs } from '../../ui/PageTabs'
import { QueueNow } from './QueueNow'
import { choice, recall, remember as record } from '../../ui/browseMemory'
import { readMarked, rememberQuery, saveMarked, wallKey } from './wallMemory'
import { useWallIndexPosition, useWallIndexViewport } from './useWallIndexPosition'
import { useWallReorder } from './useWallReorder'
import { wallDirectory, type WallPath } from './wallLayout'

const suites = ['grid', 'bravais', 'poster', 'radio']
const layoutArt = ['wallGrid', 'wallBravais', 'wallPoster', 'wallRadio'] as const
const tabs = ['queue', 'tracks', 'folders']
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
const indexKey = (tab: number, source: string) => wallKey(source) + '.index.' + tabs[tab]
const emptySelection: Selection = { text: '', marked: [] }

export const WallIndex = memo(function WallIndex({ s, send, en, collection, remember, cancelReorder, close }: Props) {
  const [tab, select] = useState(() => tabs.indexOf(choice('tab', 'wall.index', tabs, tabs[0])))
  const [path, enter] = useState<WallPath>([])
  const [trail, nameFolders] = useState<string[]>([])
  const source = tab === 2 ? 'local' : tab === 1 ? collection : ''
  const scope = indexKey(tab, source)
  const [selections, setSelections] = useState(() => new Map<string, Selection>())
  const restored = useMemo(() => {
    if (!remember || tab === 2) return emptySelection
    const text = recall('text', scope) ?? ''
    return { text, marked: readMarked(scope + (text ? '.result' : '')) }
  }, [scope, remember, tab])
  const { text, marked } = selections.get(scope) ?? restored
  function update(next: Selection, key = scope) {
    if (remember && (tab !== 2 || key !== scope)) {
      if (next.text !== text || key !== scope) {
        rememberQuery(key, next.text)
        saveMarked(key, [])
        saveMarked(key + '.result', [])
      }
      saveMarked(key + (next.text ? '.result' : ''), next.marked)
    }
    setSelections(old => {
      const views = new Map(remember ? old : undefined)
      views.delete(key)
      views.set(key, next)
      if (views.size > 32) views.delete(views.keys().next().value!)
      return views
    })
  }
  const queue = !source
  const view = useRef<HTMLDivElement>(null)
  const viewport = useWallIndexViewport(view)
  const { compact, rowHeight, gap } = viewport
  const [locate, requestLocate] = useState(0)
  const now = active(s)
  const cn = (zh: string, english: string) => en ? english : zh
  const input = useRef<HTMLInputElement>(null)
  const hint = useSearchHint(input, cn('歌名、歌手、专辑或目录','Song, artist, album or folder'),
    cn('查找索引','Filter index'), cn('搜索','Find'))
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
  // 密度变化时虚拟列表先按旧偏移计算新行，再恢复锚点。期间只额外保留持有键盘焦点的那一行。
  const [focused, setFocused] = useState<{ key: string; index: number }>()
  const rangeExtractor = useMemo(() => {
    if (!focused) return defaultRangeExtractor
    const pinned = entries[focused.index]?.key === focused.key ? focused.index : entries.findIndex(row => row.key === focused.key)
    if (pinned < 0) return defaultRangeExtractor
    return (range: Range) => {
      const rows = defaultRangeExtractor(range)
      if (pinned < rows[0]) rows.unshift(pinned)
      else if (pinned > rows[rows.length - 1]) rows.push(pinned)
      return rows
    }
  }, [entries, focused])
  const virtual = useVirtualizer({
    count: entries.length, getScrollElement: () => view.current, estimateSize: () => rowHeight - gap,
    gap, paddingEnd: gap, overscan: 4, rangeExtractor
  })
  const selected = useMemo(() => new Set(marked), [marked])
  const chosen = useMemo(() => entries.filter(item => selected.has(item.key)).map(item => item.id), [entries,selected])
  useLayoutEffect(() => {
    if (!remember) setSelections(old => old.size ? new Map() : old)
  }, [remember, scope])
  const { scrolled, moved, reveal, holdPosition } = useWallIndexPosition({
    view, entries, scope, path, tab, query, current: s.current, viewport, locate, remember
  })
  const sortable = tab === 0 && !query
  function move(key: string, anchor: string, after: boolean, version?: number, origin?: number) {
    if (sortable && anchor !== key && s.queueView?.version === version) {
      moved(key, anchor, after, origin)
      send({ type: 'queueEdit', action: after ? 'after' : 'before', version, keys: [key], anchor })
    }
  }
  const reorder = useWallReorder({
    view, cancel: cancelReorder, enabled: sortable, entries, version: s.queueView?.version, viewport, holdPosition, move
  })
  function changeFolder(dir: WallPath, label?: string) {
    update({ text, marked: [] })
    enter(dir)
    nameFolders(old => label ? [...old, label] : old.slice(0, dir.length))
    view.current?.focus()
  }
  const back = cn('返回目录','Back to folders')
  const closeLabel = cn('关闭索引','Close index')
  const insertLabel = cn('下一首播放','Play next') + ' · ' + chosen.length
  const locateLabel = cn('定位当前曲目', 'Locate current track')
  function changeTab(i: number) {
    if (i === tab) return
    if (tab === 2) update(emptySelection)
    record('tab', 'wall.index', tabs[i])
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
          update(emptySelection, indexKey(0, ''))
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
      <ClearField ref={input} searchIcon="search" {...hint} value={text}
        change={value => update({ text: value, marked: [] })}
        clearLabel={cn('清空搜索','Clear search')} />
    </div>
    <Reveal className="wall-path-action">{path.length > 0 &&
      <button className="btn wall-parent" aria-label={back} data-tip={back + ' · ' + trail.join(' / ')}
        onClick={() => changeFolder(path.slice(0,-1))}>
        <Icon name="back" /><span>{trail.join(' / ')}</span>
      </button>}</Reveal>
    {/* 放不下两行和回顶键时改为侧向避让，保证相邻的放置目标都能完整显示。 */}
    <ListViewport en={en} className="wall-entries scroll" ref={view} tabIndex={0} role="group" aria-label={cn('索引条目','Index entries')}
      data-return-min-height={rowHeight * 3}
      onScroll={scrolled} data-compact={compact || undefined}
      onDragStart={e => e.preventDefault()} data-reordering={!!reorder.source}
      data-pointer-focus={reorder.source ? '' : undefined}>
      {!entries.length && <div className="wall-empty"><ListMusic />{cn('暂无匹配条目','No matching entries')}</div>}
      <div style={{ height: virtual.getTotalSize(), position: 'relative' }}>
        {virtual.getVirtualItems().map(({ index, start, size }) => {
          const { key, folder, label, id } = entries[index]
          const track = s.tracks[id]
          const active = queue && key === s.current
          return <button className="wall-entry" key={key} data-tip={label} aria-label={label} style={{ top: start, height: size }}
            data-placement={reorder.landing?.key === key ? reorder.landing.side : undefined}
            data-moving={reorder.source?.key === key || undefined} data-key={key} aria-current={active || undefined}
            aria-pressed={tab > 0 && !folder ? selected.has(key) : undefined} draggable={sortable}
            onFocus={() => setFocused({ key, index })} onBlur={() => setFocused(undefined)}
            onPointerDown={e => reorder.press(e, index)}
            onKeyDown={e => {
              const delta = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
              if (!delta || !entries[index + delta]) return
              e.preventDefault()
              e.stopPropagation()
              if (sortable && e.altKey) {
                move(key, entries[index + delta].key, delta > 0, s.queueView?.version)
              } else {
                const next = entries[index + delta].key
                reveal(index + delta)
                requestAnimationFrame(() => view.current?.querySelector<HTMLButtonElement>('[data-key="'+CSS.escape(next)+'"]')?.focus({ preventScroll: true }))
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
    </ListViewport>
    <Reveal mode="overlay" className="wall-drag-preview">{reorder.source &&
      <div aria-hidden>
        <Cover src={tileCover(s.tracks[reorder.source.id]?.cover)} paused={false} tilt={false} reduce />
        <span>{reorder.source.label}</span>
      </div>}</Reveal>
    <Reveal className="wall-sort-note">{sortable && <small>{cn('拖动排序，或按 Alt + ↑ / ↓','Drag or use Alt + ↑ / ↓ to reorder')}</small>}</Reveal>
    <Reveal className="wall-insert-action">{!!chosen.length && <button className="btn primary wall-insert"
      aria-label={insertLabel} data-tip={insertLabel} onClick={() => {
      send({ type: 'insert', ids: chosen })
      update({ text, marked: [] })
      view.current?.focus()
    }}><Icon name="playNext" /><span>{insertLabel}</span></button>}</Reveal>
  </div>
})
