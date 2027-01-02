import { ListViewport } from '../../ui/ListViewport'
import type { useListViewport } from '../../ui/useBrowsePosition'
import { cell, labelOf } from './musicLayout'
import { blockedShortcut } from '../../../../shared/keys'
import { selectedTextIn } from '../../ui/textSelection'
import { captureRowClick, isRowContent, isRowDoubleClick } from '../../ui/rowActions'
import { listDelete, pickRows, rowDestination } from '../../ui/listKeys'
import { LazyTail, ListEnd } from '../../ui/LazyTail'
import { TrackCells, TrackHeading } from '../tracks/TrackRow'
import type { VisitCredit } from '../../../../shared/trackCredits'
import { active } from '../../../../shared/model'
import type { Shared } from '../../lib/appContract'
import type { useFavorites } from './Favorites'
import { trackKey } from '../../../../core/favorites'
import type { MusicState } from './useMusic'
import type { LibrarySearch } from './useLibrarySearch'
import type { LibraryRows } from './useLibraryRows'

type Props = Pick<Shared, 's' | 'send' | 'en'> & {
  rows: LibraryRows
  lookup: LibrarySearch
  list?: Shared['s']['lists'][number]
  local: boolean
  online: boolean
  filtered: boolean
  laterSource: string
  fav: ReturnType<typeof useFavorites>
  liked: Set<string>
  music: MusicState
  bindList: ReturnType<typeof useListViewport>['bind']
  highlighted: number
  setGuideRow: React.RefCallback<HTMLDivElement>
  visitCredit: VisitCredit
}

