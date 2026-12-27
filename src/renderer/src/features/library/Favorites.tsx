import { ActionSwitch, Reveal } from '../../ui/Disclosure'
import { iconHint } from '../../ui/Tooltip'
import { useMemo, useRef, useState, useLayoutEffect } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import {
  ArrowUpRight,
  Heart,
  ListFilter,
  Undo2,
  Check,
  CircleAlert,
  Music2,
  Clapperboard,
  ListMusic,
  Disc3,
  MicVocal,
  Radio,
  Users,
  ChartNoAxesColumn
} from 'lucide-react'
import {
  buildFavorites,
  categories,
  favoriteIds,
  favoritePlayable,
  normalizeFavorite,
  orderFavorites,
  searchFavorites,
  suspectDuplicates,
  type Category,
  type FavoriteSort
} from '../../../../core/favorites'
import { shuffledIds } from '../../../../core/localMusic'
import { sourceName, supports } from '../../../../shared/catalogue'
import { directoryKind } from '../../../../shared/directoryDownload'
import { DirectoryPlay } from '../../ui/DirectoryPlay'
import { AccountLink } from '../accounts/AccountNavigation'
import { active, timestamp, entityKey, type State } from '../../../../shared/model'
import type { Send } from '../../App'
import { DownloadAll } from '../tracks/DownloadAll'
import { TrackShortcuts, SelectionDownloads } from '../tracks/TrackShortcuts'
import { TrackLinks } from '../tracks/TrackLinks'
import { Icon } from '../../ui/Controls'
import { PageTabs } from '../../ui/PageTabs'
import { useItemMenu } from '../../ui/useItemMenu'
import { ListPlayback } from './ListPlayback'
import { Choice, MenuButton, Layer, useDialogFocus, useToastAnchor } from '../../ui/Popups'
import fallback from '../../../../../resources/icon/brand/cover.svg'
import './favorites.css'

const labels = {
  song: ['歌曲', 'Songs'],
  mv: ['MV', 'Videos'],
  playlist: ['歌单', 'Playlists'],
  album: ['专辑', 'Albums'],
  artist: ['歌手', 'Artists'],
  rank: ['榜单', 'Charts'],
  radio: ['电台', 'Radio'],
  user: ['用户', 'Users'],
  all: ['全部', 'All']
}
const icons = {
  song: Music2,
  mv: Clapperboard,
  playlist: ListMusic,
  album: Disc3,
  artist: MicVocal,
  rank: ChartNoAxesColumn,
  radio: Radio,
  user: Users,
  all: ListFilter
}
const units = {
  song: '首',
  mv: '个',
  playlist: '张',
  album: '张',
  artist: '位',
  rank: '个',
  radio: '个',
  user: '位',
  all: '项'
}
type Scope = Category | 'all'
const cloudCategories: Partial<Record<Scope, import('../../../../shared/sourceAccounts').PersonalFeed>> = {
  song: 'likes', mv: 'videos', playlist: 'playlists', artist: 'artists', album: 'albums', radio: 'radios'
}
type Mode = 'normal' | 'missing' | 'duplicates' | 'replay' | 'pins' | 'recent'
export const label = (k: Scope, en: boolean) => labels[k][Number(en)]
const countText = (k: Scope, n: number, en: boolean) =>
  en ? n + ' ' + (n === 1 ? 'item' : 'items') : n + ' ' + units[k]
const getScroll = () => document.querySelector<HTMLElement>('.favorites-page .scroll')
function resetScroll(y = 0) {
  requestAnimationFrame(() => getScroll()?.scrollTo(0, y))
}

