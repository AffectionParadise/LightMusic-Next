import { type Props, type Scope, label, icons, countText, cloudCategories } from './useFavorites'
import {
  categories,
  favoritePlayable,
  orderFavorites,
  type FavoriteSort,
  favoriteIds
} from '../../../../core/favorites'
import { PageTabs } from '../../ui/PageTabs'
import { ListPlayback } from './ListPlayback'
import { DownloadAll } from '../tracks/DownloadAll'
import { useDialogFocus, Layer, MenuButton, Choice } from '../../ui/Popups'
import { useState, useMemo } from 'react'
import { Icon } from '../../ui/Controls'
import { ClearField } from '../../ui/Inputs'
import { type State, timestamp, active } from '../../../../shared/model'
import { iconHint } from '../../ui/Tooltip'
import { ActionSwitch, Reveal } from '../../ui/Disclosure'
import { AccountLink } from '../accounts/AccountNavigation'
import { shuffledIds } from '../../../../core/localMusic'
import { SelectionDownloads } from '../tracks/TrackShortcuts'
import { FavoritePinChoice } from './FavoriteResults'
import './favorites.css'
export { label, useFavorites } from './useFavorites'
export {
  FavoriteEmpty,
  FavoritePinChoice,
  FavoriteMark,
  FavoriteResults,
  FavoriteToast
} from './FavoriteResults'

export function FavoriteTabs({ view: v, en, send, s }: Props) {
  const kinds: readonly Scope[] = v.term ? ['all', ...categories] : categories
  const current = v.mode === 'recent' || v.mode === 'pins' ? undefined : v.scope
  return (
    <PageTabs
      navigation
      en={en}
      label={en ? 'Favorite categories' : '收藏分类'}
      className="favorite-tabs"
      moreClassName="fav-other"
      current={current}
      items={kinds.map((id) => {
        const count = v.counts.get(id) ?? 0
        return { id, label: label(id, en), icon: icons[id], count, description: countText(id, count, en) }
      })}
      onChange={v.select}
      actions={(id) => {
        if (id !== 'song' && id !== 'mv') return null
        return (
          <>
          <ListPlayback
            list="liked" origin={label(id, en)} send={send} en={en}
            available={v.matched.some((r) => r.kind === id && favoritePlayable(r.track))}
            getIds={() => {
              const items = v.matched.filter((r) => r.kind === id)
              const ordered = orderFavorites(items, s.favoriteViews?.[id] ?? 'manual', !!v.term)
              return ordered.flatMap((r) => r.track && favoritePlayable(r.track) ? [r.track.id] : [])
            }}
          />
          <DownloadAll en={en} send={send} name={label(id, en)}
            enabled={v.matched.some(r => r.kind === id && !!r.track?.source)}
            getIds={() => v.matched.flatMap(r => r.kind === id && r.track ? [r.track.id] : [])} />
          </>
        )
      }}
    />
  )
}

const modes = {
  normal: ['全部', 'All'],
  duplicates: ['疑似重复', 'Similar titles'],
  missing: ['暂不可用', 'Unavailable'],
  replay: ['30 天未听', '30+ days ago'],
  recent: ['最近收藏', 'Recently saved'],
  pins: ['已置顶', 'Pinned']
}
function CopyFavorites({
  s,
  en,
  send,
  items,
  close
}: Omit<Props, 'view'> & { items: string[]; close: () => void }) {
  const ref = useDialogFocus<HTMLElement>('favorites', '.favorites-page .filter input')
  const [target, pick] = useState(''),
    [name, edit] = useState('')
  const title = (en ? 'Add to playlist · ' : '加入歌单 · ') + items.length
  return (
    <Layer>
      <div
        className="backdrop"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) close()
        }}
      >
        <section
          ref={ref}
          className="dialog fav-copy"
          role="dialog"
          aria-modal="true"
          aria-label={title}
          tabIndex={-1}
          onKeyDown={(e) => {
            if (e.key === 'Escape' && !e.nativeEvent.isComposing) {
              e.stopPropagation()
              close()
            }
          }}
        >
          <h2>{title}</h2>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (!target && !name.trim()) return
              send({ type: 'favoriteCopy', items, ...(target ? { target } : { name: name.trim() }) })
              close()
            }}
          >
            <select
              aria-label={en ? 'Destination' : '目标歌单'}
              value={target}
              onChange={(e) => pick(e.target.value)}
            >
              <option value="">{en ? 'New playlist' : '新建歌单'}</option>
              {s.lists
                .filter((l) => !['local', 'liked'].includes(l.id))
                .map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.title}
                  </option>
                ))}
            </select>
            {!target && (
              <ClearField
                aria-label={en ? 'Playlist name' : '歌单名称'}
                maxLength={100}
                placeholder={en ? 'Playlist name' : '输入歌单名称'}
                value={name}
                change={edit}
                clearLabel={en ? 'Clear playlist name' : '清空歌单名称'}
              />
            )}
            <p>
              {en
                ? 'Existing tracks are skipped. Favorites stay intact.'
                : '自动跳过已有歌曲，保留原收藏。'}
            </p>
            <div className="row">
              <button className="pill" type="button" onClick={close}>
                <Icon name="cancelEdit" size={15} />
                {en ? 'Cancel' : '取消'}
              </button>
              <button className="pill primary" disabled={!target && !name.trim()}>
                <Icon name="addToPlaylist" size={15} />
                {en ? 'Add' : '加入歌单'}
              </button>
            </div>
          </form>
        </section>
      </div>
    </Layer>
  )
}

