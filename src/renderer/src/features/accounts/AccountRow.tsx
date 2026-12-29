import type { ReactNode } from 'react'
import type { PersonalItem } from '../../../../shared/sourceAccounts'
import { selectedTextIn } from '../../ui/textSelection'
import { listPrimary, rowDestination } from '../../ui/listKeys'
import { captureRowClick, isRowContent, isRowDoubleClick } from '../../ui/rowActions'
import type { useItemMenu } from '../../ui/useItemMenu'
import type { AccountBrowser } from './useAccountBrowser'

type Props = {
  browser: Pick<AccountBrowser, 'rows' | 'commands' | 'selection' | 'status'>
  rows: PersonalItem[]
  index: number
  rowTitle: string
  en: boolean
  video?: boolean
  metrics: boolean
  directory: boolean
  actionable: boolean
  events: ReturnType<ReturnType<typeof useItemMenu>['bind']>
  open: () => void
  openOnClick: boolean
  children: ReactNode
}

// 选区、键盘焦点、菜单和双击始终使用同一份可见顺序。卡片网格交给独立的方向键处理。
export function AccountRow({
  browser, rows, index, rowTitle, en, video, metrics, directory, actionable, events, open, openOnClick, children
}: Props) {
  const { rows: { view }, commands: { act }, status: { busy } } = browser
  const { picked, selectedSongs, songs, chooseSong, select, selectAll } = browser.selection
  const item = rows[index]
  const song = item.kind === 'song'
  const selected = picked.has(item.key)
  const previousItem = rows[index - 1]
  const day = (time?: number) =>
    time ? new Date(time).toLocaleDateString(en ? 'en' : 'zh-CN') : undefined
  const group =
    item.group && item.group !== previousItem?.group
      ? item.group
      : item.playedAt && day(item.playedAt) !== day(previousItem?.playedAt)
        ? day(item.playedAt)
        : undefined
  return (
    <div
      className={
        song
          ? 'account-item resource-song ' +
            (video ? 'video-card' : 'track item track-line') +
            (selected ? ' selected' : '')
          : 'account-item account-entry'
      }
      data-plays={(song && metrics) || undefined}
      data-extra={song || undefined}
      data-kind={item.kind}
      data-group={video ? undefined : group}
      data-item={item.key}
      data-picked={selected || undefined}
      onMouseDown={(e) => {
        // Chromium 在第二次按下时选词，双击时可能误判为拖选。保留首次按下的文字拖选和链接操作。
        if (
          song &&
          (e.shiftKey || e.detail === 2) &&
          e.button === 0 &&
          isRowContent(e) &&
          !selectedTextIn(e)
        )
          e.preventDefault()
      }}
      tabIndex={actionable ? 0 : undefined}
      role={actionable ? 'group' : undefined}
      aria-label={actionable ? rowTitle : undefined}
      onContextMenu={
        actionable && !busy
          ? (e) => {
              events.onContextMenu(e)
              if (!picked.has(item.key)) select(item.key)
            }
          : undefined
      }
      onClick={(e) => {
        const modifiedPoster =
          video &&
          (e.ctrlKey || e.metaKey || e.shiftKey) &&
          (e.target as Element).closest('.video-poster')
        if (!busy && actionable && (modifiedPoster || isRowContent(e)) && !selectedTextIn(e)) {
          if (song) chooseSong(rows, index, e.shiftKey, e.ctrlKey || e.metaKey)
          else select(item.key)
          e.currentTarget.focus({ preventScroll: true })
          if (!video && openOnClick) open()
        }
      }}
      onClickCapture={(e) => captureRowClick(e, item.key)}
      onDoubleClick={(e) => {
        if (!busy && song && !video && isRowDoubleClick(e, item.key) && !selectedTextIn(e)) open()
      }}
      onKeyDown={(e) => {
        if (busy || !actionable || e.nativeEvent.isComposing || e.repeat) return
        events.onKeyDown(e)
        if (e.currentTarget !== e.target || e.defaultPrevented) return
        if (song && listPrimary(e.nativeEvent) && e.key.toLowerCase() === 'a') {
          e.preventDefault()
          e.stopPropagation()
          selectAll()
          return
        }
        const to =
          song && !e.ctrlKey && !e.metaKey && !e.altKey
            ? rowDestination(e.key, index, directory ? songs.length : rows.length)
            : undefined
        if (to !== undefined && rows[to]?.kind === 'song') {
          e.preventDefault()
          e.stopPropagation()
          chooseSong(rows, to, e.shiftKey, false)
          const node = view.current?.querySelectorAll<HTMLElement>('.account-item')[to]
          node?.focus({ preventScroll: true })
          node?.scrollIntoView({ block: 'nearest' })
          return
        }
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          e.stopPropagation()
          if (song && e.key === ' ') chooseSong(rows, index, e.shiftKey, !e.shiftKey)
          else if (song && selectedSongs.length > 1 && picked.has(item.key))
            act('play', selectedSongs)
          else {
            select(item.key)
            if (e.key === 'Enter') open()
          }
        }
      }}
    >
      {children}
    </div>
  )
}