export function useFavorites(
  s: State,
  on: boolean,
  start: Category | undefined,
  filter: string,
  find: (q: string) => void,
  reset: () => void
) {
  const [tab, setTab] = useState<Category>(start ?? 'song')
  const [mixed, mix] = useState(false)
  const [mode, modeTo] = useState<Mode>('normal')
  const [limit, limitTo] = useState(60)
  const [target, point] = useState('')
  const remembered = useRef<Category | undefined>(start)
  const before = useRef<
    { tab: Category; y: number; mode: Mode; mixed: boolean; limit: number } | undefined
  >(undefined)
  const term = on ? normalizeFavorite(filter) : ''
  const all = useMemo(
    () => (on ? buildFavorites(s) : []),
    [on, s.tracks, s.lists, s.favorites, s.favoriteMeta]
  )
  const matched = useMemo(() => searchFavorites(all, term), [all, term])
  const scope: Scope = mixed ? 'all' : tab
  const counts = useMemo(() => {
    const n = new Map<Scope, number>([['all', matched.length]])
    for (const r of matched) n.set(r.kind, (n.get(r.kind) ?? 0) + 1)
    return n
  }, [matched])
  const sort = s.favoriteViews?.[tab] ?? 'manual'
  const replayAllowed =
    !!s.prefs.historyLimit &&
    s.prefs.historyEnabled &&
    !s.prefs.historyPrivate &&
    !s.privateSession &&
    s.prefs.historyReports
  const rows = useMemo(() => {
    let result = mixed ? matched : matched.filter((r) => r.kind === tab)
    if (mode === 'missing') result = result.filter((r) => !favoritePlayable(r.track))
    if (mode === 'duplicates') {
      const dup = suspectDuplicates(result)
      result = result.filter((r) => dup.has(r.key))
    }
    if (mode === 'replay') {
      const ids = new Set(
        replayAllowed && s.favoriteReplay?.revision === s.historyRevision ? s.favoriteReplay?.ids : []
      )
      result = result.filter((r) => r.track && ids.has(r.track.id))
    }
    if (mode === 'pins') result = result.filter((r) => r.pinned)
    if (mode === 'recent') return result.slice().sort((a, b) => (b.at ?? 0) - (a.at ?? 0))
    return orderFavorites(result, sort, !!term || mixed)
  }, [mixed, matched, tab, sort, mode, s.favoriteReplay, s.historyRevision, replayAllowed, term])
  const visible = useMemo(() => rows.slice(0, limit), [rows, limit])
  const narrowed = !!term || mode !== 'normal'
  function clearSelection() {
    reset()
    limitTo(60)
    point('')
  }
  function entry(key?: string, guide = false) {
    clearSelection()
    mix(false)
    modeTo('normal')
    before.current = undefined
    if (key) {
      const target = (on ? all : buildFavorites(s)).find((r) => r.key === key)
      if (target) {
        setTab(target.kind)
        point(target.key)
        limitTo(Math.max(60, target.position + 1))
        return
      }
    }
    if (guide) {
      setTab('song')
      return
    }
    if (!remembered.current) {
      const kinds = new Set<Category>(s.favorites.map((e) => e.kind))
      for (const id of favoriteIds(s)) {
        const track = s.tracks[id]
        if (track) kinds.add(track.video ? 'mv' : 'song')
        if (kinds.has('song')) break
      }
      remembered.current = categories.find((k) => kinds.has(k)) ?? 'song'
    }
    setTab(remembered.current)
  }
  function select(k: Scope) {
    clearSelection()
    mix(k === 'all')
    if (k !== 'all') {
      setTab(k)
      if (!term) remembered.current = k
    }
    modeTo('normal')
    resetScroll()
  }
  function search(q: string) {
    const next = normalizeFavorite(q)
    if (next && !term) before.current = { tab, y: getScroll()?.scrollTop || 0, mode, mixed, limit }
    clearSelection()
    find(q)
    if (next) {
      if (!term) mix(true)
      modeTo('normal')
      resetScroll()
    } else if (before.current) {
      setTab(before.current.tab)
      mix(before.current.mixed)
      modeTo(before.current.mode)
      limitTo(before.current.limit)
      resetScroll(before.current.y)
      before.current = undefined
    } else {
      mix(false)
      modeTo('normal')
      resetScroll()
    }
  }
  function show(next: Mode) {
    clearSelection()
    modeTo(next)
    mix(next === 'recent' || next === 'pins')
    resetScroll()
  }
  function changeOrder(order: FavoriteSort, send: Send) {
    clearSelection()
    send({ type: 'favoriteSort', kind: tab, sort: order })
    resetScroll()
  }
  return {
    on,
    tab,
    scope,
    term,
    all,
    originalSongs: () => orderFavorites(all.filter(r=>r.kind==='song'),sort,false),
    rows,
    matched,
    visible,
    more: () => limitTo((n) => n + 60),
    counts,
    sort,
    mode,
    narrowed,
    mixed,
    replayAllowed,
    entry,
    select,
    search,
    show,
    changeOrder,
    target,
    point
  }
}
type View = ReturnType<typeof useFavorites>
type Props = { s: State; send: Send; en: boolean; view: View }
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
              <input
                aria-label={en ? 'Playlist name' : '歌单名称'}
                maxLength={100}
                placeholder={en ? 'Playlist name' : '输入歌单名称'}
                value={name}
                onChange={(e) => edit(e.target.value)}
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
    // The grid loads posters in batches. Toolbar actions use the entire
    // ordered result or the selected videos, just like the category menu.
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