function videoRuntime(ids: string[], tracks: State['tracks']) {
  let seconds = 0
  for (const id of ids) {
    const duration = tracks[id].duration
    if (!Number.isFinite(duration) || duration <= 0) return ''
    seconds += duration
  }
  if (!seconds) return ''
  return (seconds >= 3600 ? Math.floor(seconds / 3600) + ':' : '') + timestamp(seconds % 3600)
}

export function FavoriteTools({
  s,
  en,
  send,
  view: v,
  selected,
  choose,
  locate,
  videoMenu
}: Props & {
  selected: string[]
  choose: (indices: number[]) => void
  locate: (i: number) => void
  videoMenu?: React.ReactNode
}) {
  const tr = (a: string, b: string) => (en ? b : a)
  const [copy, copyTo] = useState<string[]>()
  const song = v.scope === 'song'
  const video = v.scope === 'mv'
  const { rows, ids, playable, selection, runtime } = useMemo(() => {
    const selection = new Set(selected)
    const rows = selected.length ? v.rows.filter((r) => r.track && selection.has(r.track.id)) : v.rows
    // 网格分批加载海报，工具栏与分类菜单一样，操作完整有序结果或选中视频。
    const ids = song || video ? rows.flatMap((r) => (r.track ? [r.track.id] : [])) : []
    const playable = ids.filter((id) => favoritePlayable(s.tracks[id]))
    const runtime = video && playable.length === ids.length ? videoRuntime(ids, s.tracks) : ''
    return { rows, ids, selection, playable, runtime }
  }, [selected, v.rows, song, video, s.tracks])
  const n = rows.length
  const skipped = ids.length - playable.length
  const total = video ? tr(n + ' 个 MV', n + (n === 1 ? ' video' : ' videos')) : countText(v.scope, n, en)
  const current = active(s)
  const mode = modes[v.mode][Number(en)]
  const cancel = () => choose([])
  const text = selected.length
    ? tr('播放所选', 'Play selection')
    : v.narrowed
      ? tr(video ? '播放匹配项' : '播放匹配歌曲', 'Play matches')
      : tr('播放全部', 'Play all')
  const playLabel = text + (!video && (v.narrowed || selected.length) ? ' · ' + playable.length : '')
  const next = s.prefs.queuePlacement === 'insert'
  const queueLabel = selected.length
    ? next ? tr('选中项下一首播放', 'Play selected next') : tr('选中项追加到队尾', 'Append selected')
    : next ? tr('全部下一首播放', 'Play all next') : tr('全部追加到队尾', 'Append all')
  const queueIcon = selected.length ? (next ? 'playNext' : 'append') : (next ? 'insertVisible' : 'appendVisible')
  const tally =
    (selected.length ? tr('已选 ', 'Selected ') : v.term ? tr('匹配 ', 'Found ') : '') +
    total + (skipped ? tr(' · ' + skipped + (video ? ' 个不可用' : ' 首不可用'), ' · ' + skipped + ' unavailable') : '')
  const addLabel = tr('加入歌单', 'Add to playlist')
  const removeLabel = tr('取消收藏 ', 'Remove ') + n + tr(' 首', '')
  const cancelLabel = tr('取消选择', 'Deselect')
  const canManage = video ? !v.term && !selected.length : !v.term || (song && !!n)
  return (
    <>
      <div className="fav-tools" data-video={video || undefined} role="group" aria-label={tr('收藏操作', 'Favorite actions')}>
        {(song || video) && !!n && (
          <button
            type="button"
            className="pill primary"
            {...iconHint(playLabel)}
            disabled={!playable.length}
            onClick={() => send({ type: 'play', ids: playable })}
          >
            <Icon name={selected.length ? 'playSelection' : v.narrowed ? 'playResults' : 'playAll'} />
            <span className="fav-label">{playLabel}</span>
          </button>
        )}
        {video && !!n && (
          <button
            type="button"
            className="pill fav-video-queue"
            {...iconHint(queueLabel)}
            disabled={!playable.length}
            onClick={() => send({ type: next ? 'insert' : 'append', ids: playable })}
          >
            <Icon name={queueIcon} />
            <span>{next ? tr('下一首播放', 'Play next') : tr('追加到队尾', 'Append')}</span>
          </button>
        )}
        <span className="fav-tally" role="status" data-tip={runtime ? tally + ' · ' + runtime : tally}>
          {tally}
          {!!runtime && <span className="fav-runtime"> · {runtime}</span>}
        </span>
        {v.mode !== 'normal' && (
          <button className="pill fav-scope" onClick={() => v.show('normal')}>
            {mode}
            <Icon name="close" />
          </button>
        )}
        <div className="grow" />
        <ActionSwitch selected={!!selected.length} className="favorite-options">
          {selected.length ? (
            <>
              {video ? videoMenu : (
                <>
                  <button className="pill" {...iconHint(addLabel)} onClick={() => copyTo(ids)}>
                    <Icon name="addToPlaylist" />
                    <span className="fav-label">{addLabel}</span>
                  </button>
                  <button
                    className="pill"
                    {...iconHint(removeLabel)}
                    onClick={() => send({ type: 'like', ids, value: false })}
                  >
                    <Icon name="favorited" size={15} />
                    <span className="fav-label">{removeLabel}</span>
                  </button>
                </>
              )}
              <button className="pill" {...iconHint(cancelLabel)} onClick={cancel}>
                <Icon name="clearSelection" size={15} />
                <span className="fav-label">{cancelLabel}</span>
              </button>
            </>
          ) : (
            <>
              <AccountLink en={en} section={1} feed={cloudCategories[v.scope]} />
              {!v.mixed && !v.term && (
                <select
                  aria-label={song ? tr('歌曲排序', 'Sort tracks') : tr('收藏排序', 'Sort favorites')}
                  data-tip={video ? tr('收藏排序', 'Sort favorites') : undefined}
                  value={v.sort}
                  onChange={(e) => v.changeOrder(e.target.value as FavoriteSort, send)}
                >
                  <option value="manual">
                    {song ? tr('手动顺序', 'Manual order') : tr('默认顺序', 'Default order')}
                  </option>
                  <option value="recent">{tr('收藏时间', 'Date saved')}</option>
                  <option value="title">{tr('名称', 'Name')}</option>
                  <option value="artist">{song ? tr('歌手', 'Artist') : tr('作者', 'Creator')}</option>
                </select>
              )}
            </>
          )}
        </ActionSwitch>
        <Reveal mode="inline">{canManage && (
          <MenuButton
            cls="fav-menu"
            menuClass="library-actions"
            title={tr('管理收藏', 'Manage favorites')}
            content={
              <>
                {song && !!n && (
                  <>
                    <Choice
                      icon="shufflePlay"
                      disabled={!playable.length}
                      click={() => send({ type: 'play', ids: shuffledIds(playable) })}
                    >
                      {tr('随机播放', 'Shuffle')}
                    </Choice>
                    <Choice
                      icon="append"
                      disabled={!playable.length}
                      click={() => send({ type: 'append', ids: playable })}
                    >
                      {tr('追加到队尾', 'Append')}
                    </Choice>
                    {selected.length ? (
                      <SelectionDownloads s={s} en={en} send={send} ids={ids} />
                    ) : v.rows.some(r => !!r.track?.source) && (
                      <DownloadAll en={en} send={send} name={tr('收藏的歌曲', 'Favorite songs')} getIds={() => ids} />
                    )}
                    <Choice icon="selectAll" click={() => choose(v.rows.map((_, i) => i))}>
                      {tr('全选当前结果', 'Select results') + ' · ' + v.rows.length}
                    </Choice>
                    {selected.length > 0 && (
                      <Choice
                        icon="invertSelection"
                        click={() =>
                          choose(v.rows.flatMap((r, i) => (!selection.has(r.track!.id) ? [i] : [])))
                        }
                      >
                        {tr('反选当前结果', 'Invert selection')}
                      </Choice>
                    )}
                    {current && ids.includes(current.id) && (
                      <Choice
                        icon="locatePlaying"
                        click={() => locate(v.rows.findIndex((r) => r.track?.id === current.id))}
                      >
                        {tr('定位当前曲目', 'Locate current track')}
                      </Choice>
                    )}
                    {selected.length === 1 && rows.length === 1 && (
                      <FavoritePinChoice favoriteKey={rows[0].key} s={s} send={send} en={en} />
                    )}
                    {!selected.length && (
                      <Choice icon="savePlaylist" click={() => copyTo(ids)}>
                        {tr('另存为歌单', 'Save as playlist')}
                      </Choice>
                    )}
                  </>
                )}
                {!v.term && !selected.length && (
                  <>
                    {song && !!n && <hr />}
                    <Choice icon="recentLikes" click={() => v.show('recent')}>
                      {tr('最近收藏', 'Recently saved')}
                    </Choice>
                    <Choice icon="pinnedItems" click={() => v.show('pins')}>
                      {tr('查看置顶', 'View pinned')}
                    </Choice>
                    {song && (
                      <>
                        <Choice
                          icon="rediscover"
                          disabled={!v.replayAllowed}
                          click={() => {
                            send({ type: 'favoriteReplay' })
                            v.show('replay')
                          }}
                        >
                          {tr('30 天未听', '30+ days ago')}
                        </Choice>
                        <Choice icon="unavailableTrack" click={() => v.show('missing')}>
                          {tr('查看暂不可用', 'Unavailable tracks')}
                        </Choice>
                        <Choice icon="compareTracks" click={() => v.show('duplicates')}>
                          {tr('比较同名歌曲', 'Compare similar titles')}
                        </Choice>
                        <hr />
                        <Choice icon="checkFiles" click={() => send({ type: 'checkFiles', list: 'liked' })}>
                          {tr('检查本地文件', 'Check local files')}
                        </Choice>
                        {!v.narrowed && (
                          <>
                            <Choice icon="file" click={() => send({ type: 'files', list: 'liked' })}>
                              {tr('添加歌曲文件', 'Add files')}
                            </Choice>
                            <Choice icon="addFolder" click={() => send({ type: 'folder', list: 'liked' })}>
                              {tr('添加文件夹', 'Add folder')}
                            </Choice>
                            {v.sort !== 'manual' && (
                              <Choice
                                icon="saveOrder"
                                click={() =>
                                  send({ type: 'favoriteOrder', items: ids, snapshot: favoriteIds(s) })
                                }
                              >
                                {tr('保存为手动顺序', 'Save as manual order')}
                              </Choice>
                            )}
                            <hr />
                            <Choice
                              icon="clearLikes"
                              danger
                              disabled={!n}
                              click={() =>
                                send({
                                  type: 'listEdit',
                                  id: 'liked',
                                  snapshot: favoriteIds(s),
                                  action: 'clear'
                                })
                              }
                            >
                              {tr('清空歌曲收藏', 'Clear favorite songs')}
                            </Choice>
                          </>
                        )}
                      </>
                    )}
                  </>
                )}
              </>
            }
          >
            <Icon name="editFavoriteList" />
          </MenuButton>
        )}</Reveal>
      </div>
      {copy && <CopyFavorites s={s} en={en} send={send} items={copy} close={() => copyTo(undefined)} />}
    </>
  )
}
