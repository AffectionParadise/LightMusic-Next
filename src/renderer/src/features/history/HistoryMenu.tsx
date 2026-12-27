import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { iconHint } from '../../ui/Tooltip'
import { PlaylistChoices } from '../../ui/PlaylistChoices'
import type { Shared } from '../../App'
import { DownloadAll } from '../tracks/DownloadAll'
import { TrackShortcuts, SelectionDownloads } from '../tracks/TrackShortcuts'
import { Icon } from '../../ui/Controls'
import { Choice, PopupMenu, Submenu, useDialogFocus } from '../../ui/Popups'
import { canResume, type HistoryEvent as Row, type HistoryAction } from '../../../../shared/playHistory'
import type { HistoryIndex, HistoryFilter } from '../../../../core/historyView'
import type { Menu } from './HistoryPage'
import { labels, type FilterChange } from './HistoryFilters'
import { clock } from './HistoryDetail'

export function PlaylistDialog({
  rows,
  tracks,
  en,
  close,
  save
}: {
  rows: Row[]
  tracks: Shared['s']['tracks']
  en: boolean
  close: () => void
  save: (keys: string[], title: string) => void
}) {
  const t = (a: string, b: string) => (en ? b : a)
  const ref = useDialogFocus<HTMLFormElement>('history-playlist')
  const field = useRef<HTMLInputElement>(null)
  useLayoutEffect(() => {
    field.current?.focus({ preventScroll: true })
    field.current?.select()
  }, [])
  const [title, name] = useState(t('我的听歌足迹', 'My listening history'))
  const [order, sort] = useState<'unique' | 'all' | 'chronological' | 'count'>('unique')
  // Match the library's playlist membership check, including offline tracks.
  const { entries, counts, undated } = useMemo(() => {
    const entries = rows.filter((row) => Object.hasOwn(tracks, row.id))
    const counts = new Map<string, number>()
    let undated = false
    for (const row of entries) {
      counts.set(row.id, (counts.get(row.id) ?? 0) + 1)
      if (!row.started) undated = true
    }
    return { entries, counts, undated }
  }, [rows, tracks])
  const unique = order === 'unique' || order === 'count'
  const total = unique ? counts.size : entries.length
  const skipped = rows.length - entries.length
  const options = [
    {
      key: 'unique',
      title: t('按列表去重', 'Unique tracks'),
      detail: t('按当前顺序，每首只留一次', 'First entry in list order')
    },
    {
      key: 'all',
      title: t('保留重复', 'Keep repeats'),
      detail: t('按当前顺序，保留每条记录', 'Every entry in list order')
    },
    {
      key: 'chronological',
      title: t('按播放先后', 'Oldest first'),
      detail: undated
        ? t('无日期的排在最前，保留重复', 'Undated first, with repeats')
        : t('从早到晚，保留重复曲目', 'Time order, with repeats')
    },
    {
      key: 'count',
      title: t('按播放次数', 'Most played'),
      detail: t('次数从多到少，每首只留一次', 'Unique tracks by play count')
    }
  ] as const
  function playlistIds() {
    if (order === 'all') return entries.map((r) => r.id)
    if (order === 'chronological') return [...entries].sort((a, b) => a.started - b.started).map((r) => r.id)
    const ids = [...counts.keys()]
    return order === 'count' ? ids.sort((a, b) => counts.get(b)! - counts.get(a)!) : ids
  }
  return (
    <div
      className="backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <form
        className="dialog hist-create"
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={t('保存为歌单', 'Save as playlist')}
        onSubmit={(e) => {
          e.preventDefault()
          if (title.trim() && total) {
            save(playlistIds(), title.trim())
            close()
          }
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && !e.nativeEvent.isComposing) {
            e.stopPropagation()
            close()
          }
        }}
      >
        <div className="row">
          <h2>{t('保存为歌单', 'Save as playlist')}</h2>
          <div className="grow" />
          <button type="button" className="btn" {...iconHint(t('关闭', 'Close'))} onClick={close}>
            <Icon name="close" />
          </button>
        </div>
        <input
          ref={field}
          className="name"
          aria-label={t('歌单名称', 'Playlist name')}
          placeholder={t('输入歌单名称', 'Enter a playlist name')}
          value={title}
          maxLength={100}
          onChange={(e) => name(e.target.value)}
        />
        <div className="hist-create-body">
          <PlaylistChoices
            label={t('生成方式', 'Playlist order')}
            note={en ? `${rows.length} ${rows.length === 1 ? 'record' : 'records'}` : `${rows.length} 条播放记录`}
            options={options}
            value={order}
            change={sort}
          />
        </div>
        {!!skipped && (
          <p role="status">
            {t(
              `有 ${skipped} 条记录的曲目不在曲库中，将跳过`,
              `Skipping ${skipped} ${skipped === 1 ? 'entry' : 'entries'} missing from the library.`
            )}
          </p>
        )}
        <footer>
          <span role="status" aria-live="polite" aria-atomic="true">
            <strong>{total}</strong>
            {en ? (total === 1 ? ' track' : ' tracks') : ' 首'}
            <small>{unique ? t('已去重', 'Unique') : t('保留重复曲目', 'Repeats included')}</small>
          </span>
          <button type="button" className="pill" onClick={close}>
            <Icon name="cancelEdit" size={16} />
            {t('取消', 'Cancel')}
          </button>
          <button className="pill primary" type="submit" disabled={!title.trim() || !total}>
            <Icon name="savePlaylist" size={16} />
            {t('保存', 'Save')}
          </button>
        </footer>
      </form>
    </div>
  )
}