export function FavoriteEmpty({
  s,
  en,
  view: v,
  send,
  visit
}: Props & { visit: (page: string, kind?: string, term?: string) => void }) {
  const tr = (a: string, b: string) => (en ? b : a)
  const t = active(s),
    all = !v.all.length
  const name = label(v.scope, en)
  const title = v.term
    ? tr('收藏中没有匹配的内容', 'No matching favorites')
    : v.mode !== 'normal'
      ? tr('此范围内暂无收藏', 'No favorites in this view')
      : all
        ? tr('把想再听的音乐留在这里', 'Keep music you love here')
        : tr('暂未收藏' + name, 'No saved ' + name.toLowerCase() + ' yet')
  const hint = v.term
    ? tr('试试其他关键词，或切换分类。', 'Try another keyword or category.')
    : v.mode === 'replay'
      ? tr(
          '仅显示有实际收听记录且已超过 30 天的歌曲。',
          'Only tracks with recorded listening at least 30 days ago are included.'
        )
      : v.mode !== 'normal'
        ? tr('可返回原分类查看其他收藏。', 'Return to the category to see more.')
        : all
          ? tr('播放歌曲时，点亮底栏的爱心就能收藏。', 'Use the heart in the player to save a favorite.')
          : tr(
              '其他分类还有 ' + v.all.length + ' 项收藏。',
              v.all.length + ' favorites in other categories.'
            )
  const hasLocal = s.lists.some((l) => l.id === 'local' && l.ids.length)
  const first = categories.find((k) => v.counts.get(k))
  return (
    <div className="empty fav-empty">
      <Heart size={36} aria-hidden />
      <h2>{title}</h2>
      <p>{hint}</p>
      <div className="row">
        {v.term ? (
          <>
            {!!v.matched.length && (
              <button className="pill primary" onClick={() => v.select('all')}>
                <Icon name="showMatches" size={15} />
                {tr('查看全部匹配项', 'All matches') + ' · ' + v.matched.length}
              </button>
            )}
            <button className="pill" onClick={() => v.search('')}>
              <Icon name="clearInput" size={15} />
              {tr('清除搜索', 'Clear search')}
            </button>
            <button className="pill" onClick={() => visit('search', 'music', v.term)}>
              <Icon name="search" size={15} />
              {tr('在线搜索', 'Search online')}
            </button>
          </>
        ) : v.mode !== 'normal' ? (
          <button className="pill" onClick={() => v.show('normal')}>
            <Icon name="clearFilters" size={15} />
            {tr('清除筛选', 'Clear filters')}
          </button>
        ) : (
          <>
            {all && t && (
              <button
                className="pill primary"
                onClick={() => send({ type: 'like', ids: [t.id], value: true })}
              >
                <Icon name="favorite" size={15} />
                {tr('收藏当前歌曲', 'Save current track')}
              </button>
            )}
            {first && (
              <button className="pill" onClick={() => v.select(first)}>
                <Icon name="likedLibrary" size={15} />
                {tr('查看', 'View ') + label(first, en)}
              </button>
            )}
            {v.tab === 'song' && hasLocal && (
              <button className="pill" onClick={() => visit('local')}>
                <Icon name="local" size={15} />
                {tr('去本地音乐', 'Local music')}
              </button>
            )}
            <button
              className="pill primary"
              onClick={() => visit('search', v.tab === 'song' ? 'music' : v.tab)}
            >
              <Icon name="search" size={15} />
              {tr('去找' + name, 'Find ' + name.toLowerCase())}
            </button>
          </>
        )}
      </div>
    </div>
  )
}
export function FavoritePinChoice({
  favoriteKey,
  s,
  send,
  en
}: Pick<Props, 's' | 'send' | 'en'> & { favoriteKey: string }) {
  const pinned = s.favoriteMeta?.[favoriteKey]?.pinned
  return (
    <Choice
      icon={pinned ? 'unpin' : 'pin'}
      click={() => send({ type: 'favoritePin', key: favoriteKey, value: !pinned })}
    >
      {pinned ? (en ? 'Unpin' : '取消置顶') : en ? 'Pin' : '置顶'}
    </Choice>
  )
}