export function LibraryTrackList({
  s, send, en, rows, lookup, list, local, online, filtered, laterSource, fav, liked, music,
  bindList, highlighted, setGuideRow, visitCredit
}: Props) {
  const cn = (a: string, b: string) => (en ? b : a)
  const p = s.prefs
  const current = active(s)
  const { a, b } = music.layout
  const {
    tracks, keys, v, anchor, pendingRow, focusPendingRow, rememberRow, openTrackMenu,
    scoped, manual, chosen, picked, selected, menu, context, play, choose, showPlays,
    editList, action, available
  } = rows
  function selectRow(e: React.MouseEvent<HTMLElement>, index: number) {
    e.currentTarget.focus({ preventScroll: true })
    choose(pickRows(chosen, index, anchor, e.shiftKey, e.ctrlKey || e.metaKey))
  }
  function jotHint(id: string) {
    const note = list?.id === 'scratchpad' ? list.jotted?.[id] : undefined
    if (!note || !Number.isFinite(note.at)) return
    return [cn('加入时间', 'Added'), new Date(note.at).toLocaleString(en ? 'en' : 'zh-CN'),
      typeof note.origin === 'string' && note.origin].filter(Boolean).join(' · ')
  }
  return (
    <>
      <TrackHeading en={en} showPlays={showPlays} extra columns={local?{first:labelOf(a,en),second:labelOf(b,en)}:undefined}/>
      <ListViewport en={en} className="scroll" ref={bindList}>
        <div style={{ height: v.getTotalSize(), position: 'relative' }}>
          {v.getVirtualItems().map((item) => {
            const i = item.index,
              { t } = tracks[i]
            const on = t.id === current?.id
            return (
              <div
                key={keys[i]}
                className={
                  'track item track-line ' +
                  (on ? 'current ' : '') +
                  (picked.has(i) ? 'selected' : '')
                }
                data-extra
                data-plays={showPlays || undefined}
                data-track={t.title}
                data-tip={jotHint(t.id)}
                data-favorite-key={fav.on?trackKey(t.id):undefined}
                data-row={i}
                data-guide-track={i === highlighted || undefined}
                ref={i === highlighted ? setGuideRow : undefined}
                role={i === highlighted ? 'group' : undefined}
                aria-label={i === highlighted ? t.title || cn('未命名曲目', 'Untitled track') : undefined}
                aria-describedby={i === highlighted ? 'qs-row' : undefined}
                aria-keyshortcuts={i === highlighted ? 'Enter' : undefined}
                aria-current={on ? 'true' : undefined}
                style={{ transform: 'translateY(' + item.start + 'px)', height: item.size }}
                tabIndex={0}
                draggable={(!!list && manual) && !scoped}
                onMouseDown={(e) => {
                  if (e.shiftKey && e.button === 0) e.preventDefault()
                }}
                onPointerDown={(e) => {
                  // 允许 Chromium 开始文本选择，避免误触行排序。
                  e.currentTarget.draggable =
                    (!!list && !p.sort) && !scoped &&
                    !(e.target as Element).closest('.trackTitle strong, .bound-mv, .credit, span[data-tip]')
                }}
                onDragStart={(e) => {
                  if (list?.id === 'scratchpad') e.dataTransfer.setData('application/x-lightmusic-scratchpad', JSON.stringify([laterSource, t.id]))
                  e.dataTransfer.setData('application/x-lightmusic-row', String(i))
                }}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  if (scoped || !list || !manual) return
                  const from = e.dataTransfer.getData('application/x-lightmusic-row')
                  if (!/^\d+$/.test(from) || +from >= tracks.length) return
                  if (list.id === 'scratchpad' &&
                    e.dataTransfer.getData('application/x-lightmusic-scratchpad') !== JSON.stringify([laterSource, tracks[+from].t.id])) return
                  e.stopPropagation()
                  e.preventDefault()
                  const positions = selected.includes(+from) ? selected : [+from]
                  editList('move', positions, i)
                }}
                onKeyDown={(e) => {
                  if (e.target !== e.currentTarget || e.ctrlKey || e.metaKey || e.altKey || blockedShortcut(e.nativeEvent)) return
                  if (e.key === 'Enter' && !e.repeat) play(i)
                  if (listDelete(e.nativeEvent) && list && !online && selected.length && !menu) {
                    e.preventDefault()
                    e.stopPropagation()
                    action('remove')
                    return
                  }
                  if (e.key === ' ') {
                    e.preventDefault()
                    e.stopPropagation()
                    if (!e.repeat) {
                      if (!chosen.length) anchor.current = i
                      choose(pickRows(chosen, i, anchor, e.shiftKey, !e.shiftKey))
                    }
                    return
                  }
                  const pending = pendingRow.current
                  const index = pending?.from === e.currentTarget ? pending.index : i
                  const to = rowDestination(e.key, index, tracks.length)
                  if (to !== undefined) {
                    e.preventDefault()
                    e.stopPropagation()
                    if (!chosen.length) anchor.current = index
                    choose(pickRows(chosen, to, anchor, e.shiftKey, false))
                    pendingRow.current = { from: e.currentTarget, index: to, key: keys[to] }
                    v.scrollToIndex(to, { align: 'auto' })
                    focusPendingRow()
                  }
                  if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
                    e.preventDefault()
                    const r = e.currentTarget.getBoundingClientRect()
                    openTrackMenu(i, { x: r.left + 42, y: r.top + r.height / 2, origin: e.currentTarget })
                  }
                }}
                onClickCapture={(e) => {
                  captureRowClick(e, keys[i])
                  // 窄窗下署名链接会移到行中央。多选手势仍选行，普通点击和键盘激活保留跳转。
                  if (e.detail && e.button === 0 && !e.altKey && (e.ctrlKey || e.metaKey || e.shiftKey) &&
                    e.target instanceof Element && e.currentTarget.contains(e.target) && e.target.closest('button.credit')) {
                    e.stopPropagation()
                    selectRow(e, i)
                  }
                }}
                onDoubleClick={(e) => {
                  if (isRowDoubleClick(e, keys[i])) play(i, true)
                }}
                onClick={(e) => {
                  if (!isRowContent(e) || selectedTextIn(e)) return
                  selectRow(e, i)
                }}
                onContextMenu={(e) => {
                  e.preventDefault()
                  e.currentTarget.focus({ preventScroll: true })
                  openTrackMenu(i, { x: e.clientX, y: e.clientY, origin: e.currentTarget })
                }}
              >
                <TrackCells
                  keywords={online ? lookup.keywords : undefined}
                  columns={local?{first:cell(t,a,en),second:cell(t,b,en),firstKey:a,secondKey:b}:undefined}
                  s={s} send={send} en={en} track={t} index={i}
                  current={on} selected={picked.has(i)} liked={liked.has(t.id)}
                  savedRow={fav.on?fav.rows[i]:undefined}
                  guided={i === highlighted}
                  play={() => play(i)} external={(online||fav.on) && !available(t)&&!t.missing}
                  navigate={online ? (target) => {
                    rememberRow(i)
                    lookup.openCredit(target)
                    context(null)
                  } : visitCredit}
                  more={(button) => openTrackMenu(i, button)}
                  closeMore={menu?.i === i && menu.anchor instanceof HTMLElement ? () => context(null) : undefined}
                />
              </div>
            )
          })}
        </div>
        {online && <SearchTail s={s} en={en} lookup={lookup} filtered={filtered} count={tracks.length} />}
      </ListViewport>
    </>
  )
}

function SearchTail({ s, en, lookup, filtered, count }: Pick<Shared, 's' | 'en'> & {
  lookup: LibrarySearch
  filtered: boolean
  count: number
}) {
  const { batch, num, hasMore, moreSongs, batches, report, retrying, message, source } = lookup
  return (
    <>
      {!retrying && ((!filtered && batch.pending) || (hasMore && num < 500)) && (
        <LazyTail
          key={num + ':' + batches}
          fill={batch.short && !s.partial.length}
          en={en}
          batch={num + 1}
          load={moreSongs}
          auto={!filtered && (batch.pending || s.prefs.autoLoadNetworkPages) && (source !== 'ALL' || !s.partial.length || count >= 8)}
        />
      )}
      {!retrying && !message && !hasMore && num < 500 &&
        (!batch.pending || filtered) && !s.partial.length && !report?.failed.length && (
          <ListEnd en={en} kind="songs" />
        )}
    </>
  )
}