export function HistoryMenu({
  s,
  en,
  send,
  set,
  open,
  menu,
  rows,
  f,
  data,
  change,
  close,
  replay,
  inspect,
  save,
  report,
  invert,
  library,
  lookup,
  details,
  available
}: Shared & {
  menu: Menu
  rows: Row[]
  f: HistoryFilter
  data: HistoryIndex
  change: FilterChange
  close: () => void
  replay: (rows: Row[], time?: number) => void
  inspect: (e: Row) => void
  save: (rows: Row[]) => void
  report: () => void
  invert: () => void
  library: (id: string) => void
  lookup: (term: string) => void
  details: (kind: 'artist' | 'album', row: Row) => void
  available: (e: Row) => boolean
}) {
  const t = (a: string, b: string) => (en ? b : a),
    l = labels(en)
  const { anchor, manage } = menu
  const e = rows.length === 1 ? rows[0] : undefined
  const track = e && s.tracks[e.id]
  const { unique, ready, playable, all, keys } = useMemo(() => {
    const unique = [...new Set(rows.map((e) => e.id))]
    const ready = manage ? [] : rows.filter(available)
    const liked = new Set(s.lists.find((l) => l.id === 'liked')?.ids)
    return {
      unique,
      ready,
      playable: ready.map((e) => e.id),
      all: unique.every((id) => liked.has(id)),
      keys: rows.map((row) => row.key)
    }
  }, [rows, s.lists, manage, available])
  const action = (action: HistoryAction['action'], items = unique) => {
    close()
    send({ type: 'history', action, keys: items })
  }
  const saveList = () => {
    close()
    save(rows)
  }
  const exportItems = (
    <>
      {rows.some((row) => Object.keys(row.slots).length > 0) && (
        <Choice
          icon="selectionReport"
          click={() => {
            close()
            report()
          }}
        >
          {t('生成所选报告', 'Report for selection')}
        </Choice>
      )}
      <Choice icon={manage ? 'savePlaylist' : 'saveSelection'} click={saveList}>
        {t('保存为歌单', 'Save as playlist')}
      </Choice>
      <Choice icon="exportHistory" click={() => action('csv', keys)}>
        {t('导出记录', 'Export plays')} · CSV
      </Choice>
      <Choice icon="exportHistory" click={() => action('json', keys)}>
        {t('导出记录', 'Export plays')} · JSON
      </Choice>
    </>
  )
  return (
    <PopupMenu
      cls="library-actions"
      anchor={anchor}
      label={t('播放历史操作', 'History actions')}
      close={close}
    >
      {manage ? (
        <>
          {(['session', 'year', 'again'] as const).map((v) => {
            const n = v === 'again' ? data.again.size : data[v].length
            return (
              <button
                role="menuitem"
                key={v}
                disabled={!n}
                onClick={() => change({ discover: v, view: v === 'again' ? 'recent' : 'timeline' }, true)}
              >
                <Icon
                  name={v === 'session' ? 'historySessions' : v === 'year' ? 'onThisDay' : 'rediscover'}
                />
                <span>
                  {l[v]} · {n}
                </span>
              </button>
            )
          })}
          <hr />
          {!!rows.length && (
            <Choice icon="invertSelection" click={invert}>
              {t('反选当前列表', 'Invert selection')}
            </Choice>
          )}
          {menu.selection ? (
            <SelectionDownloads s={s} en={en} send={send} ids={unique} />
          ) : unique.some(id => s.tracks[id]?.source) && (
            <DownloadAll en={en} send={send} name={t('播放历史', 'Listening history')} getIds={() => unique} />
          )}
          {!!rows.length && exportItems}
          <Choice icon="checkHistory" click={() => action('check', [])}>
            {t('检查并关联本地文件', 'Check and relink local files')}
          </Choice>
          <hr />
          <Choice
            icon={s.prefs.historyEnabled && s.prefs.historyLimit ? 'historyPause' : 'historyResume'}
            click={() =>
              set({
                historyEnabled: !s.prefs.historyEnabled || !s.prefs.historyLimit,
                historyLimit: s.prefs.historyLimit || 500
              })
            }
          >
            {s.prefs.historyEnabled && s.prefs.historyLimit
              ? t('暂停记录', 'Pause recording')
              : t('恢复记录', 'Resume recording')}
          </Choice>
          <Choice icon="historyPrivacy" click={() => open('settings:local:historyEnabled')}>
            {t('历史与隐私设置', 'History and privacy settings')}
          </Choice>
          {!!s.history.length && (
            <Choice icon="recentClear" click={() => action('clearRecent', [])}>
              {t('仅清空最近播放', 'Clear recent list only')}
            </Choice>
          )}
          <Choice icon="historyClear" danger click={() => send({ type: 'clearHistory' })}>
            {t('清空播放历史与报告', 'Clear history and reports')}
          </Choice>
        </>
      ) : (
        <>
          {e && canResume(e) && available(e) && (
            <Choice icon="resumeTrack" click={() => replay([e], e.position)}>
              {t('继续收听', 'Resume')} · {clock(e.position)}
            </Choice>
          )}
          {!!ready.length && (
            <>
              <Choice
                icon={ready.length > 1 ? 'playSelection' : 'playFromStart'}
                click={() => replay(ready, 0)}
              >
                {e ? t('从头播放', 'Play from start') : t('播放所选', 'Play selection')}
              </Choice>
              <Choice icon="playNext" click={() => send({ type: 'insert', ids: playable })}>
                {t('下一首播放', 'Play next')}
              </Choice>
              <Choice icon="append" click={() => send({ type: 'append', ids: playable })}>
                {t('添加到队列', 'Add to queue')}
              </Choice>
            </>
          )}
          <Choice
            icon={all ? 'favorited' : 'favorite'}
            click={() => send({ type: 'like', ids: unique, value: !all })}
          >
            {all ? t('取消收藏', 'Remove favorite') : t('收藏', 'Favorite')}
          </Choice>
          <Choice icon="saveLater" click={() => send({ type: 'jot', ids: unique, origin: t('播放历史', 'History') })}>
            {t('稍后再听', 'Listen later')}
          </Choice>
          <Submenu label={t('添加到歌单', 'Add to playlist')} icon="addToPlaylist">
            <Choice icon="newPlaylist" click={saveList}>
              {t('新建歌单', 'New playlist')}
            </Choice>
            {s.lists
              .filter((x) => !['liked', 'local', 'scratchpad'].includes(x.id))
              .map((x) => (
                <button
                  key={x.id}
                  role="menuitem"
                  onClick={() => {
                    close()
                    send({ type: 'addTo', ids: unique, list: x.id })
                  }}
                >
                  <Icon name="playlistAdd" />
                  <span>{x.title}</span>
                </button>
              ))}
          </Submenu>
          {track ? (
            <TrackShortcuts track={track} en={en} send={send} open={open} jobs={s.jobs} />
          ) : (
            <SelectionDownloads ids={unique} s={s} en={en} send={send} />
          )}
          {e && (
            <>
              <Choice icon="historyDetails" click={() => inspect(e)}>
                {t('收听详情', 'Play details')}
              </Choice>
              <Submenu label={t('查看相关内容', 'Explore')} icon="relatedItems">
                <Choice
                  icon="trackHistory"
                  click={() => {
                    close()
                    change({ view: 'timeline', track: e.id }, true)
                  }}
                >
                  {t('该曲目全部播放', 'All plays of track')}
                </Choice>
                {e.artist && (
                  <Choice
                    icon="artistHistory"
                    click={() => {
                      close()
                      change({ view: 'timeline', artist: e.artist }, true)
                    }}
                  >
                    {t('这位艺术家的历史', 'Artist history')}
                  </Choice>
                )}
                {e.album && (
                  <Choice
                    icon="albumSearch"
                    click={() => {
                      close()
                      details('album', e)
                    }}
                  >
                    {t('查看专辑', 'View album')}
                  </Choice>
                )}
                {e.artist && (
                  <Choice
                    icon="artistSearch"
                    click={() => {
                      close()
                      details('artist', e)
                    }}
                  >
                    {t('查看艺术家', 'View artist')}
                  </Choice>
                )}
                {e.list && s.lists.some((x) => x.id === e.list) && (
                  <Choice icon="playlistFolder" click={() => library(e.list!)}>
                    {t('回到来源歌单', 'Go to source playlist')}
                  </Choice>
                )}
                {track?.source && (
                  <Choice
                    icon="external"
                    click={() => {
                      close()
                      send({ type: 'sourcePage', id: e.id })
                    }}
                  >
                    {t('打开来源页', 'Open source page')}
                  </Choice>
                )}
                {track && !track.source && (
                  <Choice
                    icon="locateFile"
                    click={() => {
                      close()
                      send({ type: 'reveal', id: e.id })
                    }}
                  >
                    {t('显示文件位置', 'Show in folder')}
                  </Choice>
                )}
                <Choice icon="findTrack" click={() => lookup(e.title + ' ' + e.artist)}>
                  {t('查找其他版本', 'Find another version')}
                </Choice>
              </Submenu>
              {!available(e) && (
                <Choice icon="checkHistoryItem" click={() => action('check')}>
                  {t('检查并重新关联', 'Check and relink')}
                </Choice>
              )}
            </>
          )}
          <Submenu label={t('保存与导出', 'Save and export')} icon="saveHistory">
            {exportItems}
          </Submenu>
          <hr />
          {f.view === 'resume' && (
            <>
              <Choice icon="historyFinish" click={() => action('finish')}>
                {t('标记听完', 'Mark complete')}
              </Choice>
              <Choice icon="historyReset" click={() => action('reset')}>
                {t('重置进度', 'Reset progress')}
              </Choice>
              <Choice icon="hideResume" click={() => action('dismiss')}>
                {t('从继续收听隐藏', 'Hide from Continue')}
              </Choice>
            </>
          )}
          {f.view === 'timeline' ? (
            <Choice
              icon="historyDelete"
              hint={t('仅扣除所选播放计入报告的时长', 'Subtract only these plays from reports')}
              click={() => action('delete', keys)}
            >
              {t('删除所选播放明细', 'Delete selected plays')}
            </Choice>
          ) : (
            f.view !== 'resume' && (
              <Choice icon="removeRecent" click={() => action('hide')}>
                {t('从最近播放移除', 'Remove from recent')}
              </Choice>
            )
          )}
          <Choice icon="historyForget" click={() => action('forget')}>
            {t('删除曲目全部历史与统计', 'Forget all plays')}
          </Choice>
        </>
      )}
    </PopupMenu>
  )
}
