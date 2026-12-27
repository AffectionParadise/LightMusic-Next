import { memo, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import type { Shared } from '../../App'
import { Segments } from '../../ui/Controls'
import { ClearField } from '../../ui/Inputs'
import { Reveal } from '../../ui/Disclosure'
import { wallDirectory, type WallPath } from './wallLayout'

const suites = ['grid', 'bravais', 'poster', 'radio']
export function WallChoice({ en, value, change }: {
  en: boolean
  value: string
  change: (key: string) => void
}) {
  return <Segments className="wall-choice" label={en ? 'Cover layout' : '封面墙布局'}
    items={en ? ['Grid', 'Bravais', 'Poster', 'Radio'] : ['网格', '布拉维', '海报', '电台']}
    value={suites.indexOf(value)} change={i => change(suites[i])} />
}

type Props = Pick<Shared, 's' | 'send' | 'en'> & { collection: string }
type Item = { id: string; key: string; label: string; folder?: WallPath }

export const WallIndex = memo(function WallIndex({ s, send, en, collection }: Props) {
  const [tab, select] = useState(0)
  const [path, enter] = useState<WallPath>([])
  const [text, filter] = useState('')
  const [marked, mark] = useState<string[]>([])
  const source = tab === 2 ? 'local' : tab === 1 ? collection : ''
  const queue = !source
  const view = useRef<HTMLDivElement>(null)
  const drag = useRef<{ key: string; version?: number } | null>(null)
  const [landing, point] = useState('')
  const cn = (zh: string, english: string) => en ? english : zh
  const query = text.normalize('NFKC').trim().toLowerCase()
  useLayoutEffect(() => {
    view.current?.closest('.wall-index')?.querySelector<HTMLInputElement>('input')?.focus({ preventScroll:true })
  }, [])
  const entries = useMemo(() => {
    const rows: Item[] = []
    const dirs = new Map<string, Item>()
    const items = queue ? s.queue : s.lists.find(l => l.id === source)?.ids.map((id, i) => ({ key: i+'-'+id, id })) ?? []
    for (const { id, key } of items) {
      const t = s.tracks[id]
      if (!t || t.video || t.missing) continue
      const label = [t.title, t.artist].filter(Boolean).join(' · ')
      if (query && ![label, t.album, t.folder].join(' ').normalize('NFKC').toLowerCase().includes(query)) continue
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
    count: entries.length, getScrollElement: () => view.current, estimateSize: () => 38, overscan: 4
  })
  const selected = useMemo(() => new Set(marked), [marked])
  const chosen = useMemo(() => entries.filter(item => selected.has(item.key)).map(item => item.id), [entries,selected])
  useLayoutEffect(() => {
    view.current?.scrollTo(0, 0)
    drag.current = null
    point('')
    mark([])
  }, [query, source, tab, path])
  const sortable = tab === 0 && !query
  function move(key: string, anchor: string, after: boolean, version?: number) {
    if (sortable && anchor !== key && s.queueView?.version === version)
      send({ type: 'queueEdit', action: after ? 'after' : 'before', version, keys: [key], anchor })
  }
  function changeFolder(dir: WallPath) {
    enter(dir)
    view.current?.focus()
  }
  return <div className="wall-index">
    <Segments label={cn('索引','Index')} value={tab} items={en ? ['Queue','Tracks','Folders'] : ['队列','歌曲','目录']}
      change={i => { select(i); enter([]); filter('') }} />
    <ClearField aria-label={cn('查找索引','Filter index')} value={text} change={filter}
      placeholder={cn('歌名、歌手、专辑或目录','Song, artist, album or folder')} clearLabel={cn('清空搜索','Clear search')} />
    <Reveal>{path.length > 0 && <button className="btn" onClick={() => changeFolder(path.slice(0,-1))}>{cn('返回目录','Back to folders')}</button>}</Reveal>
    <div className="wall-entries scroll" ref={view} tabIndex={0} role="group" aria-label={cn('索引条目','Index entries')}>
      {!entries.length && <span>{cn('暂无匹配条目','No matching entries')}</span>}
      <div style={{ height: virtual.getTotalSize(), position: 'relative' }}>
        {virtual.getVirtualItems().map(({ index, start }) => {
          const { key, folder, label } = entries[index]
          const active = queue && key === s.current
          return <button className="wall-entry" key={key} data-tip={label} style={{ top: start }}
            data-landing={landing === key} data-key={key} aria-current={active || undefined}
            aria-pressed={tab > 0 && !folder ? selected.has(key) : undefined} draggable={sortable}
            onDragStart={e => {
              if (!sortable) return
              drag.current = { key, version: s.queueView?.version }
              e.dataTransfer.effectAllowed = 'move'
              e.dataTransfer.setData('text/plain', label)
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
              if (folder) changeFolder(folder)
              else if (!tab) send(active ? { type: 'toggle' } : { type: 'select', id: key })
              else mark(old => old.includes(key) ? old.filter(x => x !== key) : [...old,key])
            }}>
            <b>{folder ? cn('目录','Folder') : selected.has(key) ? '✓' : index+1}</b>
            <span>{label}</span>
          </button>
        })}
      </div>
    </div>
    <Reveal>{sortable && <small>{cn('拖动排序，或按 Alt + ↑ / ↓','Drag or use Alt + ↑ / ↓ to reorder')}</small>}</Reveal>
    <Reveal>{!!chosen.length && <button className="btn" onClick={() => {
      send({ type: 'insert', ids: chosen })
      mark([])
      view.current?.focus()
    }}>{cn('下一首播放','Play next')} · {chosen.length}</button>}</Reveal>
  </div>
})
