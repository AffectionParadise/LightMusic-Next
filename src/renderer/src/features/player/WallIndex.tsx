import { memo, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import type { Shared } from '../../App'
import { Check, ChevronRight, GripVertical, ListMusic } from 'lucide-react'
import { trackByline } from '../../../../shared/model'
import { tileCover } from '../../../../shared/picture'
import { Icon, Segments } from '../../ui/Controls'
import { Cover } from '../../ui/Cover'
import { ClearField } from '../../ui/Inputs'
import { Reveal } from '../../ui/Disclosure'
import { wallDirectory, type WallPath } from './wallLayout'

const suites = ['grid', 'bravais', 'poster', 'radio']
const layoutArt = ['wallGrid', 'wallBravais', 'wallPoster', 'wallRadio'] as const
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

type Props = Pick<Shared, 's' | 'send' | 'en'> & { collection: string; close: () => void }
type Item = { id: string; key: string; label: string; folder?: WallPath }

export const WallIndex = memo(function WallIndex({ s, send, en, collection, close }: Props) {
  const [tab, select] = useState(0)
  const [path, enter] = useState<WallPath>([])
  const [trail, nameFolders] = useState<string[]>([])
  const [text, filter] = useState('')
  const [marked, mark] = useState<string[]>([])
  const source = tab === 2 ? 'local' : tab === 1 ? collection : ''
  const queue = !source
  const view = useRef<HTMLDivElement>(null)
  const pressed = useRef<{ key: string; label: string; version?: number } | null>(null)
  const drag = useRef<{ key: string; version?: number } | null>(null)
  const [landing, point] = useState('')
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
    count: entries.length, getScrollElement: () => view.current, estimateSize: () => 52, overscan: 4
  })
  const selected = useMemo(() => new Set(marked), [marked])
  const chosen = useMemo(() => entries.filter(item => selected.has(item.key)).map(item => item.id), [entries,selected])
  useLayoutEffect(() => {
    view.current?.scrollTo(0, 0)
    pressed.current = null
    drag.current = null
    point('')
    mark([])
  }, [query, source, tab, path])
  const sortable = tab === 0 && !query
  function move(key: string, anchor: string, after: boolean, version?: number) {
    if (sortable && anchor !== key && s.queueView?.version === version)
      send({ type: 'queueEdit', action: after ? 'after' : 'before', version, keys: [key], anchor })
  }
  function changeFolder(dir: WallPath, label?: string) {
    enter(dir)
    nameFolders(old => label ? [...old, label] : old.slice(0, dir.length))
    view.current?.focus()
  }
  const back = cn('返回目录','Back to folders')
  const closeLabel = cn('关闭索引','Close index')
  return <div className="wall-index">
    <div className="wall-index-head">
      <Icon name="wallIndex" size={18} />
      <strong>{cn('索引','Index')}</strong>
      <small>{entries.length}</small>
      <button className="btn" aria-label={closeLabel} data-tip={closeLabel} onClick={close}>
        <Icon name="close" />
      </button>
    </div>
    <Segments label={cn('索引','Index')} value={tab} items={en ? ['Queue','Tracks','Folders'] : ['队列','歌曲','目录']}
      change={i => { select(i); enter([]); nameFolders([]); filter('') }} />
    <ClearField searchIcon="search" aria-label={cn('查找索引','Filter index')} value={text} change={filter}
      placeholder={cn('歌名、歌手、专辑或目录','Song, artist, album or folder')} clearLabel={cn('清空搜索','Clear search')} />
    <Reveal>{path.length > 0 &&
      <button className="btn wall-parent" aria-label={back} data-tip={back + ' · ' + trail.join(' / ')}
        onClick={() => changeFolder(path.slice(0,-1))}>
        <Icon name="back" /><span>{trail.join(' / ')}</span>
      </button>}</Reveal>
    <div className="wall-entries scroll" ref={view} tabIndex={0} role="group" aria-label={cn('索引条目','Index entries')}>
      {!entries.length && <div className="wall-empty"><ListMusic />{cn('暂无匹配条目','No matching entries')}</div>}
      <div style={{ height: virtual.getTotalSize(), position: 'relative' }}>
        {virtual.getVirtualItems().map(({ index, start, size }) => {
          const { key, folder, label, id } = entries[index]
          const track = s.tracks[id]
          const active = queue && key === s.current
          return <button className="wall-entry" key={key} data-tip={label} aria-label={label} style={{ top: start, height: size - 2 }}
            data-landing={landing === key} data-key={key} aria-current={active || undefined}
            aria-pressed={tab > 0 && !folder ? selected.has(key) : undefined} draggable={sortable}
            onMouseDown={e => {
              // A recycled row may move under the pointer before dragstart.
              // Keep the pressed occurrence, never the new occupant of its slot.
              pressed.current = sortable && e.button === 0 ? { key, label, version: s.queueView?.version } : null
            }}
            onMouseUp={() => { pressed.current = null }}
            onDragStart={e => {
              const origin = pressed.current
              pressed.current = null
              if (!sortable || !origin || origin.version !== s.queueView?.version) {
                e.preventDefault()
                return
              }
              drag.current = origin
              e.dataTransfer.effectAllowed = 'move'
              e.dataTransfer.setData('text/plain', origin.label)
            }}
            onDragOver={e => {
              if (!sortable || !drag.current) return
              e.preventDefault()
              point(key)
            }}
            onDragEnd={() => { point(''); drag.current = null }}
            onDrop={e => {
              const item = drag.current
              if (!item) return
              e.preventDefault()
              e.stopPropagation()
              const rect = e.currentTarget.getBoundingClientRect()
              move(item.key, key, e.clientY > rect.top + rect.height / 2, item.version)
              point('')
              drag.current = null
            }}
            onKeyDown={e => {
              const delta = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
              if (!delta || !entries[index + delta]) return
              e.preventDefault()
              e.stopPropagation()
              if (sortable && e.altKey) move(key, entries[index + delta].key, delta > 0, s.queueView?.version)
              else {
                const next = entries[index + delta].key
                virtual.scrollToIndex(index + delta, { align: 'auto' })
                requestAnimationFrame(() => view.current?.querySelector<HTMLButtonElement>('[data-key="'+CSS.escape(next)+'"]')?.focus())
              }
            }}
            onClick={() => {
              if (folder) changeFolder(folder, label)
              else if (!tab) send(active ? { type: 'toggle' } : { type: 'select', id: key })
              else mark(old => old.includes(key) ? old.filter(x => x !== key) : [...old,key])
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
              {sortable && <GripVertical size={16} aria-hidden />}
            </>}
          </button>
        })}
      </div>
    </div>
    <Reveal>{sortable && <small>{cn('拖动排序，或按 Alt + ↑ / ↓','Drag or use Alt + ↑ / ↓ to reorder')}</small>}</Reveal>
    <Reveal>{!!chosen.length && <button className="btn primary wall-insert" onClick={() => {
      send({ type: 'insert', ids: chosen })
      mark([])
      view.current?.focus()
    }}><Icon name="playNext" />{cn('下一首播放','Play next')} · {chosen.length}</button>}</Reveal>
  </div>
})