export function FavoriteMark({ en }: Pick<Props, 'en'>) {
  return <Icon name="pinned" size={13} label={en ? 'Pinned' : '已置顶'} cls="fav-mark" />
}

export function FavoriteResults({
  view: v,
  s,
  send,
  en,
  detail,
  open,
  playingPage
}: Props & {
  open: (panel: string) => void
  detail: (kind: string, id: string, src: string, name: string, cover: HTMLImageElement | null) => void
  playingPage: () => void
}) {
  const menu = useItemMenu()
  const scroller = useRef<HTMLDivElement>(null)
  const virtual = useVirtualizer({
    count: v.rows.length,
    getScrollElement: () => scroller.current,
    estimateSize: () => 66,
    overscan: 6
  })
  const tr = (a: string, b: string) => (en ? b : a)
  return (
    <div className="scroll fav-results" ref={scroller}>
      <div style={{ height: virtual.getTotalSize(), position: 'relative' }}>
        {virtual.getVirtualItems().map((i) => {
          const r = v.rows[i.index],
            e = r.entity,
            t = r.track
          const art = t?.cover || (e ? 'light://art/tile-' + entityKey(e) : fallback)
          const date = r.at
            ? new Date(r.at).toLocaleDateString(en ? 'en-US' : 'zh-CN')
            : tr('更早收藏 · 时间未知', 'Earlier · date unknown')
          const by = [!t && r.by, r.source ? sourceName(r.source) : tr('本地音乐', 'Local'), t?.version]
            .filter(Boolean)
            .join(' · ')
          const external =
            e && ((r.source === 'DB' && /^(?:book|game)_/.test(e.id)) || !supports(r.source, e.kind + 'Id'))
          const playable = favoritePlayable(t)
          const playAll = e && !external && directoryKind(e)
            ? () => send({ type: 'playDirectory', key: entityKey(e) })
            : undefined
          function visit(cover: HTMLImageElement | null) {
            if (e) {
              if (external) send({ type: 'sourcePage', id: entityKey(e) })
              else detail(e.kind + 'Id', e.id, r.source, e.name, cover)
            } else if (t && playable) {
              send({ type: 'play', ids: [t.id] })
              if (t.video) playingPage()
            } else {
              v.select(r.kind)
              v.point(r.key)
            }
          }
          const remove = () => send({ type: 'favoriteRemove', keys: [r.key] })
          const actions = (
            <>
              <FavoritePinChoice favoriteKey={r.key} s={s} send={send} en={en} />
              {playAll && (
                <Choice icon="play" click={playAll}>
                  {tr('播放全部歌曲', 'Play all songs')}
                </Choice>
              )}
              <Choice icon={external ? 'external' : playable ? 'play' : 'open'} click={() => visit(null)}>
                {external ? tr('打开来源网页', 'Open source page') : playable ? tr('播放', 'Play')
                  : e ? tr('查看详情', 'View details') : tr('在分类中查看', 'Show in category')}
              </Choice>
              {t && playable && (
                <Choice icon="append" click={() => send({ type: 'append', ids: [t.id] })}>
                  {tr('追加到队尾', 'Append')}
                </Choice>
              )}
              {e && <DownloadAll item={e} en={en} send={send} />}
              {t && <TrackShortcuts track={t} en={en} send={send} open={open} jobs={s.jobs} />}
              <hr />
              <Choice icon="selectionUnlike" click={remove}>{tr('取消收藏', 'Remove favorite')}</Choice>
            </>
          )
          return (
            <div
              key={r.key}
              {...menu.bind(r.key)}
              data-favorite-key={r.key}
              className="fav-result"
              style={{ transform: 'translateY(' + i.start + 'px)', height: i.size }}
            >
              <div className="fav-open">
                <button
                  className="fav-visit"
                  aria-label={r.title}
                  onClick={(event) => visit(event.currentTarget.parentElement!.querySelector('img'))}
                />
                <img
                  data-entity-key={e ? entityKey(e) : undefined}
                  src={art}
                  alt=""
                  loading="lazy"
                  onError={(ev) => {
                    if (ev.currentTarget.src !== fallback) ev.currentTarget.src = fallback
                  }}
                />
                <span className="fav-lines">
                  <strong data-tip={r.title}>{r.title}</strong>
                  <small className="credit-line" data-tip={by}>
                    {t && !favoritePlayable(t) ? tr('暂不可用 · ', 'Unavailable · ') : ''}
                    {t?.artist && <>
                      <TrackLinks track={t} en={en} only="artists" compact navigate={target =>
                        detail(target.kind, target.term, target.source, target.name, null)} />
                      {' · '}
                    </>}
                    {by}
                  </small>
                </span>
                {r.pinned && <FavoriteMark en={en} />}
                {external && <ArrowUpRight size={14} aria-hidden />}
                {v.mode === 'recent' && <small className="fav-date">{date}</small>}
                <span className="fav-type">{label(r.kind, en)}</span>
              </div>
              {playAll && <DirectoryPlay en={en} play={playAll} compact />}
              {menu.render(r.key, r.title, () => actions)}
              <MenuButton
                title={tr('更多操作 · ', 'More actions · ') + r.title}
                hint={tr('更多操作', 'More actions')}
                cls="resource-more"
                content={actions}
              >
                <Icon name="entityActions" size={17} />
              </MenuButton>
              <button
                className="fav-heart"
                aria-label={tr('取消收藏', 'Remove favorite') + ' · ' + r.title}
                aria-pressed="true"
                data-tip={tr('取消收藏', 'Remove favorite')}
                onClick={remove}
              >
                <Icon name="favorited" size={17} />
              </button>
            </div>
          )
        })}
      </div>
    </div>
  )
}
export function FavoriteToast({
  s,
  en,
  send,
  visit
}: Omit<Props, 'view'> & { visit: (key: string) => void }) {
  const notice = s.favoriteNotice
  const ref = useToastAnchor(notice?.id)
  const pause = () => {
    if (notice?.undo) send({ type: 'favoriteUndo', id: notice.undo, hold: true })
  }
  const resume = () => {
    if (notice?.undo)
      requestAnimationFrame(() => {
        if (!ref.current?.matches(':hover,:focus-within'))
          send({ type: 'favoriteUndo', id: notice.undo!, hold: false })
      })
  }
  useLayoutEffect(() => {
    const node = ref.current
    if (node?.matches(':hover,:focus-within')) pause()
    return () => {
      if (notice?.undo && node?.matches(':hover,:focus-within'))
        send({ type: 'favoriteUndo', id: notice.undo, hold: false })
    }
  }, [notice?.id])
  const Glyph = notice?.error ? CircleAlert : Check
  return (
    <div
      ref={ref}
      className={notice ? 'toast favorite-toast' : 'fav-idle'}
      data-kind={notice?.error ? 'error' : 'success'}
      onMouseEnter={pause}
      onMouseLeave={resume}
      onFocus={pause}
      onBlur={resume}
    >
      {notice && <Glyph size={16} aria-hidden />}
      <span role="status" aria-atomic="true">
        {notice?.message}
      </span>
      {notice?.key && (
        <button className="toast-source" onClick={() => visit(notice.key!)}>
          <Icon name="playlistFolder" size={14} />
                {en ? 'View' : '查看'}
        </button>
      )}
      {notice?.undo && (
        <button className="toast-source" onClick={() => send({ type: 'favoriteUndo', id: notice.undo! })}>
          <Undo2 size={14} aria-hidden />
          {en ? 'Undo' : '撤销'}
        </button>
      )}
    </div>
  )
}
